import type { FavoriteRepository, MissionRepository } from '@/domain/repositories'
import { err, ok, type Result } from '@/domain/result'
import type { Clock } from '../ports'

// ワーカー側: 気になる案件に印を付ける・外す（応募とは別で、何度でも付け外しできる）
export class SetFavorite {
  constructor(
    private readonly missions: MissionRepository,
    private readonly favorites: FavoriteRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    workerId: string
    missionId: string
    favorite: boolean
  }): Promise<Result<boolean, 'NOT_FOUND'>> {
    if (!(await this.missions.findById(input.missionId))) return err('NOT_FOUND')
    if (input.favorite) await this.favorites.add(input.workerId, input.missionId, this.clock.now())
    else await this.favorites.remove(input.workerId, input.missionId)
    return ok(input.favorite)
  }
}

export class ListFavorites {
  constructor(private readonly favorites: FavoriteRepository) {}

  execute(workerId: string): Promise<string[]> {
    return this.favorites.listMissionIds(workerId)
  }
}
