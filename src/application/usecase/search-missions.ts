import {
  isOpenForApplication,
  matchesFilter,
  offeredFirst,
  type Mission,
  type MissionFilter,
} from '@/domain/mission'
import type {
  AssignmentRepository,
  FavoriteRepository,
  MissionRepository,
  OfferRepository,
} from '@/domain/repositories'
import type { Clock } from '../ports'

export interface MissionWithVacancy {
  mission: Mission
  appliedCount: number
}

export interface MissionSearchResult {
  missions: MissionWithVacancy[]
  // 見つかった案件のうち、このワーカーがお気に入りに入れているもの
  favoriteIds: string[]
  // 見つかった案件のうち、このワーカーに企業からオファーが届いているもの
  offeredIds: string[]
}

export class SearchMissions {
  constructor(
    private readonly missions: MissionRepository,
    private readonly assignments: AssignmentRepository,
    private readonly favorites: FavoriteRepository,
    private readonly offers: OfferRepository,
    private readonly clock: Clock,
  ) {}

  async execute(
    filter: MissionFilter,
    // お気に入りを調べるワーカーと、お気に入りだけに絞るか
    viewer?: { workerId: string; onlyFavorites: boolean },
  ): Promise<MissionSearchResult> {
    const now = this.clock.now()
    const favorites = new Set(viewer ? await this.favorites.listMissionIds(viewer.workerId) : [])
    const open = (await this.missions.listNotEnded(now)).filter(
      (m) =>
        isOpenForApplication(m, now) &&
        matchesFilter(m, filter) &&
        (!viewer?.onlyFavorites || favorites.has(m.id)),
    )
    const offered = new Set(viewer ? await this.offers.listMissionIds(viewer.workerId) : [])
    const counts = await this.assignments.countByMissions(open.map((m) => m.id))
    return {
      missions: offeredFirst(open, offered).map((mission) => ({
        mission,
        appliedCount: counts.get(mission.id) ?? 0,
      })),
      favoriteIds: open.filter((m) => favorites.has(m.id)).map((m) => m.id),
      offeredIds: open.filter((m) => offered.has(m.id)).map((m) => m.id),
    }
  }
}
