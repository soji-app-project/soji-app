import { describe, expect, it } from 'vitest'
import { buildAssignment, buildMission, buildWorker, HOUR, MINUTE, NOW } from '@/testing/fixtures'
import {
  approve,
  approveAsPartial,
  AUTO_APPROVE_AFTER_MS,
  autoApprovalDueAt,
  cancel,
  cancelKindAt,
  checkIn,
  checkOut,
  CHECKIN_OPENS_BEFORE_MS,
  createAssignment,
  FREE_CANCEL_BEFORE_MS,
  holdsSeat,
  judgeApplication,
  partialPayYen,
  settle,
  summarizeWorkRecord,
  totalPayYen,
} from './assignment'

describe('judgeApplication', () => {
  const base = {
    worker: buildWorker({ rank: 'B' }),
    mission: buildMission({ requiredRank: 'B', capacity: 2 }),
    appliedCount: 0,
    previousStatus: null,
    hasTimeOverlap: false,
    now: NOW,
  }

  it('正常系: ランクが足り、空きがあり、開始前で、未応募で、時間の重なりが無い場合、応募できること', () => {
    expect(judgeApplication(base)).toEqual({ ok: true, value: undefined })
  })

  it('異常系: 開始時刻を過ぎている場合、CLOSED を返すこと', () => {
    const result = judgeApplication({ ...base, now: base.mission.startsAt })
    expect(result).toEqual({ ok: false, error: 'CLOSED' })
  })

  it('異常系: すでに応募している場合、ALREADY_APPLIED を返すこと', () => {
    expect(judgeApplication({ ...base, previousStatus: 'applied' })).toEqual({
      ok: false,
      error: 'ALREADY_APPLIED',
    })
  })

  it('異常系: 一度取り消した案件の場合、WITHDRAWN を返すこと', () => {
    expect(judgeApplication({ ...base, previousStatus: 'cancelled' })).toEqual({
      ok: false,
      error: 'WITHDRAWN',
    })
  })

  it('異常系: ランクが足りない場合、RANK_TOO_LOW を返すこと', () => {
    expect(judgeApplication({ ...base, worker: buildWorker({ rank: 'C' }) })).toEqual({
      ok: false,
      error: 'RANK_TOO_LOW',
    })
  })

  it('異常系: 働く予定の別の案件と時間が重なる場合、TIME_OVERLAP を返すこと', () => {
    expect(judgeApplication({ ...base, hasTimeOverlap: true })).toEqual({
      ok: false,
      error: 'TIME_OVERLAP',
    })
  })

  it('境界値: 応募数が定員より 1 少ない場合は応募でき、定員と同じ場合は FULL を返すこと', () => {
    expect(judgeApplication({ ...base, appliedCount: 1 }).ok).toBe(true)
    expect(judgeApplication({ ...base, appliedCount: 2 })).toEqual({ ok: false, error: 'FULL' })
  })

  it('異常系: 条件が重なった場合、応募済み→締め切り→ランク不足→時間の重なり→満員の順で先のものを返すこと', () => {
    const all = {
      ...base,
      worker: buildWorker({ rank: 'C' }),
      appliedCount: 2,
      hasTimeOverlap: true,
      now: base.mission.startsAt,
    }
    expect(judgeApplication({ ...all, previousStatus: 'working' })).toEqual({
      ok: false,
      error: 'ALREADY_APPLIED',
    })
    expect(judgeApplication(all)).toEqual({ ok: false, error: 'CLOSED' })
    expect(judgeApplication({ ...all, now: NOW })).toEqual({ ok: false, error: 'RANK_TOO_LOW' })
    expect(judgeApplication({ ...all, now: NOW, worker: base.worker })).toEqual({
      ok: false,
      error: 'TIME_OVERLAP',
    })
  })
})

