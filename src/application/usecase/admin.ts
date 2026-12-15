import {
  estimateCsv,
  judgeStaminaChange,
  MAX_NOTE_LENGTH,
  summarizeOverview,
  toEstimateRecord,
  type KycStatus,
  type Overview,
  type StaminaChangeError,
  type StaminaReason,
} from '@/domain/admin'
import { settle, type Assignment } from '@/domain/assignment'
import type { Message } from '@/domain/chat'
import type { Company } from '@/domain/company'
import type { Mission } from '@/domain/mission'
import type { Rank } from '@/domain/rank'
import type {
  AssignmentRepository,
  CompanyRepository,
  MessageRepository,
  MissionRepository,
  StaminaLog,
  StaminaLogRepository,
  WorkerRepository,
} from '@/domain/repositories'
import { err, ok, type Result } from '@/domain/result'
import type { Worker } from '@/domain/worker'
import type { Clock, IdGenerator } from '../ports'

// 一覧に出す件数の上限（これより古いものは画面に出さない）
export const ADMIN_LIST_LIMIT = 200
// 集計と書き出しで読む応募の上限
export const ADMIN_SCAN_LIMIT = 2000
const ADMIN_LOG_LIMIT = 50

export interface AdminAssignment {
  assignment: Assignment
  mission: Mission
  workerName: string
}

export interface AdminOverview {
  workerCount: number
  companyCount: number
  missionCount: number
  // 集計に入れた応募の数（上限に達していれば、古い応募は入っていない）
  scannedCount: number
  scanLimit: number
  overview: Overview
  workers: Worker[]
  companies: Company[]
  assignments: AdminAssignment[]
  staminaLogs: (StaminaLog & { workerName: string })[]
}

interface Repos {
  missions: MissionRepository
  assignments: AssignmentRepository
}

// 新しい順の応募を、案件と組にして、時間で決まる状態（自動確定・無断欠勤）を反映して返す
async function loadSettled(
  repos: Repos,
  limit: number,
  now: number,
): Promise<{ scanned: number; settled: { assignment: Assignment; mission: Mission }[] }> {
  const recent = await repos.assignments.listRecent(limit)
  const missions = await repos.missions.findByIds([...new Set(recent.map((a) => a.missionId))])
  const missionById = new Map(missions.map((m) => [m.id, m]))
  const settled = recent.flatMap((a) => {
    const mission = missionById.get(a.missionId)
    return mission ? [{ assignment: settle(a, mission, now), mission }] : []
  })
  return { scanned: recent.length, settled }
}

// 運営: 全体の件数・確定した額と、ワーカー・企業・応募の一覧
export class GetAdminOverview {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly workers: WorkerRepository,
    private readonly companies: CompanyRepository,
    private readonly staminaLogs: StaminaLogRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<AdminOverview> {
    const { scanned, settled } = await loadSettled(
      { missions: this.missions, assignments: this.assignments },
      ADMIN_SCAN_LIMIT,
      this.clock.now(),
    )
    const listed = settled.slice(0, ADMIN_LIST_LIMIT)
    const workers = await this.workers.listRecent(ADMIN_LIST_LIMIT)
    const logs = await this.staminaLogs.listRecent(ADMIN_LOG_LIMIT)
    // 一覧に出ていないワーカーの名前も引けるよう、足りない人だけ読む
    const known = new Map(workers.map((w) => [w.id, w.name]))
    const missing = [
      ...new Set([...listed.map((s) => s.assignment.workerId), ...logs.map((l) => l.workerId)]),
    ].filter((id) => !known.has(id))
    for (const w of await this.workers.findByIds(missing)) known.set(w.id, w.name)
    return {
      workerCount: await this.workers.count(),
      companyCount: await this.companies.count(),
      missionCount: await this.missions.count(),
      scannedCount: scanned,
      scanLimit: ADMIN_SCAN_LIMIT,
      overview: summarizeOverview(settled.map((s) => s.assignment)),
      workers,
      companies: await this.companies.listRecent(ADMIN_LIST_LIMIT),
      assignments: listed.map((s) => ({
        ...s,
        workerName: known.get(s.assignment.workerId) ?? '',
      })),
      staminaLogs: logs.map((l) => ({ ...l, workerName: known.get(l.workerId) ?? '' })),
    }
  }
}

// 運営: スタミナを没収する・付与する（かならず理由つきの記録を残す）
export class ChangeStamina {
  constructor(
    private readonly workers: WorkerRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(input: {
    workerId: string
    delta: number
    reason: StaminaReason
    note: string
  }): Promise<Result<{ stamina: number }, StaminaChangeError | 'NOT_FOUND'>> {
    const note = input.note.trim()
    const error = judgeStaminaChange(input.delta, note)
    if (error) return err(error)
    const stamina = await this.workers.changeStamina({
      id: this.ids.next(),
      workerId: input.workerId,
      delta: input.delta,
      reason: input.reason,
      note,
      createdAt: this.clock.now(),
    })
    return stamina === null ? err('NOT_FOUND') : ok({ stamina })
  }
}

// 運営: 本人確認の結果と、ランクを記録する
export class UpdateWorkerStanding {
  constructor(private readonly workers: WorkerRepository) {}

  async setKycStatus(workerId: string, status: KycStatus): Promise<Result<null, 'NOT_FOUND'>> {
    return (await this.workers.setKycStatus(workerId, status)) ? ok(null) : err('NOT_FOUND')
  }

  async setRank(workerId: string, rank: Rank): Promise<Result<null, 'NOT_FOUND'>> {
    return (await this.workers.setRank(workerId, rank)) ? ok(null) : err('NOT_FOUND')
  }
}

// 運営: トラブルの対応のために、応募にメモを残す・やり取りを読む
export class Arbitrate {
  constructor(
    private readonly assignments: AssignmentRepository,
    private readonly messages: MessageRepository,
  ) {}

  async setNote(
    assignmentId: string,
    note: string,
  ): Promise<Result<null, 'NOT_FOUND' | 'NOTE_TOO_LONG'>> {
    const trimmed = note.trim()
    if (trimmed.length > MAX_NOTE_LENGTH) return err('NOTE_TOO_LONG')
    const saved = await this.assignments.setAdminNote(assignmentId, trimmed === '' ? null : trimmed)
    return saved ? ok(null) : err('NOT_FOUND')
  }

  // 読むだけで、既読の印は付けない（当事者の未読の数を変えない）
  async readMessages(assignmentId: string): Promise<Message[] | null> {
    if (!(await this.assignments.findById(assignmentId))) return null
    return this.messages.listByAssignments([assignmentId])
  }
}

// 運営: 見積もりのための記録（広さ・汚れ具合・かかった時間）を CSV で書き出す
export class ExportEstimates {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<string> {
    const { settled } = await loadSettled(
      { missions: this.missions, assignments: this.assignments },
      ADMIN_SCAN_LIMIT,
      this.clock.now(),
    )
    // 退勤まで終えた応募だけが、見積もりの材料になる
    const done = settled.filter((s) => s.assignment.checkedOutAt !== null)
    return estimateCsv(done.map((s) => toEstimateRecord(s.mission, s.assignment)))
  }
}
