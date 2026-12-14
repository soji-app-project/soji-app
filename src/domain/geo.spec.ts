import { describe, expect, it } from 'vitest'
import { distanceKm, isWithinBounds } from './geo'

describe('isWithinBounds', () => {
  const bounds = { west: 139.69, south: 35.68, east: 139.71, north: 35.7 }

  it('正常系: 範囲の内側の点は true、外側の点は false を返すこと', () => {
    expect(isWithinBounds({ lat: 35.69, lng: 139.7 }, bounds)).toBe(true)
    expect(isWithinBounds({ lat: 35.72, lng: 139.7 }, bounds)).toBe(false)
    expect(isWithinBounds({ lat: 35.69, lng: 139.68 }, bounds)).toBe(false)
  })

  it('境界値: 範囲の端にちょうど乗る点は true を返すこと', () => {
    expect(isWithinBounds({ lat: 35.7, lng: 139.71 }, bounds)).toBe(true)
    expect(isWithinBounds({ lat: 35.68, lng: 139.69 }, bounds)).toBe(true)
  })
})

describe('distanceKm', () => {
  it('正常系: 新宿駅と渋谷駅のあいだを約 3.4 km と返すこと', () => {
    const shinjuku = { lat: 35.6896, lng: 139.7006 }
    const shibuya = { lat: 35.658, lng: 139.7016 }
    expect(distanceKm(shinjuku, shibuya)).toBeCloseTo(3.5, 1)
  })

  it('境界値: 同じ点どうしの距離は 0 を返すこと', () => {
    expect(distanceKm({ lat: 35, lng: 139 }, { lat: 35, lng: 139 })).toBe(0)
  })
})
