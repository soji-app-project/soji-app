import { describe, expect, it } from 'vitest'
import { buildAssignment, buildMission, HOUR, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryAssignmentRepository,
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
  const usecase = new SearchMissions(missions, assignments, new FixedClock(NOW))

  it('正常系: 条件なしの場合、開始前の案件だけを開始の早い順に応募数つきで返すこと', async () => {
    const found = await usecase.execute({})

    expect(found.map((f) => [f.mission.id, f.appliedCount])).toEqual([
      ['soon', 1],
      ['later', 0],
    ])
  })

  it('正常系: エリアを指定した場合、そのエリアの案件だけを返すこと', async () => {
    const found = await usecase.execute({ area: '渋谷' })
    expect(found.map((f) => f.mission.id)).toEqual(['later'])
  })

  it('境界値: 条件に合う案件が無い場合、空の配列を返すこと', async () => {
    expect(await usecase.execute({ area: '札幌' })).toEqual([])
  })
})
