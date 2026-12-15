import { beforeEach, describe, expect, it } from 'vitest'
import { buildAssignment, buildMission, HOUR, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryAssignmentRepository,
  InMemoryFavoriteRepository,
  InMemoryOfferRepository,
  InMemoryMissionRepository,
} from '@/testing/in-memory'
import { SearchMissions } from './search-missions'

describe('SearchMissions', () => {
  const missions = new InMemoryMissionRepository([
    buildMission({ id: 'later', area: '渋谷', startsAt: NOW + 5 * HOUR, endsAt: NOW + 8 * HOUR }),
    buildMission({ id: 'soon', area: '新宿', startsAt: NOW + HOUR, endsAt: NOW + 3 * HOUR }),
    buildMission({ id: 'started', startsAt: NOW - HOUR, endsAt: NOW + HOUR }),
    buildMission({ id: 'ended', startsAt: NOW - 5 * HOUR, endsAt: NOW - HOUR }),
  ])
  const assignments = new InMemoryAssignmentRepository([buildAssignment({ missionId: 'soon' })])
  // お気に入りはテストごとに作り直す（順番に左右されないように）
  let offers = new InMemoryOfferRepository()
  let favorites = new InMemoryFavoriteRepository()
  let usecase = new SearchMissions(missions, assignments, favorites, offers, new FixedClock(NOW))
  beforeEach(() => {
    offers = new InMemoryOfferRepository()
    favorites = new InMemoryFavoriteRepository()
    usecase = new SearchMissions(missions, assignments, favorites, offers, new FixedClock(NOW))
  })

  it('正常系: 条件なしの場合、開始前の案件だけを開始の早い順に応募数つきで返すこと', async () => {
    const found = await usecase.execute({})

    expect(found.missions.map((f) => [f.mission.id, f.appliedCount])).toEqual([
      ['soon', 1],
      ['later', 0],
    ])
  })

  it('正常系: エリアを指定した場合、そのエリアの案件だけを返すこと', async () => {
    const found = await usecase.execute({ area: '渋谷' })
    expect(found.missions.map((f) => f.mission.id)).toEqual(['later'])
  })

  it('境界値: 条件に合う案件が無い場合、空の配列を返すこと', async () => {
    expect((await usecase.execute({ area: '札幌' })).missions).toEqual([])
  })

  it('正常系: お気に入りに入れた案件がある場合、その ID を favoriteIds で返すこと', async () => {
    await favorites.add('worker-1', 'later')

    const found = await usecase.execute({}, { workerId: 'worker-1', onlyFavorites: false })

    expect(found.missions).toHaveLength(2)
    expect(found.favoriteIds).toEqual(['later'])
  })

  it('正常系: お気に入りだけに絞る場合、お気に入りに入れた案件だけを返すこと', async () => {
    await favorites.add('worker-1', 'later')

    const found = await usecase.execute({}, { workerId: 'worker-1', onlyFavorites: true })

    expect(found.missions.map((f) => f.mission.id)).toEqual(['later'])
  })

  it('境界値: ほかのワーカーのお気に入りは、自分のお気に入りに数えないこと', async () => {
    await favorites.add('worker-2', 'soon')

    const found = await usecase.execute({}, { workerId: 'worker-9', onlyFavorites: true })

    expect(found.missions).toEqual([])
  })

  it('正常系: 企業からオファーが届いている案件がある場合、その ID を offeredIds で返すこと', async () => {
    offers.give('later', 'worker-1')

    const mine = await usecase.execute({}, { workerId: 'worker-1', onlyFavorites: false })
    const others = await usecase.execute({}, { workerId: 'worker-2', onlyFavorites: false })

    expect(mine.offeredIds).toEqual(['later'])
    expect(others.offeredIds).toEqual([])
    // オファーの案件は、開始が遅くても先頭に出る
    expect(mine.missions.map((f) => f.mission.id)).toEqual(['later', 'soon'])
    expect(others.missions.map((f) => f.mission.id)).toEqual(['soon', 'later'])
  })
})
