import {
  judgeApplication,
  settleAutoApproval,
  type ApplyError,
  type Assignment,
} from '@/domain/assignment'
import type { Mission } from '@/domain/mission'
import type {
  AssignmentRepository,
  MissionRepository,
  WorkerRepository,
} from '@/domain/repositories'
import { err, ok, type Result } from '@/domain/result'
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
    const [counts, found] = await Promise.all([
      this.assignments.countByMissions([mission.id]),
      this.assignments.findByWorkerAndMission(worker.id, mission.id),
    ])
    // 一覧と同じく、自動確定の時刻を過ぎていれば確定として見せる
    const myAssignment = found ? settleAutoApproval(found, now) : null
    const appliedCount = counts.get(mission.id) ?? 0
    const judged = judgeApplication({
      worker,
      mission,
      appliedCount,
      alreadyApplied: myAssignment !== null,
      now,
    })
    return ok({ mission, appliedCount, myAssignment, blockedBy: judged.ok ? null : judged.error })
  }
}
