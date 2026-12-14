import { describe, expect, it } from 'vitest'
import type { Mission } from '@/domain/mission'
import { buildMission, HOUR, MINUTE, NOW } from '@/testing/fixtures'
import { FixedClock, InMemoryMissionRepository, SequentialIds } from '@/testing/in-memory'
import { ReplenishDemoMissions } from './replenish-demo-missions'

describe('ReplenishDemoMissions', () => {
  it('正常系: 案件が 1 件も無い場合、1 時間以内に始まる案件を含む一式を作ること', async () => {
    const missions = new InMemoryMissionRepository()
    const usecase = new ReplenishDemoMissions(missions, new FixedClock(NOW), new SequentialIds())

    const created = await usecase.execute()

    const all = await missions.listNotEnded(NOW)
    expect(created).toBe(all.length)
    expect(all.length).toBeGreaterThan(1)
    expect(all[0]?.startsAt).toBe(NOW + 20 * MINUTE)
  })

  it('正常系: 1 時間以内に始まる案件がある場合、何も足さないこと', async () => {
    const missions = new InMemoryMissionRepository([buildMission({ startsAt: NOW + 30 * MINUTE })])
    const usecase = new ReplenishDemoMissions(missions, new FixedClock(NOW), new SequentialIds())

    expect(await usecase.execute()).toBe(0)
    expect(missions.items.size).toBe(1)
  })

  it('異常系: 先に来たリクエストの書き込みがまだ見えない状態で呼ばれた場合も、案件を二重に作らないこと', async () => {
    // 同時に来た 2 つのリクエストを模す: どちらからも「案件は 1 件も無い」と見える
    class StaleReadRepository extends InMemoryMissionRepository {
      override async listNotEnded(): Promise<Mission[]> {
        return []
      }
    }
    const missions = new StaleReadRepository()
    const usecase = new ReplenishDemoMissions(missions, new FixedClock(NOW), new SequentialIds())

    await usecase.execute()
    const afterFirst = missions.items.size
    await usecase.execute()

    expect(missions.items.size).toBe(afterFirst)
  })

  it('正常系: 先の案件しか無い場合、すぐ始まる案件を 1 件だけ足すこと', async () => {
    const missions = new InMemoryMissionRepository([buildMission({ startsAt: NOW + 5 * HOUR })])
    const usecase = new ReplenishDemoMissions(missions, new FixedClock(NOW), new SequentialIds())

    expect(await usecase.execute()).toBe(1)
    expect(missions.items.size).toBe(2)
  })
})
