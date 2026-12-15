import { summarizeWorkRecord, type WorkRecord } from '@/domain/assignment'
import { summarizeSkill, type SkillProfile } from '@/domain/skill'
import type { ListMyAssignments } from './list-my-assignments'

export class GetWorkerProfile {
  constructor(private readonly listMyAssignments: ListMyAssignments) {}

  async execute(workerId: string): Promise<WorkRecord & { skill: SkillProfile }> {
    const mine = (await this.listMyAssignments.execute(workerId)).map((item) => item.assignment)
    return { ...summarizeWorkRecord(mine), skill: summarizeSkill(mine) }
  }
}