describe('createAssignment', () => {
  it('正常系: 応募済みの状態で、時刻・額・取り消しが空の記録を作ること', () => {
    expect(createAssignment({ id: 'a', missionId: 'm', workerId: 'w', now: NOW })).toEqual({
      id: 'a',
      missionId: 'm',
      workerId: 'w',
      status: 'applied',
      appliedAt: NOW,
      checkedInAt: null,
      checkedOutAt: null,
      approvedAt: null,
      outcome: null,
      payYen: null,
      transportYen: null,
      checked: null,
      dirtLevel: null,
      rating: null,
      adminNote: null,
      cancelledAt: null,
      cancelKind: null,
    })
  })
})

describe('cancel', () => {
  const mission = buildMission({ startsAt: NOW + 48 * HOUR, endsAt: NOW + 51 * HOUR })
  const freeUntil = mission.startsAt - FREE_CANCEL_BEFORE_MS

  it('境界値: 開始のちょうど 24 時間前までは free、1 ミリ秒過ぎると late になること', () => {
    expect(cancelKindAt(mission, freeUntil)).toBe('free')
    expect(cancelKindAt(mission, freeUntil + 1)).toBe('late')
  })

  it('境界値: 開始の 1 ミリ秒前は late で取り消せ、開始時刻ちょうどは取り消せないこと', () => {
    expect(cancelKindAt(mission, mission.startsAt - 1)).toBe('late')
    expect(cancelKindAt(mission, mission.startsAt)).toBeNull()
  })

  it('正常系: 期限内に取り消した場合、取り消し済みになり時刻と扱い（free）が入ること', () => {
    expect(cancel(buildAssignment(), mission, NOW)).toEqual({
      ok: true,
      value: buildAssignment({ status: 'cancelled', cancelledAt: NOW, cancelKind: 'free' }),
    })
  })

  it('正常系: 直前に取り消した場合、扱いが late になること', () => {
    const result = cancel(buildAssignment(), mission, mission.startsAt - HOUR)
    expect(result.ok && result.value.cancelKind).toBe('late')
  })

  it('異常系: 開始後に取り消そうとした場合、TOO_LATE を返すこと', () => {
    expect(cancel(buildAssignment(), mission, mission.startsAt)).toEqual({
      ok: false,
      error: 'TOO_LATE',
    })
  })

  it('異常系: 作業中の記録を取り消そうとした場合、INVALID_STATUS を返すこと', () => {
    const working = buildAssignment({ status: 'working', checkedInAt: NOW })
    expect(cancel(working, mission, NOW)).toEqual({ ok: false, error: 'INVALID_STATUS' })
  })
})

describe('holdsSeat', () => {
  it('正常系: 取り消した応募だけが枠を使わないこと', () => {
    expect(holdsSeat('cancelled')).toBe(false)
    expect(
      (['applied', 'working', 'completed', 'approved', 'no_show'] as const).every(holdsSeat),
    ).toBe(true)
  })
})

