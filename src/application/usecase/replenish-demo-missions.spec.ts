import { describe, expect, it } from 'vitest'
import { DEMO_COMPANY_ID } from '@/domain/company'
import type { Mission } from '@/domain/mission'
import { buildMission, HOUR, MINUTE, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryCompanyRepository,
  InMemoryMissionRepository,
  InMemoryVenueRepository,
  SequentialIds,
} from '@/testing/in-memory'
import { ReplenishDemoMissions } from './replenish-demo-missions'

const SOON_TITLE = '客室清掃 12 室（ベッドメイク込み）'

function setup(missions: InMemoryMissionRepository, now = NOW) {
  const companies = new InMemoryCompanyRepository()
  const venues = new InMemoryVenueRepository()
  const usecase = new ReplenishDemoMissions(
    missions,
    companies,
    venues,
    new FixedClock(now),
    new SequentialIds(),
  )
  return { usecase, companies, venues }
}

describe('ReplenishDemoMissions', () => {
  it('正常系: 案件が 1 件も無い場合、すぐ始まる案件を含む一式を、見本の企業の案件として作ること', async () => {
    const missions = new InMemoryMissionRepository()
    const { usecase, companies, venues } = setup(missions)

    const created = await usecase.execute()

    const all = await missions.listNotEnded(NOW)
    expect(created).toBe(all.length)
    expect(all.length).toBeGreaterThan(1)
    expect(all[0]?.startsAt).toBe(NOW + 20 * MINUTE)
    expect(all.every((m) => m.companyId === DEMO_COMPANY_ID)).toBe(true)
    // 案件の持ち主になる見本の企業と店舗も用意される
    expect(await companies.findById(DEMO_COMPANY_ID)).not.toBeNull()
    expect(await venues.listByCompany(DEMO_COMPANY_ID)).toHaveLength(1)
  })

  it('正常系: すぐ始まる案件に、チェックシートと写真を撮る場所が付いていること', async () => {
    const missions = new InMemoryMissionRepository()
    const { usecase } = setup(missions)

    await usecase.execute()

    const soon = [...missions.items.values()].find((m) => m.title === SOON_TITLE)
    expect(soon?.checklist.length).toBeGreaterThan(0)
    expect(soon?.photoSpots.length).toBeGreaterThan(0)
  })

  it('正常系: 一式がそろっている場合、何も足さないこと', async () => {
    const missions = new InMemoryMissionRepository()
    const { usecase } = setup(missions)
    await usecase.execute()
    const before = missions.items.size

    expect(await usecase.execute()).toBe(0)
    expect(missions.items.size).toBe(before)
  })

  it('正常系: すぐ始まる案件が始まったあとは、同じ種類の次の案件を 1 件だけ足すこと', async () => {
    const missions = new InMemoryMissionRepository()
    await setup(missions).usecase.execute()
    const before = missions.items.size
    const later = NOW + 21 * MINUTE

    expect(await setup(missions, later).usecase.execute()).toBe(1)

    expect(missions.items.size).toBe(before + 1)
    const soon = [...missions.items.values()].filter((m) => m.title === SOON_TITLE)
    expect(soon.map((m) => m.startsAt).sort()).toEqual([NOW + 20 * MINUTE, later + 20 * MINUTE])
  })

  it('境界値: 1 時間以内に始まる別の種類の案件があっても、すぐ始まる案件を足すこと', async () => {
    // 先の予定だった案件の開始が近づいても、到着確認を試せる案件が途切れないようにする
    const missions = new InMemoryMissionRepository([
      buildMission({
        title: '共用部の日常清掃とトイレ清掃',
        companyId: DEMO_COMPANY_ID,
        startsAt: NOW + 30 * MINUTE,
      }),
    ])
    const { usecase } = setup(missions)

    await usecase.execute()

    expect([...missions.items.values()].some((m) => m.title === SOON_TITLE)).toBe(true)
  })

  it('正常系: ほかの企業や持ち主のいない案件は数えず、見本の企業の一式を作ること', async () => {
    const missions = new InMemoryMissionRepository([
      buildMission({ id: 'demo-1-0', title: SOON_TITLE, companyId: null, startsAt: NOW + HOUR }),
      buildMission({ id: 'other', title: SOON_TITLE, companyId: 'c-1', startsAt: NOW + 5 * HOUR }),
    ])
    const { usecase } = setup(missions)

    await usecase.execute()

    const demoSoon = [...missions.items.values()].filter(
      (m) => m.title === SOON_TITLE && m.companyId === DEMO_COMPANY_ID,
    )
    expect(demoSoon).toHaveLength(1)
  })

  it('異常系: 見本の企業に入った人が同じ題名の案件を登録していても、すぐ始まる案件を足すこと', async () => {
    // 入った人が登録した案件（ID は UUID）で、補充を止められないようにする
    const missions = new InMemoryMissionRepository([
      buildMission({
        id: 'b7a0c1d2-own',
        title: SOON_TITLE,
        companyId: DEMO_COMPANY_ID,
        startsAt: NOW + 300 * 24 * HOUR,
      }),
    ])
    const { usecase } = setup(missions)

    await usecase.execute()

    const seededSoon = [...missions.items.values()].filter(
      (m) => m.title === SOON_TITLE && m.id.startsWith('demo-'),
    )
    expect(seededSoon).toHaveLength(1)
    expect(seededSoon[0]?.startsAt).toBe(NOW + 20 * MINUTE)
  })

  it('異常系: 先に来たリクエストの書き込みがまだ見えない状態で呼ばれた場合も、案件を二重に作らないこと', async () => {
    // 同時に来た 2 つのリクエストを模す: どちらからも「案件は 1 件も無い」と見える
    class StaleReadRepository extends InMemoryMissionRepository {
      override async listNotEnded(): Promise<Mission[]> {
        return []
      }
    }
    const missions = new StaleReadRepository()
    const { usecase } = setup(missions)

    await usecase.execute()
    const afterFirst = missions.items.size
    await usecase.execute()

    expect(missions.items.size).toBe(afterFirst)
  })
})
