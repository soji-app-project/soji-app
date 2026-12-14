import { describe, expect, it } from 'vitest'
import { buildAssignment, buildMission, buildWorker, MINUTE, NOW } from '@/testing/fixtures'
import {
  AUTO_APPROVE_AFTER_MS,
  autoApprovalDueAt,
  checkIn,
  checkOut,
  CHECKIN_OPENS_BEFORE_MS,
  createAssignment,
  judgeApplication,
  settleAutoApproval,
  summarizeWorkRecord,
} from './assignment'

describe('judgeApplication', () => {
  const base = {
    worker: buildWorker({ rank: 'B' }),
    mission: buildMission({ requiredRank: 'B', capacity: 2 }),
    appliedCount: 0,
    alreadyApplied: false,
    now: NOW,
  }

  it('正常系: ランクが足り、空きがあり、開始前で未応募の場合、応募できること', () => {
    expect(judgeApplication(base)).toEqual({ ok: true, value: undefined })
  })

  it('異常系: 条件が重なった場合、応募済み→締め切り→ランク不足→満員の順で先のものを返すこと', () => {
    const all = {
      ...base,
      worker: buildWorker({ rank: 'C' }),
      appliedCount: 2,
      now: base.mission.startsAt,
    }
    expect(judgeApplication({ ...all, alreadyApplied: true })).toEqual({
      ok: false,
      error: 'ALREADY_APPLIED',
    })
    expect(judgeApplication(all)).toEqual({ ok: false, error: 'CLOSED' })
    expect(judgeApplication({ ...all, now: NOW })).toEqual({ ok: false, error: 'RANK_TOO_LOW' })
  })

  it('異常系: 開始時刻を過ぎている場合、CLOSED を返すこと', () => {
    const result = judgeApplication({ ...base, now: base.mission.startsAt })
    expect(result).toEqual({ ok: false, error: 'CLOSED' })
  })

  it('異常系: すでに応募している場合、ALREADY_APPLIED を返すこと', () => {
    expect(judgeApplication({ ...base, alreadyApplied: true })).toEqual({
      ok: false,
      error: 'ALREADY_APPLIED',
    })
  })

  it('異常系: ランクが足りない場合、RANK_TOO_LOW を返すこと', () => {
    expect(judgeApplication({ ...base, worker: buildWorker({ rank: 'C' }) })).toEqual({
      ok: false,
      error: 'RANK_TOO_LOW',
    })
  })

  it('境界値: 応募数が定員より 1 少ない場合は応募でき、定員と同じ場合は FULL を返すこと', () => {
    expect(judgeApplication({ ...base, appliedCount: 1 }).ok).toBe(true)
    expect(judgeApplication({ ...base, appliedCount: 2 })).toEqual({ ok: false, error: 'FULL' })
  })
})

describe('createAssignment', () => {
  it('正常系: 応募済みの状態で、到着・退勤・確定の時刻が空の記録を作ること', () => {
    expect(createAssignment({ id: 'a', missionId: 'm', workerId: 'w', now: NOW })).toEqual({
      id: 'a',
      missionId: 'm',
      workerId: 'w',
      status: 'applied',
      appliedAt: NOW,
      checkedInAt: null,
      checkedOutAt: null,
      approvedAt: null,
    })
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

  it('異常系: すでに作業中の記録に渡した場合、INVALID_STATUS を返すこと', () => {
    const working = buildAssignment({ status: 'working', checkedInAt: opensAt })
    expect(checkIn(working, mission, 'ABC123', opensAt)).toEqual({
      ok: false,
      error: 'INVALID_STATUS',
    })
  })
})

describe('checkOut', () => {
  it('正常系: 作業中の記録を渡した場合、退勤済みになり退勤時刻が入ること', () => {
    const working = buildAssignment({ status: 'working', checkedInAt: NOW - MINUTE })
    expect(checkOut(working, NOW)).toEqual({
      ok: true,
      value: { ...working, status: 'completed', checkedOutAt: NOW },
    })
  })

  it('異常系: 到着していない記録を渡した場合、INVALID_STATUS を返すこと', () => {
    expect(checkOut(buildAssignment({ status: 'applied' }), NOW)).toEqual({
      ok: false,
      error: 'INVALID_STATUS',
    })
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

describe('settleAutoApproval', () => {
  const completed = buildAssignment({ status: 'completed', checkedOutAt: NOW })
  const dueAt = NOW + AUTO_APPROVE_AFTER_MS

  it('境界値: 退勤から 15 分に 1 ミリ秒足りない場合、退勤済みのまま返すこと', () => {
    expect(settleAutoApproval(completed, dueAt - 1)).toBe(completed)
  })

  it('境界値: 退勤からちょうど 15 分の場合、確定になり確定時刻は退勤の 15 分後になること', () => {
    expect(settleAutoApproval(completed, dueAt)).toEqual({
      ...completed,
      status: 'approved',
      approvedAt: dueAt,
    })
  })

  it('正常系: 15 分を大きく過ぎてから読んだ場合も、確定時刻は退勤の 15 分後になること', () => {
    expect(settleAutoApproval(completed, dueAt + 60 * MINUTE).approvedAt).toBe(dueAt)
  })

  it('正常系: 作業中の記録は時間がたっても変えないこと', () => {
    const working = buildAssignment({ status: 'working', checkedInAt: NOW })
    expect(settleAutoApproval(working, NOW + 600 * MINUTE)).toBe(working)
  })
})

describe('summarizeWorkRecord', () => {
  it('正常系: 件数には退勤済みと確定を数え、承認待ちは別に数え、報酬には確定した分だけを足すこと', () => {
    const record = summarizeWorkRecord([
      { status: 'applied', rewardYen: 1000 },
      { status: 'working', rewardYen: 2000 },
      { status: 'completed', rewardYen: 4000 },
      { status: 'approved', rewardYen: 8000 },
      { status: 'approved', rewardYen: 500 },
    ])
    expect(record).toEqual({ completedCount: 3, pendingCount: 1, confirmedRewardYen: 8500 })
  })

  it('境界値: 記録が無い場合、どちらも 0 を返すこと', () => {
    expect(summarizeWorkRecord([])).toEqual({
      completedCount: 0,
      pendingCount: 0,
      confirmedRewardYen: 0,
    })
  })
})
