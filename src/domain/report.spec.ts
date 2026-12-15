import { describe, expect, it } from 'vitest'
import {
  judgeDoneReport,
  judgePhotoAdd,
  judgeReportPlan,
  MAX_CHECKLIST_ITEMS,
  MAX_ITEM_LENGTH,
  MAX_PHOTO_BYTES,
  MAX_PHOTO_SPOTS,
  MAX_ISSUE_PHOTOS,
  MAX_TOTAL_PHOTO_BYTES,
  detectImageType,
  missingSpots,
  normalizeChecked,
  normalizeItems,
} from './report'

const toByte = (v: string | number): number => (typeof v === 'number' ? v : v.charCodeAt(0))

describe('normalizeItems', () => {
  it('正常系: 前後の空白を除き、空の行と重複を落として順番を保つこと', () => {
    expect(normalizeItems([' 床の掃除機がけ ', '', 'ゴミの回収', '床の掃除機がけ', '   '])).toEqual(
      ['床の掃除機がけ', 'ゴミの回収'],
    )
  })
})

describe('judgeReportPlan', () => {
  const items = (n: number): string[] => Array.from({ length: n }, (_, i) => `項目 ${i}`)

  it('正常系: 項目も場所も無い場合、決まりに合うこと', () => {
    expect(judgeReportPlan({ checklist: [], photoSpots: [] })).toBeNull()
  })

  it('境界値: 項目と場所が上限ちょうどの場合、決まりに合うこと', () => {
    expect(
      judgeReportPlan({
        checklist: items(MAX_CHECKLIST_ITEMS),
        photoSpots: items(MAX_PHOTO_SPOTS),
      }),
    ).toBeNull()
  })

  it('異常系: 項目が上限を 1 つ超える場合、CHECKLIST_OUT_OF_RANGE になること', () => {
    expect(judgeReportPlan({ checklist: items(MAX_CHECKLIST_ITEMS + 1), photoSpots: [] })).toBe(
      'CHECKLIST_OUT_OF_RANGE',
    )
  })

  it('異常系: 撮る場所が上限を 1 つ超える場合、PHOTO_SPOTS_OUT_OF_RANGE になること', () => {
    expect(judgeReportPlan({ checklist: [], photoSpots: items(MAX_PHOTO_SPOTS + 1) })).toBe(
      'PHOTO_SPOTS_OUT_OF_RANGE',
    )
  })

  it('異常系: 項目の文字数が上限を超える場合、CHECKLIST_OUT_OF_RANGE になること', () => {
    expect(judgeReportPlan({ checklist: ['あ'.repeat(MAX_ITEM_LENGTH + 1)], photoSpots: [] })).toBe(
      'CHECKLIST_OUT_OF_RANGE',
    )
  })
})

