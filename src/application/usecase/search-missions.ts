import {
  isOpenForApplication,
  matchesFilter,
  type Mission,
  type MissionFilter,
} from '@/domain/mission'
import type { AssignmentRepository, MissionRepository } from '@/domain/repositories'
import type { Clock } from '../ports'

export interface MissionWithVacancy {
  mission: Mission
  appliedCount: number
}

export class SearchMissions {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly clock: Clock,
  ) {}

  async execute(filter: MissionFilter): Promise<MissionWithVacancy[]> {
    const now = this.clock.now()
    const open = (await this.missions.listNotEnded(now)).filter(
      (m) => isOpenForApplication(m, now) && matchesFilter(m, filter),
    )
    const counts = await this.assignments.countByMissions(open.map((m) => m.id))
    return open.map((mission) => ({ mission, appliedCount: counts.get(mission.id) ?? 0 }))
  }
}
