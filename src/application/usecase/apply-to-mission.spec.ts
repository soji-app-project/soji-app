import { beforeEach, describe, expect, it } from 'vitest'
import { buildAssignment, buildMission, buildWorker, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryAssignmentRepository,
  InMemoryMissionRepository,
  InMemoryWorkerRepository,
  SequentialIds,
} from '@/testing/in-memory'
import { ApplyToMission } from './apply-to-mission'

describe('ApplyToMission', () => {
  let assignments: InMemoryAssignmentRepository
  let usecase: ApplyToMission

  function setup(existing = [] as ReturnType<typeof buildAssignment>[]): void {
    assignments = new InMemoryAssignmentRepository(existing)
    usecase = new ApplyToMission(
      new InMemoryMissionRepository([buildMission({ capacity: 1 })]),
      assignments,
      new InMemoryWorkerRepository([buildWorker(), buildWorker({ id: 'worker-c', rank: 'C' })]),
      new FixedClock(NOW),
      new SequentialIds('assignment'),
    )
  }

  beforeEach(() => setup())

  it('正常系: 応募できる案件に応募した場合、応募済みの記録が保存されること', async () => {
    const result = await usecase.execute({ workerId: 'worker-1', missionId: 'mission-1' })

    expect(result).toEqual({
      ok: true,
      value: buildAssignment({ id: 'assignment-1', appliedAt: NOW }),
    })
    expect(await assignments.findById('assignment-1')).toEqual(
      buildAssignment({ id: 'assignment-1', appliedAt: NOW }),
    )
  })

  it('異常系: 同じ案件に 2 回応募した場合、2 回目は ALREADY_APPLIED を返し記録は増えないこと', async () => {
    await usecase.execute({ workerId: 'worker-1', missionId: 'mission-1' })
    const second = await usecase.execute({ workerId: 'worker-1', missionId: 'mission-1' })

    expect(second).toEqual({ ok: false, error: 'ALREADY_APPLIED' })
    expect(assignments.items.size).toBe(1)
  })

  it('異常系: 定員が埋まっている場合、FULL を返し記録を保存しないこと', async () => {
    setup([buildAssignment({ id: 'other', workerId: 'someone-else' })])

    const result = await usecase.execute({ workerId: 'worker-1', missionId: 'mission-1' })

    expect(result).toEqual({ ok: false, error: 'FULL' })
    expect(assignments.items.size).toBe(1)
  })

  it('異常系: ランクが足りないワーカーが応募した場合、RANK_TOO_LOW を返すこと', async () => {
    const result = await usecase.execute({ workerId: 'worker-c', missionId: 'mission-1' })
    expect(result).toEqual({ ok: false, error: 'RANK_TOO_LOW' })
  })

  it('異常系: 存在しない案件に応募した場合、NOT_FOUND を返すこと', async () => {
    const result = await usecase.execute({ workerId: 'worker-1', missionId: 'no-such' })
    expect(result).toEqual({ ok: false, error: 'NOT_FOUND' })
  })
})
