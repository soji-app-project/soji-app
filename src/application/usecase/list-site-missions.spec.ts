import { describe, expect, it } from 'vitest'
import { buildAssignment, buildMission, buildWorker, HOUR, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryAssignmentRepository,
  InMemoryMissionRepository,
  InMemoryWorkerRepository,
  InMemoryFavoriteRepository,
  InMemoryFavoriteWorkerRepository,
  InMemoryOfferRepository,
  InMemoryPhotoRepository,
} from '@/testing/in-memory'
import { ListSiteMissions } from './list-site-missions'

function build(
  assignments: ReturnType<typeof buildAssignment>[],
  favorites = new InMemoryFavoriteRepository(),
) {
  return new ListSiteMissions(
    new InMemoryMissionRepository([
      buildMission({ id: 'ended', startsAt: NOW - 6 * HOUR, endsAt: NOW - 2 * HOUR }),
      buildMission({ id: 'open', startsAt: NOW + HOUR, endsAt: NOW + 3 * HOUR }),
    ]),
    new InMemoryAssignmentRepository(assignments),
    new InMemoryWorkerRepository([buildWorker()]),
    favorites,
    new InMemoryPhotoRepository(),
    new InMemoryFavoriteWorkerRepository(),
    new InMemoryOfferRepository(),
    new FixedClock(NOW),
  )
}

describe('ListSiteMissions', () => {
  it('正常系: 終わっていない案件を、応募したワーカーつきで返すこと', async () => {
    const listed = await build([buildAssignment({ missionId: 'open' })]).execute(null)

    expect(listed.map((m) => m.mission.id)).toEqual(['open'])
    expect(listed[0]?.crew.map((c) => c.worker.name)).toEqual(['テスト太郎'])
    expect(listed[0]?.appliedCount).toBe(1)
  })

  it('正常系: 終了から 2 時間たった案件でも、承認待ちの人が残っていれば返すこと', async () => {
    const pending = buildAssignment({
      missionId: 'ended',
      status: 'completed',
      checkedInAt: NOW - 5 * HOUR,
      checkedOutAt: NOW - 60_000,
      outcome: 'done',
      payYen: 6000,
    })

    const listed = await build([pending]).execute(null)

    expect(listed.map((m) => m.mission.id)).toEqual(['ended', 'open'])
    expect(listed[0]?.crew[0]?.assignment.status).toBe('completed')
  })

  it('正常系: 終了した案件で、退勤していない作業中の人が残っていれば返すこと', async () => {
    const working = buildAssignment({
      missionId: 'ended',
      status: 'working',
      checkedInAt: NOW - 5 * HOUR,
    })

    expect((await build([working]).execute(null)).map((m) => m.mission.id)).toEqual([
      'ended',
      'open',
    ])
  })

  it('境界値: 終了した案件に確定済みの人しかいない場合、その案件は返さないこと', async () => {
    const approved = buildAssignment({ missionId: 'ended', status: 'approved', payYen: 6000 })

    expect((await build([approved]).execute(null)).map((m) => m.mission.id)).toEqual(['open'])
  })

  it('正常系: 取り消した人は、案件のワーカーにも応募数にも含めないこと', async () => {
    const cancelled = buildAssignment({
      missionId: 'open',
      status: 'cancelled',
      cancelledAt: NOW,
      cancelKind: 'free',
    })

    const listed = await build([cancelled]).execute(null)

    expect(listed[0]).toMatchObject({ appliedCount: 0, crew: [] })
  })

  it('正常系: お気に入りに入れているワーカーがいる場合、案件ごとの人数を返すこと', async () => {
    const favorites = new InMemoryFavoriteRepository()
    await favorites.add('worker-1', 'open')
    await favorites.add('worker-2', 'open')

    const listed = await build([], favorites).execute(null)

    expect(listed.map((m) => [m.mission.id, m.favoriteCount])).toEqual([['open', 2]])
  })
})
