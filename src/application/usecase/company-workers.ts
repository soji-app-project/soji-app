import { confirmedAt, holdsSeat } from '@/domain/assignment'
import { MAX_FAVORITE_WORKERS } from '@/domain/company'
import { isOpenForApplication } from '@/domain/mission'
import type {
  AssignmentRepository,
  FavoriteWorkerRepository,
  MissionRepository,
  OfferRepository,
  WorkerRepository,
} from '@/domain/repositories'
import { err, ok, type Result } from '@/domain/result'
import {
  isSelectableMonth,
  linesInMonth,
  totalOf,
  type StatementLine,
  type StatementTotal,
  type YearMonth,
} from '@/domain/statement'
import type { Clock } from '../ports'

// 企業側: 自社の案件に来たワーカーを、お気に入りに登録する・外す
// （ワーカーは応募の ID で指す。自社の案件に応募したことのある人だけを登録できる）
export class SetFavoriteWorker {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly favoriteWorkers: FavoriteWorkerRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    companyId: string
    assignmentId: string
    favorite: boolean
  }): Promise<Result<boolean, 'NOT_FOUND' | 'FAVORITE_WORKERS_FULL'>> {
    const assignment = await this.assignments.findById(input.assignmentId)
    // 取り消した応募からは登録できない（応募と取り消しを繰り返して登録を増やせないように）
    if (!assignment || !holdsSeat(assignment.status)) return err('NOT_FOUND')
    const mission = await this.missions.findById(assignment.missionId)
    // ほかの企業の案件の応募は、無いものとして扱う
    if (!mission || mission.companyId !== input.companyId) return err('NOT_FOUND')
    if (!input.favorite) {
      await this.favoriteWorkers.remove(input.companyId, assignment.workerId)
      return ok(false)
    }
    const added = await this.favoriteWorkers.addIfRoom(
      input.companyId,
      assignment.workerId,
      this.clock.now(),
      MAX_FAVORITE_WORKERS,
    )
    return added ? ok(true) : err('FAVORITE_WORKERS_FULL')
  }
}

// 企業側: お気に入りのワーカーの全員に、募集中の自社の案件へのオファーを出す
// （オファーは知らせるだけで、枠の取り置きはしない。応募の決まりはほかの人と同じ）
export class SendOffers {
  constructor(
    private readonly missions: MissionRepository,
    private readonly favoriteWorkers: FavoriteWorkerRepository,
    private readonly offers: OfferRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    companyId: string
    missionId: string
  }): Promise<Result<{ sent: number }, 'NOT_FOUND' | 'CLOSED' | 'NO_FAVORITE_WORKERS'>> {
    const now = this.clock.now()
    const mission = await this.missions.findById(input.missionId)
    if (!mission || mission.companyId !== input.companyId) return err('NOT_FOUND')
    if (!isOpenForApplication(mission, now)) return err('CLOSED')
    const workerIds = await this.favoriteWorkers.listWorkerIds(input.companyId)
    if (workerIds.length === 0) return err('NO_FAVORITE_WORKERS')
    return ok({ sent: await this.offers.addForFavorites(input.companyId, mission.id, now) })
  }
}

export interface Statement {
  yearMonth: YearMonth
  lines: StatementLine[]
  total: StatementTotal
}

// 企業側: その月（日本時間）に確定した支払いの明細
export class GetStatement {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly workers: WorkerRepository,
    private readonly clock: Clock,
  ) {}

  async execute(
    companyId: string,
    yearMonth: YearMonth,
  ): Promise<Result<Statement, 'BAD_REQUEST'>> {
    const now = this.clock.now()
    if (!isSelectableMonth(yearMonth, now)) return err('BAD_REQUEST')
    const missions = await this.missions.listByCompany(companyId)
    const missionById = new Map(missions.map((m) => [m.id, m]))
    const all = await this.assignments.findByMissions(missions.map((m) => m.id))
    const confirmed = all.flatMap((assignment) => {
      const mission = missionById.get(assignment.missionId)
      const approvedAt = mission ? confirmedAt(assignment, mission, now) : null
      return mission && approvedAt !== null ? [{ assignment, mission, approvedAt }] : []
    })
    const inMonth = linesInMonth(confirmed, yearMonth)
    const workers = await this.workers.findByIds([
      ...new Set(inMonth.map((item) => item.assignment.workerId)),
    ])
    const nameById = new Map(workers.map((w) => [w.id, w.name]))
    const lines: StatementLine[] = inMonth.map(({ assignment, mission, approvedAt }) => ({
      assignmentId: assignment.id,
      approvedAt,
      missionTitle: mission.title,
      venueName: mission.companyName,
      workerName: nameById.get(assignment.workerId) ?? '',
      partial: assignment.outcome === 'partial',
      payYen: assignment.payYen ?? 0,
      transportYen: assignment.transportYen ?? 0,
    }))
    return ok({ yearMonth, lines, total: totalOf(lines) })
  }
}
