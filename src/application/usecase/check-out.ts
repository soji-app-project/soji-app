import {
  checkOut,
  type Assignment,
  type CheckOutError,
  type WorkOutcome,
} from '@/domain/assignment'
import type {
  AssignmentRepository,
  MissionRepository,
  PhotoRepository,
} from '@/domain/repositories'
import { err, type Result } from '@/domain/result'
import type { Clock } from '../ports'

export class CheckOut {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly photos: PhotoRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    workerId: string
    assignmentId: string
    outcome: WorkOutcome
    transportClaimYen?: number
    checked?: number[]
    dirtLevel?: number | null
  }): Promise<Result<Assignment, CheckOutError | 'NOT_FOUND'>> {
    const assignment = await this.assignments.findById(input.assignmentId)
    if (!assignment || assignment.workerId !== input.workerId) return err('NOT_FOUND')
    const mission = await this.missions.findById(assignment.missionId)
    if (!mission) return err('NOT_FOUND')
    const result = checkOut(assignment, mission, input.outcome, this.clock.now(), {
      transportClaimYen: input.transportClaimYen,
      checked: input.checked,
      dirtLevel: input.dirtLevel,
      photos: await this.photos.listByAssignments([assignment.id]),
    })
    if (!result.ok) return result
    // 判定のあとに別の操作で状態が変わっていたら、保存せずに失敗として返す
    const saved = await this.assignments.transition(result.value, 'working')
    return saved ? result : err('INVALID_STATUS')
  }
}