describe('checkIn', () => {
  const mission = buildMission({ startsAt: NOW + 60 * MINUTE, endsAt: NOW + 240 * MINUTE })
  const opensAt = mission.startsAt - CHECKIN_OPENS_BEFORE_MS

  it('正常系: 受付時間内に正しいコードを渡した場合、作業中になり到着時刻が入ること', () => {
    const result = checkIn(buildAssignment(), mission, 'ABC123', opensAt)
    expect(result).toEqual({
      ok: true,
      value: buildAssignment({ status: 'working', checkedInAt: opensAt }),
    })
  })

  it('異常系: コードが違う場合、WRONG_CODE を返すこと', () => {
    expect(checkIn(buildAssignment(), mission, 'ZZZ999', opensAt)).toEqual({
      ok: false,
      error: 'WRONG_CODE',
    })
  })

  it('境界値: 受付開始の 1 ミリ秒前の場合、TOO_EARLY を返すこと', () => {
    expect(checkIn(buildAssignment(), mission, 'ABC123', opensAt - 1)).toEqual({
      ok: false,
      error: 'TOO_EARLY',
    })
  })

  it('境界値: 終了の 1 ミリ秒前は到着でき、終了時刻ちょうどは ENDED を返すこと', () => {
    expect(checkIn(buildAssignment(), mission, 'ABC123', mission.endsAt - 1).ok).toBe(true)
    expect(checkIn(buildAssignment(), mission, 'ABC123', mission.endsAt)).toEqual({
      ok: false,
      error: 'ENDED',
    })
  })

  it('異常系: 受付時間の外では、コードが違っていても時間のエラーを返すこと（コードの正否を明かさない）', () => {
    expect(checkIn(buildAssignment(), mission, 'ZZZ999', opensAt - 1)).toEqual({
      ok: false,
      error: 'TOO_EARLY',
    })
    expect(checkIn(buildAssignment(), mission, 'ZZZ999', mission.endsAt)).toEqual({
      ok: false,
      error: 'ENDED',
    })
  })

  it('正常系: コードの前後の空白と大文字・小文字の違いは無視して照合すること', () => {
    expect(checkIn(buildAssignment(), mission, ' abc123 ', opensAt).ok).toBe(true)
  })

  it('異常系: すでに作業中の記録に時間外で渡した場合、時間より先に INVALID_STATUS を返すこと', () => {
    const working = buildAssignment({ status: 'working', checkedInAt: opensAt })
    expect(checkIn(working, mission, 'ABC123', mission.endsAt)).toEqual({
      ok: false,
      error: 'INVALID_STATUS',
    })
  })

  it('異常系: 取り消した記録に渡した場合、INVALID_STATUS を返すこと', () => {
    const cancelled = buildAssignment({ status: 'cancelled', cancelledAt: NOW, cancelKind: 'late' })
    expect(checkIn(cancelled, mission, 'ABC123', opensAt)).toEqual({
      ok: false,
      error: 'INVALID_STATUS',
    })
  })
})

describe('partialPayYen', () => {
  // 3 時間で 6,000 円（時給 2,000 円）の案件
  const mission = buildMission({ rewardYen: 6000, startsAt: NOW, endsAt: NOW + 3 * HOUR })

  it('正常系: 予定の半分の時間だけ働いた場合、報酬の半分になること', () => {
    expect(partialPayYen(mission, NOW, NOW + 90 * MINUTE)).toBe(3000)
  })

  it('境界値: 到着してすぐ退勤した場合、0 円になること', () => {
    expect(partialPayYen(mission, NOW, NOW)).toBe(0)
  })

  it('境界値: 開始より前に到着した場合、開始前の時間は働いた時間に数えないこと', () => {
    // 開始の 30 分前に到着し、開始の 2 時間後に退勤 → 2 時間ぶん
    expect(partialPayYen(mission, NOW - 30 * MINUTE, NOW + 2 * HOUR)).toBe(4000)
  })

  it('境界値: 終了より後に退勤した場合、終了後の時間は働いた時間に数えないこと', () => {
    // 終了の 1 分前に到着し、終了の 3 時間後に退勤 → 1 分ぶん
    expect(partialPayYen(mission, NOW + 3 * HOUR - MINUTE, NOW + 6 * HOUR)).toBe(33)
  })

  it('異常系: 予定の長さが 0 の案件でも、0 円を返すこと', () => {
    expect(partialPayYen({ ...mission, endsAt: mission.startsAt }, NOW, NOW)).toBe(0)
  })

  it('境界値: 予定の長さを超えて働いた場合も、報酬の全額を超えないこと', () => {
    expect(partialPayYen(mission, NOW - 30 * MINUTE, NOW + 4 * HOUR)).toBe(6000)
  })

  it('境界値: 1 円未満の端数は切り捨てること', () => {
    // 6000 円 × 1 分 ÷ 180 分 = 33.33… 円
    expect(partialPayYen(mission, NOW, NOW + MINUTE)).toBe(33)
  })
})

