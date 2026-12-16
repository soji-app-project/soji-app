import { describe, expect, it } from 'vitest'
import { buildMission, HOUR, MINUTE, NOW } from '@/testing/fixtures'
import {
  isOpenForApplication,
  judgeMissionChange,
  judgeMissionClose,
  judgeMissionDraft,
  minimumRewardYen,
  MAX_FLOOR_AREA_M2,
  MAX_TRANSPORT_YEN,
  MIN_HOURLY_YEN,
  MISSION_LEAD_MS,
  MISSION_MAX_CAPACITY,
  MISSION_MAX_MS,
  MISSION_MIN_MS,
  type MissionDraft,
} from './mission'

const draft = (overrides: Partial<MissionDraft> = {}): MissionDraft => ({
  siteName: '本館 2F',
  title: '客室清掃',
  description: '客室の清掃',
  rewardYen: 6000,
  requiredRank: 'C',
  startsAt: NOW + 2 * HOUR,
  endsAt: NOW + 5 * HOUR,
  capacity: 2,
  transportKind: 'none',
  transportYen: 0,
  checklist: [],
  photoSpots: [],
  floorAreaM2: null,
  ...overrides,
})

describe('minimumRewardYen', () => {
  it('正常系: 時給の下限に作業時間を掛け、1 円未満を切り上げること', () => {
    expect(minimumRewardYen(0, 3 * HOUR)).toBe(MIN_HOURLY_YEN * 3)
    expect(minimumRewardYen(0, 50 * MINUTE)).toBe(Math.ceil((MIN_HOURLY_YEN * 50) / 60))
  })
})

describe('judgeMissionDraft', () => {
  it('正常系: 決まりに合う内容の場合、null を返すこと', () => {
    expect(judgeMissionDraft(draft(), NOW)).toBeNull()
  })

  it('境界値: 開始が掲載の期限ちょうどなら通り、1 ミリ秒でも早いと START_TOO_SOON になること', () => {
    const at = (startsAt: number) => draft({ startsAt, endsAt: startsAt + 3 * HOUR })

    expect(judgeMissionDraft(at(NOW + MISSION_LEAD_MS), NOW)).toBeNull()
    expect(judgeMissionDraft(at(NOW + MISSION_LEAD_MS - 1), NOW)).toBe('START_TOO_SOON')
  })

  it('境界値: 作業時間が下限・上限ちょうどなら通り、外れると DURATION_OUT_OF_RANGE になること', () => {
    const startsAt = NOW + 2 * HOUR
    const lasting = (ms: number) => draft({ startsAt, endsAt: startsAt + ms, rewardYen: 100_000 })

    expect(judgeMissionDraft(lasting(MISSION_MIN_MS), NOW)).toBeNull()
    expect(judgeMissionDraft(lasting(MISSION_MAX_MS), NOW)).toBeNull()
    expect(judgeMissionDraft(lasting(MISSION_MIN_MS - 1), NOW)).toBe('DURATION_OUT_OF_RANGE')
    expect(judgeMissionDraft(lasting(MISSION_MAX_MS + 1), NOW)).toBe('DURATION_OUT_OF_RANGE')
  })

  it('異常系: 終了が開始より前の場合、DURATION_OUT_OF_RANGE になること', () => {
    expect(judgeMissionDraft(draft({ endsAt: NOW + HOUR }), NOW)).toBe('DURATION_OUT_OF_RANGE')
  })

  it('境界値: 報酬が下限ちょうどなら通り、1 円でも下回ると REWARD_BELOW_MINIMUM になること', () => {
    const minimum = minimumRewardYen(NOW + 2 * HOUR, NOW + 5 * HOUR)

    expect(judgeMissionDraft(draft({ rewardYen: minimum }), NOW)).toBeNull()
    expect(judgeMissionDraft(draft({ rewardYen: minimum - 1 }), NOW)).toBe('REWARD_BELOW_MINIMUM')
  })

  it('境界値: 人数が 1 名と上限ちょうどなら通り、0 名と上限の 1 名上は CAPACITY_OUT_OF_RANGE になること', () => {
    const with_ = (capacity: number) => judgeMissionDraft(draft({ capacity }), NOW)

    expect(with_(1)).toBeNull()
    expect(with_(MISSION_MAX_CAPACITY)).toBeNull()
    expect(with_(0)).toBe('CAPACITY_OUT_OF_RANGE')
    expect(with_(MISSION_MAX_CAPACITY + 1)).toBe('CAPACITY_OUT_OF_RANGE')
  })
})

