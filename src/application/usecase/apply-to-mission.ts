import {
  createAssignment,
  judgeApplication,
  type ApplyError,
  type Assignment,
} from '@/domain/assignment'
import type {
  AssignmentRepository,
  MissionRepository,
  WorkerRepository,
} from '@/domain/repositories'
import { err, ok, type Result } from '@/domain/result'
import type { Clock, IdGenerator } from '../ports'

export class ApplyToMission {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly workers: WorkerRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(input: {
    workerId: string
    missionId: string
  }): Promise<Result<Assignment, ApplyError | 'NOT_FOUND'>> {
    const [mission, worker] = await Promise.all([
      this.missions.findById(input.missionId),
      this.workers.findById(input.workerId),
    ])
    if (!mission || !worker) return err('NOT_FOUND')
    const [counts, existing] = await Promise.all([
      this.assignments.countByMissions([mission.id]),
      this.assignments.findByWorkerAndMission(worker.id, mission.id),
    ])
    const now = this.clock.now()
    const judged = judgeApplication({
      worker,
      mission,
      appliedCount: counts.get(mission.id) ?? 0,
      alreadyApplied: existing !== null,
      now,
    })
    if (!judged.ok) return judged
    const assignment = createAssignment({
      id: this.ids.next(),
      missionId: mission.id,
      workerId: worker.id,
      now,
    })
    // 上の判定のあとに別の応募が入った場合は、登録の時点でもう一度はじく
    const added = await this.assignments.addIfVacant(assignment, mission.capacity)
    if (added !== 'ADDED') return err(added)
    return ok(assignment)
  }
}
