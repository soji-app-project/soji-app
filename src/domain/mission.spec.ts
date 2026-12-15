import { describe, expect, it } from 'vitest'
import { buildMission, HOUR, NOW } from '@/testing/fixtures'
import {
  isOpenForApplication,
  matchesFilter,
  matchesKeyword,
  offeredFirst,
  overlapsInTime,
  transportPayYen,
} from './mission'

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

describe('matchesKeyword', () => {
  const mission = buildMission({
    area: '新宿',
    address: '東京都新宿区新宿 3-1-1 テストビル 2 階',
    nearestStation: '新宿三丁目',
    companyName: 'ホテル ルミエール',
    title: '客室清掃',
  })

  it('正常系: 駅名・都道府県・店舗名・作業名のどれかに含まれる語の場合、true を返すこと', () => {
    expect(matchesKeyword(mission, '新宿三丁目')).toBe(true)
    expect(matchesKeyword(mission, '東京都')).toBe(true)
    expect(matchesKeyword(mission, 'ルミエール')).toBe(true)
    expect(matchesKeyword(mission, '客室')).toBe(true)
  })

  it('正常系: 「駅」を付けた駅名の場合、駅名に当たること', () => {
    expect(matchesKeyword(mission, '新宿三丁目駅')).toBe(true)
  })

  it('正常系: 空白で区切った語の場合、すべてを含むときだけ true を返すこと', () => {
    expect(matchesKeyword(mission, '東京都　客室')).toBe(true)
    expect(matchesKeyword(mission, '東京都 大阪')).toBe(false)
  })

  it('正常系: 全角と半角・大文字と小文字が違う場合、同じ語として比べること', () => {
    expect(matchesKeyword(buildMission({ companyName: 'ABC Hotel' }), 'ａｂｃ')).toBe(true)
  })

  it('異常系: どこにも含まれない語の場合、false を返すこと', () => {
    expect(matchesKeyword(mission, '札幌')).toBe(false)
  })

  it('境界値: 空白だけの検索語の場合、絞り込まないこと', () => {
    expect(matchesKeyword(mission, '  ')).toBe(true)
  })

  it('正常系: matchesFilter に keyword を渡した場合、検索語で絞ること', () => {
    expect(matchesFilter(mission, { keyword: '新宿' })).toBe(true)
    expect(matchesFilter(mission, { keyword: '品川' })).toBe(false)
  })
})

describe('transportPayYen', () => {
  it('正常系: 交通費を出さない案件の場合、申告があっても 0 円になること', () => {
    expect(transportPayYen({ transportKind: 'none', transportYen: 0 }, 800)).toBe(0)
  })

  it('正常系: 一律の案件の場合、申告に関わらず決まった額になること', () => {
    expect(transportPayYen({ transportKind: 'flat', transportYen: 500 }, 0)).toBe(500)
    expect(transportPayYen({ transportKind: 'flat', transportYen: 500 }, 900)).toBe(500)
  })

  it('正常系: 実費の案件で上限より少ない申告の場合、申告した額になること', () => {
    expect(transportPayYen({ transportKind: 'capped', transportYen: 1000 }, 640)).toBe(640)
  })

  it('境界値: 実費の案件で上限ちょうど・上限を超える申告の場合、上限の額になること', () => {
    expect(transportPayYen({ transportKind: 'capped', transportYen: 1000 }, 1000)).toBe(1000)
    expect(transportPayYen({ transportKind: 'capped', transportYen: 1000 }, 1001)).toBe(1000)
  })

  it('異常系: 実費の案件で負の申告の場合、0 円になること', () => {
    expect(transportPayYen({ transportKind: 'capped', transportYen: 1000 }, -1)).toBe(0)
  })
})

describe('offeredFirst', () => {
  const missions = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]

  it('正常系: オファーの届いた案件を先に並べ、それぞれの中の順番は変えないこと', () => {
    expect(offeredFirst(missions, new Set(['d', 'b'])).map((m) => m.id)).toEqual([
      'b',
      'd',
      'a',
      'c',
    ])
  })

  it('境界値: オファーが 1 件も無い場合、順番を変えないこと', () => {
    expect(offeredFirst(missions, new Set())).toEqual(missions)
  })
})