describe('judgeMissionDraft（交通費）', () => {
  it('正常系: 一律または実費で 1 円以上・上限以内の場合、決まりに合うこと', () => {
    expect(judgeMissionDraft(draft({ transportKind: 'flat', transportYen: 1 }), NOW)).toBeNull()
    expect(
      judgeMissionDraft(draft({ transportKind: 'capped', transportYen: MAX_TRANSPORT_YEN }), NOW),
    ).toBeNull()
  })

  it('異常系: 交通費を出すのに 0 円・上限を超える額の場合、TRANSPORT_OUT_OF_RANGE になること', () => {
    expect(judgeMissionDraft(draft({ transportKind: 'flat', transportYen: 0 }), NOW)).toBe(
      'TRANSPORT_OUT_OF_RANGE',
    )
    expect(
      judgeMissionDraft(
        draft({ transportKind: 'capped', transportYen: MAX_TRANSPORT_YEN + 1 }),
        NOW,
      ),
    ).toBe('TRANSPORT_OUT_OF_RANGE')
  })

  it('異常系: 交通費を出さないのに額が入っている場合、TRANSPORT_OUT_OF_RANGE になること', () => {
    expect(judgeMissionDraft(draft({ transportKind: 'none', transportYen: 500 }), NOW)).toBe(
      'TRANSPORT_OUT_OF_RANGE',
    )
  })

  it('境界値: 報酬の下限の判定に、交通費を含めないこと', () => {
    const min = minimumRewardYen(NOW + 2 * HOUR, NOW + 5 * HOUR)
    expect(
      judgeMissionDraft(
        draft({ rewardYen: min - 1, transportKind: 'flat', transportYen: 1000 }),
        NOW,
      ),
    ).toBe('REWARD_BELOW_MINIMUM')
  })
})

describe('judgeMissionDraft（広さ・報告）', () => {
  it('境界値: 広さが空・1・上限ちょうどの場合、決まりに合うこと', () => {
    expect(judgeMissionDraft(draft({ floorAreaM2: null }), NOW)).toBeNull()
    expect(judgeMissionDraft(draft({ floorAreaM2: 1 }), NOW)).toBeNull()
    expect(judgeMissionDraft(draft({ floorAreaM2: MAX_FLOOR_AREA_M2 }), NOW)).toBeNull()
  })

  it('異常系: 広さが 0・上限を 1 超える・小数の場合、FLOOR_AREA_OUT_OF_RANGE になること', () => {
    for (const floorAreaM2 of [0, MAX_FLOOR_AREA_M2 + 1, 1.5])
      expect(judgeMissionDraft(draft({ floorAreaM2 }), NOW)).toBe('FLOOR_AREA_OUT_OF_RANGE')
  })

  it('異常系: チェックシートが 21 項目の場合、CHECKLIST_OUT_OF_RANGE になること', () => {
    const checklist = Array.from({ length: 21 }, (_, i) => `項目 ${i}`)
    expect(judgeMissionDraft(draft({ checklist }), NOW)).toBe('CHECKLIST_OUT_OF_RANGE')
  })
})

describe('judgeMissionChange', () => {
  const mission = buildMission()

  it('正常系: 開始前で、締め切っておらず、応募が無い場合、変更できること', () => {
    expect(judgeMissionChange(mission, 0, NOW)).toBeNull()
  })

  it('異常系: 応募した人が 1 人でもいる場合、HAS_APPLICANTS になること', () => {
    expect(judgeMissionChange(mission, 1, NOW)).toBe('HAS_APPLICANTS')
  })

  it('異常系: 締め切った案件は CLOSED、開始時刻を過ぎた案件は ENDED になること', () => {
    expect(judgeMissionChange({ ...mission, closedAt: NOW - 1 }, 0, NOW)).toBe('CLOSED')
    expect(judgeMissionChange(mission, 0, mission.startsAt)).toBe('ENDED')
  })

  it('異常系: 自動で補充した見本の案件は、応募が無くても SEEDED_MISSION になること', () => {
    expect(judgeMissionChange({ ...mission, id: 'demo-123-0' }, 0, NOW)).toBe('SEEDED_MISSION')
  })
})

describe('judgeMissionClose', () => {
  const mission = buildMission()

  it('正常系: 開始前でまだ締め切っていない場合、締め切れること', () => {
    expect(judgeMissionClose(mission, NOW)).toBeNull()
  })

  it('異常系: すでに締め切った案件は CLOSED、開始時刻を過ぎた案件は ENDED になること', () => {
    expect(judgeMissionClose({ ...mission, closedAt: NOW - 1 }, NOW)).toBe('CLOSED')
    expect(judgeMissionClose(mission, mission.startsAt)).toBe('ENDED')
  })

  it('異常系: 自動で補充した見本の案件は、開始前でも SEEDED_MISSION になること', () => {
    expect(judgeMissionClose({ ...mission, id: 'demo-123-0' }, NOW)).toBe('SEEDED_MISSION')
  })
})

describe('isOpenForApplication（募集の締め切り）', () => {
  it('異常系: 企業が締め切った案件は、開始前でも応募を受け付けないこと', () => {
    expect(isOpenForApplication(buildMission({ closedAt: NOW - 1 }), NOW)).toBe(false)
  })
})
