import { describe, expect, it } from 'vitest'
import {
  isSelectableMonth,
  shiftMonth,
  linesInMonth,
  tokyoMonthRange,
  tokyoYearMonth,
  totalOf,
} from './statement'

// 2026-12-01 00:00 JST
const DEC_1 = Date.UTC(2026, 10, 30, 15, 0, 0)

describe('tokyoYearMonth', () => {
  it('境界値: 日本時間の月初の 0 時ちょうどは新しい月、その 1 ミリ秒前は前の月になること', () => {
    expect(tokyoYearMonth(DEC_1)).toEqual({ year: 2026, month: 12 })
    expect(tokyoYearMonth(DEC_1 - 1)).toEqual({ year: 2026, month: 11 })
  })

  it('境界値: 12 月の次は翌年の 1 月になること', () => {
    const jan1 = Date.UTC(2026, 11, 31, 15, 0, 0)
    expect(tokyoYearMonth(jan1)).toEqual({ year: 2027, month: 1 })
  })
})

describe('tokyoMonthRange', () => {
  it('正常系: 日本時間の月初から翌月の月初の手前までを返すこと', () => {
    expect(tokyoMonthRange({ year: 2026, month: 12 })).toEqual({
      from: DEC_1,
      to: Date.UTC(2026, 11, 31, 15, 0, 0),
    })
  })
})

describe('shiftMonth', () => {
  it('境界値: 1 月の前は前の年の 12 月、12 月の次は次の年の 1 月になること', () => {
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 })
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 })
  })
})

describe('isSelectableMonth', () => {
  it('境界値: 日本時間の今月までは見られ、次の月は見られないこと', () => {
    expect(isSelectableMonth({ year: 2026, month: 12 }, DEC_1)).toBe(true)
    expect(isSelectableMonth({ year: 2027, month: 1 }, DEC_1)).toBe(false)
    expect(isSelectableMonth({ year: 2026, month: 12 }, DEC_1 - 1)).toBe(false)
  })

  it('境界値: 2020 年 1 月からは見られ、その前の月は見られないこと', () => {
    expect(isSelectableMonth({ year: 2020, month: 1 }, DEC_1)).toBe(true)
    expect(isSelectableMonth({ year: 2019, month: 12 }, DEC_1)).toBe(false)
  })

  it('異常系: 0 月・13 月・小数は見られないこと', () => {
    expect(isSelectableMonth({ year: 2026, month: 0 }, DEC_1)).toBe(false)
    expect(isSelectableMonth({ year: 2026, month: 13 }, DEC_1)).toBe(false)
    expect(isSelectableMonth({ year: 2026.5, month: 1 }, DEC_1)).toBe(false)
  })
})

describe('linesInMonth', () => {
  it('正常系: その月に確定した行だけを、確定の早い順に返すこと', () => {
    const lines = [
      { id: 'late', approvedAt: DEC_1 + 5000 },
      { id: 'before', approvedAt: DEC_1 - 1 },
      { id: 'first', approvedAt: DEC_1 },
      { id: 'next', approvedAt: Date.UTC(2026, 11, 31, 15, 0, 0) },
    ]

    expect(linesInMonth(lines, { year: 2026, month: 12 }).map((l) => l.id)).toEqual([
      'first',
      'late',
    ])
  })
})

describe('totalOf', () => {
  it('正常系: 件数と、報酬・交通費・その合計を返すこと', () => {
    expect(
      totalOf([
        { payYen: 6000, transportYen: 500 },
        { payYen: 2000, transportYen: 0 },
      ]),
    ).toEqual({ count: 2, payYen: 8000, transportYen: 500, totalYen: 8500 })
  })

  it('境界値: 行が無い場合、すべて 0 を返すこと', () => {
    expect(totalOf([])).toEqual({ count: 0, payYen: 0, transportYen: 0, totalYen: 0 })
  })
})
