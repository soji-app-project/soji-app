import { checkIn, type Assignment, type CheckInError } from '@/domain/assignment'
import type { AssignmentRepository, MissionRepository } from '@/domain/repositories'
import { err, type Result } from '@/domain/result'
import type { Clock } from '../ports'

export class CheckIn {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    workerId: string
    assignmentId: string
    code: string
  }): Promise<Result<Assignment, CheckInError | 'NOT_FOUND'>> {
    const assignment = await this.assignments.findById(input.assignmentId)
    // 他人の応募は存在しないものとして扱う
    if (!assignment || assignment.workerId !== input.workerId) return err('NOT_FOUND')
    const mission = await this.missions.findById(assignment.missionId)
    if (!mission) return err('NOT_FOUND')
    const result = checkIn(assignment, mission, input.code, this.clock.now())
    if (!result.ok) return result
    // 判定のあとに別の操作で状態が変わっていたら、保存せずに失敗として返す
    const saved = await this.assignments.transition(result.value, 'applied')
    return saved ? result : err('INVALID_STATUS')
  }
}
