import { describe, expect, it } from 'vitest'
import { AUTO_APPROVE_AFTER_MS } from '@/domain/assignment'
import { MAX_FAVORITE_WORKERS } from '@/domain/company'
import { buildAssignment, buildMission, buildWorker, HOUR, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryAssignmentRepository,
  InMemoryFavoriteWorkerRepository,
  InMemoryMissionRepository,
  InMemoryOfferRepository,
  InMemoryWorkerRepository,
} from '@/testing/in-memory'
import { GetStatement, SendOffers, SetFavoriteWorker } from './company-workers'

function setup() {
  const missions = new InMemoryMissionRepository([
    buildMission({ id: 'open', companyId: 'company-1', startsAt: NOW + 2 * HOUR }),
    buildMission({ id: 'started', companyId: 'company-1', startsAt: NOW - HOUR }),
    buildMission({ id: 'theirs', companyId: 'company-2', startsAt: NOW + 2 * HOUR }),
    buildMission({
      id: 'closed',
      companyId: 'company-1',
      startsAt: NOW + 2 * HOUR,
      closedAt: NOW - 1,
    }),
  ])
  const assignments = new InMemoryAssignmentRepository([
    buildAssignment({ id: 'a-mine', missionId: 'started', workerId: 'worker-1' }),
    buildAssignment({ id: 'a-theirs', missionId: 'theirs', workerId: 'worker-2' }),
    buildAssignment({
      id: 'a-cancelled',
      missionId: 'open',
      workerId: 'worker-3',
      status: 'cancelled',
    }),
  ])
  const favoriteWorkers = new InMemoryFavoriteWorkerRepository()
  const offers = new InMemoryOfferRepository(favoriteWorkers)
  const clock = new FixedClock(NOW)
  return {
    favoriteWorkers,
    offers,
    setFavorite: new SetFavoriteWorker(missions, assignments, favoriteWorkers, clock),
    send: new SendOffers(missions, favoriteWorkers, offers, clock),
  }
}

describe('SetFavoriteWorker', () => {
  it('正常系: 自社の案件に応募したワーカーを登録し、外せること', async () => {
    const { setFavorite, favoriteWorkers } = setup()
    const input = { companyId: 'company-1', assignmentId: 'a-mine' }

    await setFavorite.execute({ ...input, favorite: true })
    expect(await favoriteWorkers.listWorkerIds('company-1')).toEqual(['worker-1'])

    await setFavorite.execute({ ...input, favorite: false })
    expect(await favoriteWorkers.listWorkerIds('company-1')).toEqual([])
  })

  it('異常系: ほかの企業の案件の応募を指した場合、NOT_FOUND になり登録されないこと', async () => {
    const { setFavorite, favoriteWorkers } = setup()

    const result = await setFavorite.execute({
      companyId: 'company-1',
      assignmentId: 'a-theirs',
      favorite: true,
    })

    expect(result).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(await favoriteWorkers.listWorkerIds('company-1')).toEqual([])
  })
})

describe('SetFavoriteWorker（登録できない場合）', () => {
  it('異常系: 取り消した応募・存在しない応募を指した場合、NOT_FOUND になること', async () => {
    const { setFavorite, favoriteWorkers } = setup()

    for (const assignmentId of ['a-cancelled', 'nope'])
      expect(
        await setFavorite.execute({ companyId: 'company-1', assignmentId, favorite: true }),
      ).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(await favoriteWorkers.listWorkerIds('company-1')).toEqual([])
  })

  it('境界値: お気に入りが上限の人数に達している場合、FAVORITE_WORKERS_FULL になり、登録済みの人は登録し直せること', async () => {
    const { setFavorite, favoriteWorkers } = setup()
    for (let i = 0; i < MAX_FAVORITE_WORKERS; i += 1)
      await favoriteWorkers.addIfRoom('company-1', `filler-${i}`, NOW, MAX_FAVORITE_WORKERS)

    const full = await setFavorite.execute({
      companyId: 'company-1',
      assignmentId: 'a-mine',
      favorite: true,
    })

    expect(full).toEqual({ ok: false, error: 'FAVORITE_WORKERS_FULL' })
    expect(
      await favoriteWorkers.addIfRoom('company-1', 'filler-0', NOW, MAX_FAVORITE_WORKERS),
    ).toBe(true)
  })
})

