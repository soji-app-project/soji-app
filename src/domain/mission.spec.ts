import { describe, expect, it } from 'vitest'
import { buildMission, NOW } from '@/testing/fixtures'
import { isOpenForApplication, matchesFilter } from './mission'

describe('matchesFilter', () => {
  const mission = buildMission({ area: '新宿', rewardYen: 6000, walkMinutes: 5, requiredRank: 'B' })

  it('正常系: 条件が空の場合、true を返すこと', () => {
    expect(matchesFilter(mission, {})).toBe(true)
  })

  it('正常系: エリアが一致する場合は true、違う場合は false を返すこと', () => {
    expect(matchesFilter(mission, { area: '新宿' })).toBe(true)
    expect(matchesFilter(mission, { area: '渋谷' })).toBe(false)
  })

  it('境界値: 報酬が下限と同じ場合は true、1 円足りない場合は false を返すこと', () => {
    expect(matchesFilter(mission, { minRewardYen: 6000 })).toBe(true)
    expect(matchesFilter(mission, { minRewardYen: 6001 })).toBe(false)
  })

  it('境界値: 徒歩が上限と同じ場合は true、1 分超える場合は false を返すこと', () => {
    expect(matchesFilter(mission, { maxWalkMinutes: 5 })).toBe(true)
    expect(matchesFilter(mission, { maxWalkMinutes: 4 })).toBe(false)
  })

  it('正常系: ワーカーのランクで絞る場合、必要ランクに届かない案件は false を返すこと', () => {
    expect(matchesFilter(mission, { workerRank: 'B' })).toBe(true)
    expect(matchesFilter(mission, { workerRank: 'C' })).toBe(false)
  })

  it('正常系: 複数の条件のうち 1 つでも外れる場合、false を返すこと', () => {
    expect(matchesFilter(mission, { area: '新宿', minRewardYen: 7000 })).toBe(false)
  })
})

describe('isOpenForApplication', () => {
  it('境界値: 開始の 1 ミリ秒前は true、開始時刻ちょうどは false を返すこと', () => {
    const mission = buildMission({ startsAt: NOW })
    expect(isOpenForApplication(mission, NOW - 1)).toBe(true)
    expect(isOpenForApplication(mission, NOW)).toBe(false)
  })
})
