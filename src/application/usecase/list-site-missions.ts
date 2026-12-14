import type { Mission } from '@/domain/mission'
import type { AssignmentRepository, MissionRepository } from '@/domain/repositories'
import type { Clock } from '../ports'

export interface SiteMission {
  mission: Mission
  appliedCount: number
}

// 企業側: 現場に掲示する QR を出すための案件一覧
export class ListSiteMissions {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<SiteMission[]> {
    const missions = await this.missions.listNotEnded(this.clock.now())
    const counts = await this.assignments.countByMissions(missions.map((m) => m.id))
    return missions.map((mission) => ({ mission, appliedCount: counts.get(mission.id) ?? 0 }))
  }
}