describe('checkOut', () => {
  const mission = buildMission({ rewardYen: 6000, startsAt: NOW, endsAt: NOW + 3 * HOUR })
  const working = buildAssignment({ status: 'working', checkedInAt: NOW })

  it('正常系: やり切って退勤した場合、予定より早くても報酬の全額になること', () => {
    expect(checkOut(working, mission, 'done', NOW + 60 * MINUTE)).toEqual({
      ok: true,
      value: {
        ...working,
        status: 'completed',
        checkedOutAt: NOW + 60 * MINUTE,
        outcome: 'done',
        payYen: 6000,
        transportYen: 0,
        checked: [],
      },
    })
  })

  it('正常系: 途中で終えて退勤した場合、働いた時間のぶんの額になること', () => {
    const result = checkOut(working, mission, 'partial', NOW + 60 * MINUTE)
    expect(result.ok && result.value).toMatchObject({ outcome: 'partial', payYen: 2000 })
  })

  it('正常系: 交通費が一律の案件で退勤した場合、途中で終えても交通費は決まった額になること', () => {
    const flat = { ...mission, transportKind: 'flat' as const, transportYen: 500 }
    const result = checkOut(working, flat, 'partial', NOW + 60 * MINUTE)
    expect(result.ok && result.value).toMatchObject({ payYen: 2000, transportYen: 500 })
  })

  it('正常系: 交通費が実費の案件で退勤した場合、申告した額を上限まで付けること', () => {
    const capped = { ...mission, transportKind: 'capped' as const, transportYen: 1000 }
    const within = checkOut(working, capped, 'done', NOW + HOUR, { transportClaimYen: 640 })
    const over = checkOut(working, capped, 'done', NOW + HOUR, { transportClaimYen: 1800 })
    expect(within.ok && within.value.transportYen).toBe(640)
    expect(over.ok && over.value.transportYen).toBe(1000)
  })

  it('異常系: 到着していない記録を渡した場合、INVALID_STATUS を返すこと', () => {
    expect(checkOut(buildAssignment({ status: 'applied' }), mission, 'done', NOW)).toEqual({
      ok: false,
      error: 'INVALID_STATUS',
    })
  })
})

describe('企業の確認', () => {
  const mission = buildMission({ rewardYen: 6000, startsAt: NOW, endsAt: NOW + 3 * HOUR })
  const completed = buildAssignment({
    status: 'completed',
    checkedInAt: NOW,
    checkedOutAt: NOW + 45 * MINUTE,
    outcome: 'done',
    payYen: 6000,
  })

  it('正常系: 認めた場合、額はそのままで確定し、確定時刻が入ること', () => {
    expect(approve(completed, NOW + 50 * MINUTE)).toEqual({
      ok: true,
      value: { ...completed, status: 'approved', approvedAt: NOW + 50 * MINUTE },
    })
  })

  it('正常系: 終わっていないと判断した場合、働いた時間のぶんの額に変えて確定すること', () => {
    expect(approveAsPartial(completed, mission, NOW + 50 * MINUTE)).toEqual({
      ok: true,
      value: {
        ...completed,
        status: 'approved',
        approvedAt: NOW + 50 * MINUTE,
        outcome: 'partial',
        payYen: 1500,
      },
    })
  })

  it('異常系: 終了の直前に到着して終了後に「やり切った」と退勤した記録も、未達の判断で時間ぶんの額になること', () => {
    const lateArrival = buildAssignment({
      status: 'completed',
      checkedInAt: mission.endsAt - MINUTE,
      checkedOutAt: mission.endsAt + 5 * HOUR,
      outcome: 'done',
      payYen: 6000,
    })
    const result = approveAsPartial(lateArrival, mission, mission.endsAt + 5 * HOUR)
    expect(result.ok && result.value.payYen).toBe(33)
  })

  it('異常系: 確定済みの記録は、認めることも額を変えることもできないこと', () => {
    const approved = { ...completed, status: 'approved' as const, approvedAt: NOW + HOUR }
    expect(approve(approved, NOW + 2 * HOUR)).toEqual({ ok: false, error: 'INVALID_STATUS' })
    expect(approveAsPartial(approved, mission, NOW + 2 * HOUR)).toEqual({
      ok: false,
      error: 'INVALID_STATUS',
    })
  })

  it('異常系: 作業中の記録は確定できないこと', () => {
    const working = buildAssignment({ status: 'working', checkedInAt: NOW })
    expect(approve(working, NOW)).toEqual({ ok: false, error: 'INVALID_STATUS' })
  })
})

