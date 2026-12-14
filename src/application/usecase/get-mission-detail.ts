import { judgeApplication, settle, type ApplyError, type Assignment } from '@/domain/assignment'
import type { Mission } from '@/domain/mission'
import type {
  AssignmentRepository,
  MissionRepository,
  WorkerRepository,
} from '@/domain/repositories'
import { err, ok, type Result } from '@/domain/result'
import { loadApplicationFacts } from '../application-facts'
import type { Clock } from '../ports'

export interface MissionDetail {
  mission: Mission
  appliedCount: number
  myAssignment: Assignment | null
  // 応募できない理由（応募できるときは null）
  blockedBy: ApplyError | null
}

export class GetMissionDetail {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly workers: WorkerRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    workerId: string
    missionId: string
  }): Promise<Result<MissionDetail, 'NOT_FOUND'>> {
    const [mission, worker] = await Promise.all([
      this.missions.findById(input.missionId),
      this.workers.findById(input.workerId),
    ])
    if (!mission || !worker) return err('NOT_FOUND')
    const now = this.clock.now()
    const facts = await loadApplicationFacts(
      { missions: this.missions, assignments: this.assignments },
      worker.id,
      mission,
    )
    const judged = judgeApplication({
      worker,
      mission,
      appliedCount: facts.appliedCount,
      previousStatus: facts.previous?.status ?? null,
      hasTimeOverlap: facts.hasTimeOverlap,
      now,
    })
    return ok({
      mission,
      appliedCount: facts.appliedCount,
      // 一覧と同じく、時間の経過で決まる状態（確定・無断欠勤）に進めて見せる
      myAssignment: facts.previous ? settle(facts.previous, mission, now) : null,
      blockedBy: judged.ok ? null : judged.error,
    })
  }
}
