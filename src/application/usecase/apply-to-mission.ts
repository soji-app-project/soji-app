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
import { loadApplicationFacts } from '../application-facts'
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
    // ワーカーが画面で見ていた内容の版（渡されたときは、いまの版と同じかを確かめる）
    revision?: number
  }): Promise<Result<Assignment, ApplyError | 'NOT_FOUND' | 'CHANGED'>> {
    const [mission, worker] = await Promise.all([
      this.missions.findById(input.missionId),
      this.workers.findById(input.workerId),
    ])
    if (!mission || !worker) return err('NOT_FOUND')
    // 見ていたあとに企業が内容を変えていたら、同意していない条件での応募になるので断る
    if (input.revision !== undefined && input.revision !== mission.revision) return err('CHANGED')
    const facts = await loadApplicationFacts(
      { missions: this.missions, assignments: this.assignments },
      worker.id,
      mission,
    )
    const now = this.clock.now()
    const judged = judgeApplication({
      worker,
      mission,
      appliedCount: facts.appliedCount,
      previousStatus: facts.previous?.status ?? null,
      hasTimeOverlap: facts.hasTimeOverlap,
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
    const added = await this.assignments.addIfVacant(assignment, mission)
    if (added !== 'ADDED') return err(added)
    return ok(assignment)
  }
}