describe('autoApprovalDueAt', () => {
  it('正常系: 退勤済みの場合、退勤の 15 分後を返すこと', () => {
    const completed = buildAssignment({ status: 'completed', checkedOutAt: NOW })
    expect(autoApprovalDueAt(completed)).toBe(NOW + 15 * MINUTE)
  })

  it('異常系: 退勤前の場合、null を返すこと', () => {
    expect(autoApprovalDueAt(buildAssignment({ status: 'working' }))).toBeNull()
  })
})

describe('settle', () => {
  const mission = buildMission({ startsAt: NOW - 3 * HOUR, endsAt: NOW + HOUR })
  const completed = buildAssignment({ status: 'completed', checkedOutAt: NOW, payYen: 6000 })
  const dueAt = NOW + AUTO_APPROVE_AFTER_MS

  it('境界値: 退勤から 15 分に 1 ミリ秒足りない場合、退勤済みのまま返すこと', () => {
    expect(settle(completed, mission, dueAt - 1)).toBe(completed)
  })

  it('境界値: 退勤からちょうど 15 分の場合、額はそのままで確定し、確定時刻は退勤の 15 分後になること', () => {
    expect(settle(completed, mission, dueAt)).toEqual({
      ...completed,
      status: 'approved',
      approvedAt: dueAt,
    })
  })

  it('正常系: 15 分を大きく過ぎてから読んだ場合も、確定時刻は退勤の 15 分後になること', () => {
    expect(settle(completed, mission, dueAt + 60 * MINUTE).approvedAt).toBe(dueAt)
  })

  it('境界値: 到着しないまま、終了の 1 ミリ秒前は応募済みのまま、終了時刻ちょうどで無断欠勤になること', () => {
    const applied = buildAssignment()
    expect(settle(applied, mission, mission.endsAt - 1)).toBe(applied)
    expect(settle(applied, mission, mission.endsAt)).toEqual({ ...applied, status: 'no_show' })
  })

  it('正常系: 作業中の記録は、案件の終了を過ぎても変えないこと', () => {
    const working = buildAssignment({ status: 'working', checkedInAt: NOW })
    expect(settle(working, mission, mission.endsAt + 10 * HOUR)).toBe(working)
  })

  it('正常系: 取り消した記録は、案件の終了を過ぎても無断欠勤にしないこと', () => {
    const cancelled = buildAssignment({ status: 'cancelled', cancelledAt: NOW, cancelKind: 'late' })
    expect(settle(cancelled, mission, mission.endsAt)).toBe(cancelled)
  })
})

describe('summarizeWorkRecord', () => {
  it('正常系: 完了・承認待ち・確定した額・直前の取り消し・無断欠勤をそれぞれ数えること', () => {
    const record = summarizeWorkRecord([
      buildAssignment({ status: 'applied' }),
      buildAssignment({ status: 'working' }),
      buildAssignment({ status: 'completed', payYen: 4000 }),
      buildAssignment({ status: 'approved', payYen: 8000, transportYen: 500 }),
      buildAssignment({ status: 'approved', payYen: 500, transportYen: 300 }),
      buildAssignment({ status: 'cancelled', cancelKind: 'free' }),
      buildAssignment({ status: 'cancelled', cancelKind: 'late' }),
      buildAssignment({ status: 'no_show' }),
    ])
    expect(record).toEqual({
      completedCount: 3,
      pendingCount: 1,
      confirmedRewardYen: 8500,
      confirmedTransportYen: 800,
      lateCancelCount: 1,
      noShowCount: 1,
    })
  })

  it('境界値: 記録が無い場合、すべて 0 を返すこと', () => {
    expect(summarizeWorkRecord([])).toEqual({
      completedCount: 0,
      pendingCount: 0,
      confirmedRewardYen: 0,
      confirmedTransportYen: 0,
      lateCancelCount: 0,
      noShowCount: 0,
    })
  })
})

