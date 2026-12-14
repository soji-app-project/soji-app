import { describe, expect, it } from 'vitest'
import { buildMission, HOUR, NOW } from '@/testing/fixtures'
import { isOpenForApplication, matchesFilter, overlapsInTime } from './mission'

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

  it('正常系: 地図の範囲で絞る場合、範囲の外にある案件は false を返すこと', () => {
    const around = { west: 139.69, south: 35.68, east: 139.71, north: 35.7 }
    const elsewhere = { west: 139.75, south: 35.6, east: 139.8, north: 35.65 }
    expect(matchesFilter(mission, { bounds: around })).toBe(true)
    expect(matchesFilter(mission, { bounds: elsewhere })).toBe(false)
  })

  it('正常系: 中心からの距離で絞る場合、半径の外にある案件は false を返すこと', () => {
    // 案件の位置（35.69, 139.7）から南へ約 3.3 km の地点
    const center = { lat: 35.66, lng: 139.7 }
    expect(matchesFilter(mission, { near: { center, radiusKm: 5 } })).toBe(true)
    expect(matchesFilter(mission, { near: { center, radiusKm: 3 } })).toBe(false)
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

describe('overlapsInTime', () => {
  const base = buildMission({ startsAt: NOW, endsAt: NOW + 3 * HOUR })

  it('正常系: 時間帯が一部でも重なる場合、true を返すこと', () => {
    const later = buildMission({ startsAt: NOW + 2 * HOUR, endsAt: NOW + 5 * HOUR })
    expect(overlapsInTime(base, later)).toBe(true)
    expect(overlapsInTime(later, base)).toBe(true)
  })

  it('境界値: 片方の終了ともう片方の開始が同じ時刻の場合、false を返すこと', () => {
    const next = buildMission({ startsAt: NOW + 3 * HOUR, endsAt: NOW + 5 * HOUR })
    expect(overlapsInTime(base, next)).toBe(false)
  })

  it('境界値: 1 ミリ秒だけ重なる場合、true を返すこと', () => {
    const next = buildMission({ startsAt: NOW + 3 * HOUR - 1, endsAt: NOW + 5 * HOUR })
    expect(overlapsInTime(base, next)).toBe(true)
  })

  it('正常系: 片方がもう片方をすっぽり含む場合、true を返すこと', () => {
    const inner = buildMission({ startsAt: NOW + HOUR, endsAt: NOW + 2 * HOUR })
    expect(overlapsInTime(base, inner)).toBe(true)
  })
})
