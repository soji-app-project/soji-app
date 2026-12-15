import { describe, expect, it } from 'vitest'
import {
  epochToTokyoInput,
  placeUrl,
  tokyoInputToEpoch,
  extractCheckinCode,
  formatCountdown,
  formatDuration,
  formatUntil,
  formatYen,
  transportLabel,
} from './format'

const MINUTE = 60_000

describe('extractCheckinCode', () => {
  it('正常系: c パラメータつきの URL を渡した場合、コードを大文字で返すこと', () => {
    expect(extractCheckinCode('https://soji.example/sorties?c=abc123')).toBe('ABC123')
  })

  it('正常系: コードそのものを渡した場合、前後の空白を除いて大文字で返すこと', () => {
    expect(extractCheckinCode('  abc123 ')).toBe('ABC123')
  })

  it('異常系: c パラメータの無い URL（SOJI の QR でないもの）を渡した場合、空文字を返すこと', () => {
    expect(extractCheckinCode('https://example.com/x')).toBe('')
  })

  it('境界値: 空白だけを渡した場合、空文字を返すこと', () => {
    expect(extractCheckinCode('   ')).toBe('')
  })
})

describe('formatUntil', () => {
  it('境界値: 開始まで 1 秒でも残っていれば、開始済みでなく「あと 1 分」と表すこと', () => {
    expect(formatUntil(1000, 0)).toBe('あと 1 分')
  })

  it('境界値: 59 分後は分で、60 分後は時間で表すこと', () => {
    expect(formatUntil(59 * MINUTE, 0)).toBe('あと 59 分')
    expect(formatUntil(60 * MINUTE, 0)).toBe('あと 1 時間')
  })

  it('境界値: 23 時間後は時間で、24 時間後は日で表すこと', () => {
    expect(formatUntil(23 * 60 * MINUTE, 0)).toBe('あと 23 時間')
    expect(formatUntil(24 * 60 * MINUTE, 0)).toBe('あと 1 日')
  })

  it('境界値: 開始時刻を過ぎている場合、開始済みと表すこと', () => {
    expect(formatUntil(0, 1)).toBe('開始済み')
  })
})

describe('formatCountdown', () => {
  it('正常系: 残り 14 分 5 秒を「14 分 05 秒」と表すこと', () => {
    expect(formatCountdown(14 * MINUTE + 5000)).toBe('14 分 05 秒')
  })

  it('境界値: 残りが負の場合、「0 分 00 秒」と表すこと', () => {
    expect(formatCountdown(-1)).toBe('0 分 00 秒')
  })
})

describe('formatYen', () => {
  it('正常系: 3 桁ごとに区切り、円記号を付けること', () => {
    expect(formatYen(12500)).toBe('¥12,500')
  })
})

describe('placeUrl', () => {
  const place = {
    companyName: 'テストホテル',
    address: '東京都新宿区新宿 3-1-1 テストビル 2 階',
    lat: 35.6909,
    lng: 139.7046,
  }

  it('正常系: 施設名と住所を検索語にした Google マップの URL を返すこと', () => {
    const url = new URL(placeUrl(place))
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/')
    expect(url.searchParams.get('api')).toBe('1')
    expect(url.searchParams.get('query')).toBe(
      'テストホテル 東京都新宿区新宿 3-1-1 テストビル 2 階',
    )
  })

  it('境界値: 住所が空のとき、緯度と経度を検索語にすること', () => {
    const url = new URL(placeUrl({ ...place, address: '' }))
    expect(url.searchParams.get('query')).toBe('35.6909,139.7046')
  })
})

describe('formatDuration', () => {
  it('正常系: 1 時間に満たない場合、分だけを返す', () => {
    expect(formatDuration(5 * 60_000)).toBe('5 分')
  })

  it('正常系: 1 時間以上の場合、時間と 2 桁の分を返す', () => {
    expect(formatDuration(65 * 60_000)).toBe('1 時間 05 分')
  })

  it('境界値: 1 分に満たない場合、切り捨てて 0 分を返す', () => {
    expect(formatDuration(59_999)).toBe('0 分')
  })

  it('異常系: 負の値の場合、0 分を返す', () => {
    expect(formatDuration(-1)).toBe('0 分')
  })
})

describe('tokyoInputToEpoch / epochToTokyoInput', () => {
  // 2026-12-16 10:00 の日本時間は、UTC では同じ日の 01:00
  const AT = Date.UTC(2026, 11, 16, 1, 0, 0)

  it('正常系: 入力欄の日付と時刻を、端末の時間帯に関係なく日本時間として読むこと', () => {
    expect(tokyoInputToEpoch('2026-12-16', '10:00')).toBe(AT)
  })

  it('正常系: 時刻を、日本時間の日付と時刻の文字に戻せること', () => {
    expect(epochToTokyoInput(AT)).toEqual({ date: '2026-12-16', time: '10:00' })
  })

  it('境界値: 日本時間の 0 時ちょうどは、その日の日付と 00:00 になること', () => {
    const midnight = Date.UTC(2026, 11, 15, 15, 0, 0)

    expect(epochToTokyoInput(midnight)).toEqual({ date: '2026-12-16', time: '00:00' })
    expect(tokyoInputToEpoch('2026-12-16', '00:00')).toBe(midnight)
  })
})

describe('transportLabel', () => {
  it('正常系: 一律の場合、「一律」と額を返すこと', () => {
    expect(transportLabel({ transportKind: 'flat', transportYen: 500 })).toBe('一律 ¥500')
  })

  it('正常系: 実費の場合、上限の額を添えて返すこと', () => {
    expect(transportLabel({ transportKind: 'capped', transportYen: 1000 })).toBe(
      '実費（上限 ¥1,000）',
    )
  })

  it('境界値: 交通費を出さない場合、null を返すこと', () => {
    expect(transportLabel({ transportKind: 'none', transportYen: 0 })).toBeNull()
  })
})
