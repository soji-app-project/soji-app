import { describe, expect, it } from 'vitest'
import { buildMission, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryFavoriteRepository,
  InMemoryMissionRepository,
} from '@/testing/in-memory'
import { ListFavorites, SetFavorite } from './favorite-missions'

function setup() {
  const favorites = new InMemoryFavoriteRepository()
  const missions = new InMemoryMissionRepository([buildMission({ id: 'mission-1' })])
  return {
    set: new SetFavorite(missions, favorites, new FixedClock(NOW)),
    list: new ListFavorites(favorites),
  }
}

describe('SetFavorite', () => {
  it('正常系: お気に入りに入れた場合、そのワーカーのお気に入りに案件が入ること', async () => {
    const { set, list } = setup()

    const result = await set.execute({ workerId: 'w1', missionId: 'mission-1', favorite: true })

    expect(result).toEqual({ ok: true, value: true })
    expect(await list.execute('w1')).toEqual(['mission-1'])
  })

  it('正常系: お気に入りから外した場合、お気に入りが空になること', async () => {
    const { set, list } = setup()
    await set.execute({ workerId: 'w1', missionId: 'mission-1', favorite: true })

    await set.execute({ workerId: 'w1', missionId: 'mission-1', favorite: false })

    expect(await list.execute('w1')).toEqual([])
  })

  it('境界値: 同じ案件を 2 回お気に入りに入れた場合、1 件のままであること', async () => {
    const { set, list } = setup()
    await set.execute({ workerId: 'w1', missionId: 'mission-1', favorite: true })
    await set.execute({ workerId: 'w1', missionId: 'mission-1', favorite: true })

    expect(await list.execute('w1')).toEqual(['mission-1'])
  })

  it('異常系: 存在しない案件の場合、NOT_FOUND になること', async () => {
    const { set } = setup()

    const result = await set.execute({ workerId: 'w1', missionId: 'nope', favorite: true })

    expect(result).toEqual({ ok: false, error: 'NOT_FOUND' })
  })
})
