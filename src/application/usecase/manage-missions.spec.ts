import { describe, expect, it } from 'vitest'
import { DEMO_COMPANY_ID, DEMO_MAX_OPEN_MISSIONS } from '@/domain/company'
import type { MissionDraft } from '@/domain/mission'
import type { Venue } from '@/domain/venue'
import { buildAssignment, buildMission, HOUR, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryAssignmentRepository,
  InMemoryMissionRepository,
  InMemoryVenueRepository,
  SequentialIds,
} from '@/testing/in-memory'
import { CloseMission, CreateMission, UpdateMission } from './manage-missions'

const venue: Venue = {
  id: 'venue-1',
  companyId: 'company-1',
  name: 'テストホテル',
  address: '東京都新宿区新宿 3-1-1 テストビル 2 階',
  area: '新宿',
  nearestStation: '新宿',
  walkMinutes: 5,
  lat: 35.69,
  lng: 139.7,
  createdAt: NOW - HOUR,
}

const draft: MissionDraft = {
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
}

describe('CreateMission（見本の企業）', () => {
  const demoVenue: Venue = { ...venue, id: 'demo-venue', companyId: DEMO_COMPANY_ID }
  const setup = (existing: number, seeded = 0) => {
    const missions = new InMemoryMissionRepository([
      ...Array.from({ length: existing }, (_, i) =>
        buildMission({ id: `own-${i}`, companyId: DEMO_COMPANY_ID }),
      ),
      // 自動で補充した見本の案件
      ...Array.from({ length: seeded }, (_, i) =>
        buildMission({ id: `demo-${i}`, companyId: DEMO_COMPANY_ID }),
      ),
    ])
    return new CreateMission(
      missions,
      new InMemoryVenueRepository([demoVenue]),
      new FixedClock(NOW),
      new SequentialIds('m'),
    )
  }
  const input = { companyId: DEMO_COMPANY_ID, venueId: 'demo-venue', draft }

  it('境界値: 掲載中の案件が上限より 1 件少ない場合、掲載できること', async () => {
    expect((await setup(DEMO_MAX_OPEN_MISSIONS - 1).execute(input)).ok).toBe(true)
  })

  it('正常系: 自動で補充した見本の案件は、上限に数えないこと', async () => {
    const usecase = setup(DEMO_MAX_OPEN_MISSIONS - 1, DEMO_MAX_OPEN_MISSIONS)

    expect((await usecase.execute(input)).ok).toBe(true)
  })

  it('異常系: 掲載中の案件が上限に達している場合、DEMO_LIMIT になること', async () => {
    expect(await setup(DEMO_MAX_OPEN_MISSIONS).execute(input)).toEqual({
      ok: false,
      error: 'DEMO_LIMIT',
    })
  })
})

describe('CreateMission', () => {
  const setup = () => {
    const missions = new InMemoryMissionRepository()
    const create = new CreateMission(
      missions,
      new InMemoryVenueRepository([venue]),
      new FixedClock(NOW),
      new SequentialIds('m'),
    )
    return { missions, create }
  }

  it('正常系: 自社の店舗を選んだ場合、店舗の場所を写した案件が、その企業のものとして掲載されること', async () => {
    const { create, missions } = setup()

    const result = await create.execute({ companyId: 'company-1', venueId: 'venue-1', draft })

    expect(result.ok && result.value).toMatchObject({
      companyId: 'company-1',
      companyName: 'テストホテル',
      address: venue.address,
      lat: venue.lat,
      title: '客室清掃',
      closedAt: null,
    })
    expect(missions.items.size).toBe(1)
  })

  it('異常系: ほかの企業の店舗を選んだ場合、NOT_FOUND になり掲載されないこと', async () => {
    const { create, missions } = setup()

    const result = await create.execute({ companyId: 'company-2', venueId: 'venue-1', draft })

    expect(result).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(missions.items.size).toBe(0)
  })

  it('異常系: 報酬が下限を下回る場合、REWARD_BELOW_MINIMUM になり掲載されないこと', async () => {
    const { create, missions } = setup()

    const result = await create.execute({
      companyId: 'company-1',
      venueId: 'venue-1',
      draft: { ...draft, rewardYen: 1000 },
    })

    expect(result).toEqual({ ok: false, error: 'REWARD_BELOW_MINIMUM' })
    expect(missions.items.size).toBe(0)
  })
})

