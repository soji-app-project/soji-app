import { summarizeWorkRecord, type WorkRecord } from '@/domain/assignment'
import type { ListMyAssignments } from './list-my-assignments'

export class GetWorkerProfile {
  constructor(private readonly listMyAssignments: ListMyAssignments) {}

  async execute(workerId: string): Promise<WorkRecord> {
    const mine = await this.listMyAssignments.execute(workerId)
    return summarizeWorkRecord(
      mine.map(({ assignment, mission }) => ({
        status: assignment.status,
        rewardYen: mission.rewardYen,
      })),
    )
  }
}