describe('交通費は確定のしかたで変わらない', () => {
  const mission = buildMission({ rewardYen: 6000, startsAt: NOW, endsAt: NOW + 3 * HOUR })
  const completed = buildAssignment({
    status: 'completed',
    checkedInAt: NOW,
    checkedOutAt: NOW + HOUR,
    outcome: 'done',
    payYen: 6000,
    transportYen: 500,
  })

  it('正常系: 企業が「作業が終わっていない」とした場合、報酬だけが変わり交通費は残ること', () => {
    const result = approveAsPartial(completed, mission, NOW + HOUR + MINUTE)
    expect(result.ok && result.value).toMatchObject({ payYen: 2000, transportYen: 500 })
  })

  it('正常系: 15 分たって自動で確定した場合、交通費はそのまま残ること', () => {
    const settled = settle(completed, mission, NOW + HOUR + AUTO_APPROVE_AFTER_MS)
    expect(settled).toMatchObject({ status: 'approved', payYen: 6000, transportYen: 500 })
  })
})

describe('totalPayYen', () => {
  it('正常系: 報酬と交通費を足した額を返すこと', () => {
    expect(totalPayYen({ payYen: 6000, transportYen: 500 })).toBe(6500)
  })

  it('境界値: まだ決まっていない額は 0 として数えること', () => {
    expect(totalPayYen({ payYen: null, transportYen: null })).toBe(0)
  })
})

describe('退勤の報告と評価', () => {
  const mission = buildMission({
    startsAt: NOW,
    endsAt: NOW + 3 * HOUR,
    checklist: ['床', '窓'],
  })
  const working = buildAssignment({ status: 'working', checkedInAt: NOW })
  const completed = buildAssignment({
    status: 'completed',
    checkedInAt: NOW,
    checkedOutAt: NOW + HOUR,
    outcome: 'done',
    payYen: 6000,
  })

  it('正常系: チェックの番号は、範囲外と重複を落として小さい順に記録すること', () => {
    const result = checkOut(working, mission, 'partial', NOW + HOUR, { checked: [1, 1, 7, 0] })
    expect(result.ok && result.value.checked).toEqual([0, 1])
  })

  it('境界値: 汚れ具合は 1〜3 だけを記録し、0 や 4 は記録しないこと', () => {
    const level = (dirtLevel: number) => {
      const result = checkOut(working, mission, 'partial', NOW + HOUR, { dirtLevel })
      return result.ok && result.value.dirtLevel
    }
    expect([level(0), level(1), level(3), level(4)]).toEqual([null, 1, 3, null])
  })

  it('正常系: 評価を付けて承認した場合は評価が残り、1〜5 でない評価は付かないこと', () => {
    const good = approve(completed, NOW + HOUR, { speed: 4, care: 5, skill: 3 })
    const bad = approve(completed, NOW + HOUR, { speed: 6, care: 5, skill: 3 })
    expect(good.ok && good.value.rating).toEqual({ speed: 4, care: 5, skill: 3 })
    expect(bad.ok && bad.value.rating).toBeNull()
  })

  it('異常系: 自動で確定したあとに評価つきで承認しようとした場合、INVALID_STATUS になること', () => {
    const settled = settle(completed, mission, NOW + HOUR + AUTO_APPROVE_AFTER_MS)
    expect(settled.rating).toBeNull()
    expect(approve(settled, NOW + 2 * HOUR, { speed: 5, care: 5, skill: 5 })).toEqual({
      ok: false,
      error: 'INVALID_STATUS',
    })
  })

  it('正常系: 自動で確定しても、チェックと汚れ具合の記録は残ること', () => {
    const reported = { ...completed, checked: [0, 1], dirtLevel: 2 }
    expect(settle(reported, mission, NOW + HOUR + AUTO_APPROVE_AFTER_MS)).toMatchObject({
      status: 'approved',
      checked: [0, 1],
      dirtLevel: 2,
    })
  })
})
