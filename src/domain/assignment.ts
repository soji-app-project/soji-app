import { isOpenForApplication, type Mission } from './mission'
import { meetsRank } from './rank'
import { err, ok, type Result } from './result'
import type { Worker } from './worker'

// applied: 応募済み → working: 到着して作業中 → completed: 退勤済み（承認待ち）→ approved: 確定
export type AssignmentStatus = 'applied' | 'working' | 'completed' | 'approved'

// ワーカー 1 人が案件 1 件を受けた記録
export interface Assignment {
  id: string
  missionId: string
  workerId: string
  status: AssignmentStatus
  appliedAt: number
  checkedInAt: number | null
  checkedOutAt: number | null
  approvedAt: number | null
}

// 到着の受け付けは開始 30 分前から
export const CHECKIN_OPENS_BEFORE_MS = 30 * 60_000
// 退勤から 15 分たっても企業が承認しなければ自動で確定する
export const AUTO_APPROVE_AFTER_MS = 15 * 60_000

export type ApplyError = 'CLOSED' | 'ALREADY_APPLIED' | 'RANK_TOO_LOW' | 'FULL'

export function judgeApplication(input: {
  worker: Worker
  mission: Mission
  appliedCount: number
  alreadyApplied: boolean
  now: number
}): Result<void, ApplyError> {
  const { worker, mission, appliedCount, alreadyApplied, now } = input
  // 応募済みの人には、締め切り後でも「応募済み」と伝える
  if (alreadyApplied) return err('ALREADY_APPLIED')
  if (!isOpenForApplication(mission, now)) return err('CLOSED')
  if (!meetsRank(worker.rank, mission.requiredRank)) return err('RANK_TOO_LOW')
  if (appliedCount >= mission.capacity) return err('FULL')
  return ok(undefined)
}

export function createAssignment(input: {
  id: string
  missionId: string
  workerId: string
  now: number
}): Assignment {
  return {
    id: input.id,
    missionId: input.missionId,
    workerId: input.workerId,
    status: 'applied',
    appliedAt: input.now,
    checkedInAt: null,
    checkedOutAt: null,
    approvedAt: null,
  }
}

export type CheckInError = 'INVALID_STATUS' | 'WRONG_CODE' | 'TOO_EARLY' | 'ENDED'

// 到着確認コードは前後の空白と大文字・小文字の違いを無視して比べる
export function normalizeCheckinCode(code: string): string {
  return code.trim().toUpperCase()
}

export function checkIn(
  assignment: Assignment,
  mission: Mission,
  code: string,
  now: number,
): Result<Assignment, CheckInError> {
  if (assignment.status !== 'applied') return err('INVALID_STATUS')
  // 受付時間の外ではコードが合っているかを答えない（時間外に総当たりで探らせないため）
  if (now < mission.startsAt - CHECKIN_OPENS_BEFORE_MS) return err('TOO_EARLY')
  if (now >= mission.endsAt) return err('ENDED')
  if (normalizeCheckinCode(code) !== normalizeCheckinCode(mission.checkinCode))
    return err('WRONG_CODE')
  return ok({ ...assignment, status: 'working', checkedInAt: now })
}

export type CheckOutError = 'INVALID_STATUS'

export function checkOut(assignment: Assignment, now: number): Result<Assignment, CheckOutError> {
  if (assignment.status !== 'working') return err('INVALID_STATUS')
  return ok({ ...assignment, status: 'completed', checkedOutAt: now })
}

// 自動確定の時刻（退勤前は null）
export function autoApprovalDueAt(assignment: Assignment): number | null {
  if (assignment.status !== 'completed' || assignment.checkedOutAt === null) return null
  return assignment.checkedOutAt + AUTO_APPROVE_AFTER_MS
}

// 自動確定の時刻を過ぎていれば確定済みにして返す（過ぎていなければそのまま）
export function settleAutoApproval(assignment: Assignment, now: number): Assignment {
  const dueAt = autoApprovalDueAt(assignment)
  if (dueAt === null || now < dueAt) return assignment
  return { ...assignment, status: 'approved', approvedAt: dueAt }
}

export interface WorkRecord {
  // 退勤まで終えた件数（確定前を含む）
  completedCount: number
  // そのうち企業の承認を待っている件数
  pendingCount: number
  // 確定した報酬の合計（承認待ちの分は含めない）
  confirmedRewardYen: number
}

export function summarizeWorkRecord(
  items: { status: AssignmentStatus; rewardYen: number }[],
): WorkRecord {
  return {
    completedCount: items.filter((i) => i.status === 'completed' || i.status === 'approved').length,
    pendingCount: items.filter((i) => i.status === 'completed').length,
    confirmedRewardYen: items
      .filter((i) => i.status === 'approved')
      .reduce((sum, i) => sum + i.rewardYen, 0),
  }
}