describe('UpdateMission', () => {
  const setup = (assignments = new InMemoryAssignmentRepository()) => {
    const missions = new InMemoryMissionRepository([
      buildMission({ id: 'mission-1', companyId: 'company-1' }),
    ])
    return { missions, update: new UpdateMission(missions, assignments, new FixedClock(NOW)) }
  }

  it('正常系: 応募が無い自社の案件の場合、内容が置き換わり、場所と到着確認コードは変わらないこと', async () => {
    const { update, missions } = setup()

    const result = await update.execute({
      companyId: 'company-1',
      missionId: 'mission-1',
      draft: { ...draft, title: '客室清掃（変更後）' },
    })

    expect(result.ok).toBe(true)
    expect(missions.items.get('mission-1')).toMatchObject({
      title: '客室清掃（変更後）',
      revision: 1,
      checkinCode: 'ABC123',
      companyName: 'テストホテル',
    })
  })

  it('異常系: 応募した人がいる場合、HAS_APPLICANTS になり内容が変わらないこと', async () => {
    const { update, missions } = setup(new InMemoryAssignmentRepository([buildAssignment()]))

    const result = await update.execute({ companyId: 'company-1', missionId: 'mission-1', draft })

    expect(result).toEqual({ ok: false, error: 'HAS_APPLICANTS' })
    expect(missions.items.get('mission-1')?.rewardYen).toBe(6000)
  })

  it('異常系: 確認のあとに応募が入っていた場合、HAS_APPLICANTS になり内容が変わらないこと', async () => {
    const { update, missions } = setup()
    missions.hasApplicants.add('mission-1')

    const result = await update.execute({
      companyId: 'company-1',
      missionId: 'mission-1',
      draft: { ...draft, rewardYen: 9000 },
    })

    expect(result).toEqual({ ok: false, error: 'HAS_APPLICANTS' })
    expect(missions.items.get('mission-1')?.rewardYen).toBe(6000)
  })

  it('異常系: ほかの企業の案件の場合、NOT_FOUND になること', async () => {
    const { update } = setup()

    const result = await update.execute({ companyId: 'company-2', missionId: 'mission-1', draft })

    expect(result).toEqual({ ok: false, error: 'NOT_FOUND' })
  })
})

describe('CloseMission', () => {
  const setup = () => {
    const missions = new InMemoryMissionRepository([
      buildMission({ id: 'mission-1', companyId: 'company-1' }),
    ])
    return { missions, close: new CloseMission(missions, new FixedClock(NOW)) }
  }

  it('正常系: 自社の開始前の案件の場合、締め切った時刻が記録されること', async () => {
    const { close, missions } = setup()

    const result = await close.execute({ companyId: 'company-1', missionId: 'mission-1' })

    expect(result.ok).toBe(true)
    expect(missions.items.get('mission-1')?.closedAt).toBe(NOW)
  })

  it('異常系: 2 回締め切ろうとした場合、2 回目は CLOSED になること', async () => {
    const { close } = setup()
    await close.execute({ companyId: 'company-1', missionId: 'mission-1' })

    const result = await close.execute({ companyId: 'company-1', missionId: 'mission-1' })

    expect(result).toEqual({ ok: false, error: 'CLOSED' })
  })

  it('異常系: ほかの企業の案件の場合、NOT_FOUND になり締め切られないこと', async () => {
    const { close, missions } = setup()

    const result = await close.execute({ companyId: 'company-2', missionId: 'mission-1' })

    expect(result).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(missions.items.get('mission-1')?.closedAt).toBeNull()
  })
})
