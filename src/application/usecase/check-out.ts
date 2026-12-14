import { checkOut, type Assignment, type CheckOutError } from '@/domain/assignment'
import type { AssignmentRepository } from '@/domain/repositories'
import { err, type Result } from '@/domain/result'
import type { Clock } from '../ports'

export class CheckOut {
  constructor(
    private readonly assignments: AssignmentRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    workerId: string
    assignmentId: string
  }): Promise<Result<Assignment, CheckOutError | 'NOT_FOUND'>> {
    const assignment = await this.assignments.findById(input.assignmentId)
    if (!assignment || assignment.workerId !== input.workerId) return err('NOT_FOUND')
    const result = checkOut(assignment, this.clock.now())
    if (result.ok) await this.assignments.save(result.value)
    return result
  }
}
