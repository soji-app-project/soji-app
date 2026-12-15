import { describe, expect, it } from 'vitest'
import { buildAssignment, buildMission, HOUR, MINUTE, NOW } from '@/testing/fixtures'
import {
  csvCell,
  estimateCsv,
  isLowStamina,
  judgeStaminaChange,
  MAX_NOTE_LENGTH,
  STAMINA_MAX,
  STAMINA_MAX_CHANGE,
  staminaAfter,
  summarizeOverview,
  toEstimateRecord,
} from './admin'

describe('judgeStaminaChange', () => {
  it('正常系: 幅の中の増減は受け付けること', () => {
    expect(judgeStaminaChange(-20, '無断欠勤')).toBeNull()
    expect(judgeStaminaChange(STAMINA_MAX_CHANGE, '')).toBeNull()
    expect(judgeStaminaChange(-STAMINA_MAX_CHANGE, '')).toBeNull()
  })

  it('異常系: 0・小数・幅を 1 超える増減は、STAMINA_CHANGE_OUT_OF_RANGE になること', () => {
    for (const delta of [0, 1.5, STAMINA_MAX_CHANGE + 1, -STAMINA_MAX_CHANGE - 1])
      expect(judgeStaminaChange(delta, '')).toBe('STAMINA_CHANGE_OUT_OF_RANGE')
  })

  it('境界値: メモは上限ちょうどまで書け、1 文字超えると NOTE_TOO_LONG になること', () => {
    expect(judgeStaminaChange(-10, 'あ'.repeat(MAX_NOTE_LENGTH))).toBeNull()
    expect(judgeStaminaChange(-10, 'あ'.repeat(MAX_NOTE_LENGTH + 1))).toBe('NOTE_TOO_LONG')
  })
})

describe('staminaAfter', () => {
  it('正常系: 増減を足した値を返すこと', () => {
    expect(staminaAfter(80, -30)).toBe(50)
  })

  it('境界値: 0 を下回らず、上限を超えないこと', () => {
    expect(staminaAfter(10, -30)).toBe(0)
    expect(staminaAfter(90, 30)).toBe(STAMINA_MAX)
  })
})

describe('summarizeOverview', () => {
  it('正常系: 状態ごとの件数と、確定した額の合計を返すこと', () => {
    const overview = summarizeOverview([
      buildAssignment({ status: 'applied' }),
      buildAssignment({ status: 'completed', payYen: 9999, transportYen: 999 }),
      buildAssignment({ status: 'approved', payYen: 6000, transportYen: 500 }),
      buildAssignment({ status: 'approved', payYen: 2000 }),
      buildAssignment({ status: 'no_show' }),
    ])

    expect(overview.assignments).toEqual({
      applied: 1,
      working: 0,
      completed: 1,
      approved: 2,
      cancelled: 0,
      no_show: 1,
    })
    expect(overview).toMatchObject({
      confirmedPayYen: 8000,
      confirmedTransportYen: 500,
      confirmedTotalYen: 8500,
    })
  })
})

describe('toEstimateRecord', () => {
  const mission = buildMission({
    startsAt: NOW,
    endsAt: NOW + 3 * HOUR,
    floorAreaM2: 120,
    checklist: ['床', '窓'],
    photoSpots: ['入口'],
  })

  it('正常系: 予定の分・実績の分・広さ・汚れ具合を 1 行にまとめること', () => {
    const record = toEstimateRecord(
      mission,
      buildAssignment({
        checkedInAt: NOW,
        checkedOutAt: NOW + 150 * MINUTE,
        dirtLevel: 3,
        payYen: 6000,
        outcome: 'done',
      }),
    )

    expect(record).toMatchObject({
      floorAreaM2: 120,
      plannedMinutes: 180,
      workedMinutes: 150,
      dirtLevel: 3,
      checklistCount: 2,
      photoSpotCount: 1,
    })
  })

  it('境界値: 退勤していない応募の場合、実績の分は null になること', () => {
    expect(
      toEstimateRecord(mission, buildAssignment({ checkedInAt: NOW })).workedMinutes,
    ).toBeNull()
  })
})

describe('csvCell と estimateCsv', () => {
  it('正常系: カンマ・引用符・改行を含むマスは、引用符で囲んで引用符を重ねること', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('1 行目\n2 行目')).toBe('"1 行目\n2 行目"')
  })

  it("異常系: 式の始まりになる文字で始まる文字列には、先頭に ' を付けること", () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvCell('+81')).toBe("'+81")
    expect(csvCell('@cmd')).toBe("'@cmd")
  })

  it('境界値: 数は負でもそのまま、null は空のマスにすること', () => {
    expect(csvCell(-5)).toBe('-5')
    expect(csvCell(null)).toBe('')
  })

  it('正常系: 見出しの行と、記録 1 件につき 1 行を返すこと', () => {
    const csv = estimateCsv([
      toEstimateRecord(buildMission({ title: '客室,清掃' }), buildAssignment()),
    ])
    const [header, row, rest] = csv.split('\r\n')

    expect(header).toContain('広さ(m2)')
    expect(row).toContain('"客室,清掃"')
    expect(rest).toBe('')
  })
})

describe('isLowStamina', () => {
  it('境界値: 50 より少ないときだけ、残りが少ないと見なすこと', () => {
    expect([isLowStamina(49), isLowStamina(50)]).toEqual([true, false])
  })
})