describe('SendOffers', () => {
  it('正常系: お気に入りのワーカーの全員にオファーを出し、2 回目は新しく出した数が 0 になること', async () => {
    const { send, favoriteWorkers, offers } = setup()
    await favoriteWorkers.addIfRoom('company-1', 'worker-1', NOW, 100)
    await favoriteWorkers.addIfRoom('company-1', 'worker-3', NOW, 100)
    const input = { companyId: 'company-1', missionId: 'open' }

    expect(await send.execute(input)).toEqual({ ok: true, value: { sent: 2 } })
    expect(await send.execute(input)).toEqual({ ok: true, value: { sent: 0 } })
    expect(await offers.listMissionIds('worker-1')).toEqual(['open'])
  })

  it('異常系: お気に入りのワーカーがいない場合、NO_FAVORITE_WORKERS になること', async () => {
    const { send } = setup()

    expect(await send.execute({ companyId: 'company-1', missionId: 'open' })).toEqual({
      ok: false,
      error: 'NO_FAVORITE_WORKERS',
    })
  })

  it('異常系: 開始した案件は CLOSED、ほかの企業の案件は NOT_FOUND になること', async () => {
    const { send, favoriteWorkers } = setup()
    await favoriteWorkers.addIfRoom('company-1', 'worker-1', NOW, 100)

    expect(await send.execute({ companyId: 'company-1', missionId: 'started' })).toEqual({
      ok: false,
      error: 'CLOSED',
    })
    expect(await send.execute({ companyId: 'company-1', missionId: 'theirs' })).toEqual({
      ok: false,
      error: 'NOT_FOUND',
    })
  })

  it('異常系: 締め切った案件の場合、お気に入りがいてもいなくても CLOSED になり、オファーが残らないこと', async () => {
    const { send, favoriteWorkers, offers } = setup()
    const input = { companyId: 'company-1', missionId: 'closed' }

    expect(await send.execute(input)).toEqual({ ok: false, error: 'CLOSED' })
    await favoriteWorkers.addIfRoom('company-1', 'worker-1', NOW, 100)
    expect(await send.execute(input)).toEqual({ ok: false, error: 'CLOSED' })
    expect(offers.items.size).toBe(0)
  })
})

describe('GetStatement', () => {
  // NOW は 2026-12-14 12:00 JST
  const december = { year: 2026, month: 12 }
  const done = { checkedInAt: NOW - 3 * HOUR, outcome: 'done' as const }
  const build = () =>
    new GetStatement(
      new InMemoryMissionRepository([
        buildMission({ id: 'm1', companyId: 'company-1', title: '客室清掃', companyName: '本館' }),
        buildMission({ id: 'm2', companyId: 'company-2' }),
      ]),
      new InMemoryAssignmentRepository([
        buildAssignment({
          ...done,
          id: 'approved',
          missionId: 'm1',
          status: 'approved',
          approvedAt: NOW - HOUR,
          payYen: 6000,
          transportYen: 500,
        }),
        // 退勤から 15 分たった承認待ち（確定として数える）
        buildAssignment({
          ...done,
          id: 'auto',
          missionId: 'm1',
          workerId: 'worker-2',
          status: 'completed',
          checkedOutAt: NOW - AUTO_APPROVE_AFTER_MS,
          outcome: 'partial',
          payYen: 2000,
        }),
        // 自動の確定の 1 ミリ秒手前（まだ承認待ち）
        buildAssignment({
          ...done,
          id: 'pending',
          missionId: 'm1',
          workerId: 'worker-3',
          status: 'completed',
          checkedOutAt: NOW - AUTO_APPROVE_AFTER_MS + 1,
          payYen: 6000,
        }),
        // 先月に確定
        buildAssignment({
          ...done,
          id: 'november',
          missionId: 'm1',
          workerId: 'worker-4',
          status: 'approved',
          approvedAt: Date.UTC(2026, 10, 30, 14, 59),
          payYen: 9000,
        }),
        // 取り消し・無断欠勤・作業中は入らない
        buildAssignment({ id: 'c', missionId: 'm1', workerId: 'w6', status: 'cancelled' }),
        buildAssignment({ id: 'n', missionId: 'm1', workerId: 'w7', status: 'no_show' }),
        buildAssignment({ ...done, id: 'w', missionId: 'm1', workerId: 'w8', status: 'working' }),
        // ほかの企業
        buildAssignment({
          ...done,
          id: 'other',
          missionId: 'm2',
          workerId: 'worker-5',
          status: 'approved',
          approvedAt: NOW - HOUR,
          payYen: 7000,
        }),
      ]),
      new InMemoryWorkerRepository([buildWorker(), buildWorker({ id: 'worker-2', name: '次郎' })]),
      new FixedClock(NOW),
    )

  it('正常系: その月に確定した自社の支払いだけを、合計つきで返すこと', async () => {
    const result = await build().execute('company-1', december)

    expect(result.ok && result.value.lines.map((l) => [l.assignmentId, l.workerName])).toEqual([
      ['approved', 'テスト太郎'],
      ['auto', '次郎'],
    ])
    expect(result.ok && result.value.total).toEqual({
      count: 2,
      payYen: 8000,
      transportYen: 500,
      totalYen: 8500,
    })
  })

  it('正常系: 月を変えた場合、その月に確定したものだけになること', async () => {
    const result = await build().execute('company-1', { year: 2026, month: 11 })

    expect(result.ok && result.value.lines.map((l) => l.assignmentId)).toEqual(['november'])
  })

  it('異常系: 13 月・先の月を指定した場合、BAD_REQUEST になること', async () => {
    for (const yearMonth of [
      { year: 2026, month: 13 },
      { year: 2027, month: 1 },
    ])
      expect(await build().execute('company-1', yearMonth)).toEqual({
        ok: false,
        error: 'BAD_REQUEST',
      })
  })
})
