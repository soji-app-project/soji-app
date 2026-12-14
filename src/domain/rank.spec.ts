import { describe, expect, it } from 'vitest'
import { isRank, meetsRank } from './rank'

describe('meetsRank', () => {
  it('正常系: ワーカーのランクが必要ランクより高い場合、true を返すこと', () => {
    expect(meetsRank('A', 'B')).toBe(true)
  })

  it('境界値: ワーカーのランクが必要ランクと同じ場合、true を返すこと', () => {
    expect(meetsRank('B', 'B')).toBe(true)
  })

  it('異常系: ワーカーのランクが必要ランクより低い場合、false を返すこと', () => {
    expect(meetsRank('C', 'B')).toBe(false)
  })

  it('境界値: 最上位 S は最下位 C の案件を受けられ、逆は受けられないこと', () => {
    expect(meetsRank('S', 'C')).toBe(true)
    expect(meetsRank('C', 'S')).toBe(false)
  })
})

describe('isRank', () => {
  it('正常系: 定義されたランクの文字を渡した場合、true を返すこと', () => {
    expect(isRank('S')).toBe(true)
  })

  it('異常系: 定義されていない文字を渡した場合、false を返すこと', () => {
    expect(isRank('D')).toBe(false)
    expect(isRank('')).toBe(false)
  })
})