describe('detectImageType', () => {
  it('正常系: JPEG・PNG・WebP の先頭のバイトから形式を見分けること', () => {
    expect(detectImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(detectImageType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toBe('image/png')
    expect(detectImageType(Uint8Array.from([...'RIFF', 0, 0, 0, 0, ...'WEBP'].map(toByte)))).toBe(
      'image/webp',
    )
  })

  it('異常系: 画像でない中身・空の中身の場合、null を返すこと', () => {
    expect(detectImageType(new TextEncoder().encode('<html>'))).toBeNull()
    expect(detectImageType(new Uint8Array())).toBeNull()
  })
})

describe('judgePhotoAdd', () => {
  const ok = {
    kind: 'before' as const,
    spot: 0,
    spotCount: 2,
    contentType: 'image/jpeg',
    detectedType: 'image/jpeg',
    bytes: 1000,
    issueCount: 0,
    totalBytes: 0,
  }
  const issue = { ...ok, kind: 'issue' as const, spot: null }

  it('正常系: 決められた場所の写真で、形式と大きさが決まりに合う場合、足せること', () => {
    expect(judgePhotoAdd(ok)).toBeNull()
    expect(judgePhotoAdd({ ...ok, kind: 'after', spot: 1, bytes: MAX_PHOTO_BYTES })).toBeNull()
  })

  it('異常系: 決められていない場所の番号・場所の無い作業前の写真・場所つきの報告用の写真は、BAD_REQUEST になること', () => {
    expect(judgePhotoAdd({ ...ok, spot: 2 })).toBe('BAD_REQUEST')
    expect(judgePhotoAdd({ ...ok, spot: -1 })).toBe('BAD_REQUEST')
    expect(judgePhotoAdd({ ...ok, spot: null })).toBe('BAD_REQUEST')
    expect(judgePhotoAdd({ ...issue, spot: 0 })).toBe('BAD_REQUEST')
  })

  it('異常系: 対応しない形式・申告した形式と中身が違う場合、PHOTO_TYPE_UNSUPPORTED になること', () => {
    expect(judgePhotoAdd({ ...ok, contentType: 'text/html', detectedType: null })).toBe(
      'PHOTO_TYPE_UNSUPPORTED',
    )
    expect(judgePhotoAdd({ ...ok, detectedType: 'image/png' })).toBe('PHOTO_TYPE_UNSUPPORTED')
    expect(judgePhotoAdd({ ...ok, detectedType: null })).toBe('PHOTO_TYPE_UNSUPPORTED')
  })

  it('異常系: 大きさが上限を 1 バイト超える・0 バイトの場合、PHOTO_TOO_LARGE になること', () => {
    expect(judgePhotoAdd({ ...ok, bytes: MAX_PHOTO_BYTES + 1 })).toBe('PHOTO_TOO_LARGE')
    expect(judgePhotoAdd({ ...ok, bytes: 0 })).toBe('PHOTO_TOO_LARGE')
  })

  it('境界値: 形式も大きさも決まりに合わない場合、形式の違いを先に返すこと', () => {
    expect(judgePhotoAdd({ ...ok, contentType: 'image/gif', bytes: MAX_PHOTO_BYTES + 1 })).toBe(
      'PHOTO_TYPE_UNSUPPORTED',
    )
  })

  it('境界値: 報告用の写真は上限より 1 枚少なければ足せ、上限に達していれば TOO_MANY_PHOTOS になること', () => {
    expect(judgePhotoAdd({ ...issue, issueCount: MAX_ISSUE_PHOTOS - 1 })).toBeNull()
    expect(judgePhotoAdd({ ...issue, issueCount: MAX_ISSUE_PHOTOS })).toBe('TOO_MANY_PHOTOS')
  })

  it('正常系: 報告用の写真が上限に達していても、場所の作業前・作業後の写真は足せること', () => {
    expect(judgePhotoAdd({ ...ok, issueCount: MAX_ISSUE_PHOTOS })).toBeNull()
  })

  it('境界値: 保存している写真の合計が上限ちょうどまでは足せ、1 バイト超えると PHOTO_STORAGE_FULL になること', () => {
    expect(judgePhotoAdd({ ...ok, totalBytes: MAX_TOTAL_PHOTO_BYTES - 1000 })).toBeNull()
    expect(judgePhotoAdd({ ...ok, totalBytes: MAX_TOTAL_PHOTO_BYTES - 999 })).toBe(
      'PHOTO_STORAGE_FULL',
    )
  })
})

describe('missingSpots', () => {
  it('正常系: その種類の写真がまだ無い場所の番号を返すこと', () => {
    const photos = [
      { kind: 'before' as const, spot: 0 },
      { kind: 'after' as const, spot: 1 },
      { kind: 'issue' as const, spot: null },
    ]
    expect(missingSpots(2, photos, 'before')).toEqual([1])
    expect(missingSpots(2, photos, 'after')).toEqual([0])
  })
})

describe('normalizeChecked', () => {
  it('正常系: 範囲外・重複・整数でない番号を落として小さい順に返すこと', () => {
    expect(normalizeChecked(3, [2, 0, 2, 5, -1, 1.5])).toEqual([0, 2])
  })
})

describe('judgeDoneReport', () => {
  const plan = { checklist: ['床', '窓'], photoSpots: ['入口'] }
  const both = [
    { kind: 'before' as const, spot: 0 },
    { kind: 'after' as const, spot: 0 },
  ]

  it('正常系: 全項目にチェックがあり、全場所に前後の写真がある場合、申告できること', () => {
    expect(judgeDoneReport({ ...plan, checked: [0, 1], photos: both })).toBeNull()
  })

  it('正常系: 項目も場所も決まっていない案件の場合、報告なしで申告できること', () => {
    expect(judgeDoneReport({ checklist: [], photoSpots: [], checked: [], photos: [] })).toBeNull()
  })

  it('異常系: チェックが 1 つ欠けている場合、CHECKLIST_INCOMPLETE になること', () => {
    expect(judgeDoneReport({ ...plan, checked: [0], photos: both })).toBe('CHECKLIST_INCOMPLETE')
  })

  it('異常系: 同じ番号を重ねて送っても、欠けた項目の代わりにならないこと', () => {
    expect(judgeDoneReport({ ...plan, checked: [0, 0], photos: both })).toBe('CHECKLIST_INCOMPLETE')
  })

  it('異常系: 作業後の写真が無い場合、PHOTOS_MISSING になること', () => {
    expect(
      judgeDoneReport({ ...plan, checked: [0, 1], photos: [{ kind: 'before', spot: 0 }] }),
    ).toBe('PHOTOS_MISSING')
  })

  it('異常系: 作業前の写真が無い場合、PHOTOS_MISSING になること', () => {
    expect(
      judgeDoneReport({ ...plan, checked: [0, 1], photos: [{ kind: 'after', spot: 0 }] }),
    ).toBe('PHOTOS_MISSING')
  })
})
