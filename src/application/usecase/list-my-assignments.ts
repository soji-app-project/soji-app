import { settleAutoApproval, type Assignment } from '@/domain/assignment'
import type { Mission } from '@/domain/mission'
import type { AssignmentRepository, MissionRepository } from '@/domain/repositories'
import type { Clock } from '../ports'

export interface AssignmentWithMission {
  assignment: Assignment
  mission: Mission
  appliedCount: number
}

export class ListMyAssignments {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly clock: Clock,
  ) {}

  async execute(workerId: string): Promise<AssignmentWithMission[]> {
    const now = this.clock.now()
    const found = await this.assignments.findByWorker(workerId)
    // 自動確定の時刻を過ぎたものは読み出しのときに確定して保存する
    const settled = await Promise.all(
      found.map(async (a) => {
        const next = settleAutoApproval(a, now)
        if (next !== a) await this.assignments.save(next)
        return next
      }),
    )
    const missions = await this.missions.findByIds([...new Set(settled.map((a) => a.missionId))])
    const byId = new Map(missions.map((m) => [m.id, m]))
    const counts = await this.assignments.countByMissions(missions.map((m) => m.id))
    return settled
      .flatMap((assignment) => {
        const mission = byId.get(assignment.missionId)
        return mission ? [{ assignment, mission, appliedCount: counts.get(mission.id) ?? 0 }] : []
      })
      .sort((a, b) => a.mission.startsAt - b.mission.startsAt)
  }
}
