import { beforeEach, describe, expect, it } from 'vitest'
import { buildAssignment, buildMission, MINUTE, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryAssignmentRepository,
  InMemoryMissionRepository,
} from '@/testing/in-memory'
import { CheckIn } from './check-in'
import { CheckOut } from './check-out'
import { ListMyAssignments } from './list-my-assignments'

describe('到着から確定までの流れ', () => {
  let clock: FixedClock
  let assignments: InMemoryAssignmentRepository
  let checkIn: CheckIn
  let checkOut: CheckOut
  let listMine: ListMyAssignments

  beforeEach(() => {
    clock = new FixedClock(NOW)
    const missions = new InMemoryMissionRepository([
      buildMission({ startsAt: NOW + 10 * MINUTE, endsAt: NOW + 180 * MINUTE }),
    ])
    assignments = new InMemoryAssignmentRepository([buildAssignment()])
    checkIn = new CheckIn(missions, assignments, clock)
    checkOut = new CheckOut(assignments, clock)
    listMine = new ListMyAssignments(missions, assignments, clock)
  })

  it('正常系: 到着→退勤→15 分経過の順に進めた場合、一覧で確定になり保存もされること', async () => {
    const arrived = await checkIn.execute({
      workerId: 'worker-1',
      assignmentId: 'assignment-1',
      code: 'ABC123',
    })
    expect(arrived.ok && arrived.value.status).toBe('working')

    clock.current = NOW + 120 * MINUTE
    const left = await checkOut.execute({ workerId: 'worker-1', assignmentId: 'assignment-1' })
    expect(left.ok && left.value.status).toBe('completed')

    clock.current = NOW + 134 * MINUTE
    expect((await listMine.execute('worker-1'))[0]?.assignment.status).toBe('completed')

    clock.current = NOW + 135 * MINUTE
    const listed = await listMine.execute('worker-1')
    expect(listed[0]?.assignment).toMatchObject({
      status: 'approved',
      approvedAt: NOW + 135 * MINUTE,
    })
    expect((await assignments.findById('assignment-1'))?.status).toBe('approved')
  })

  it('異常系: 他人の応募に到着を記録しようとした場合、NOT_FOUND を返し状態を変えないこと', async () => {
    const result = await checkIn.execute({
      workerId: 'intruder',
      assignmentId: 'assignment-1',
      code: 'ABC123',
    })

    expect(result).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect((await assignments.findById('assignment-1'))?.status).toBe('applied')
  })

  it('異常系: コードが違う場合、WRONG_CODE を返し状態を変えないこと', async () => {
    const result = await checkIn.execute({
      workerId: 'worker-1',
      assignmentId: 'assignment-1',
      code: 'WRONG',
    })

    expect(result).toEqual({ ok: false, error: 'WRONG_CODE' })
    expect((await assignments.findById('assignment-1'))?.status).toBe('applied')
  })

  it('異常系: 受付開始前に到着を記録しようとした場合、TOO_EARLY を返し状態を変えないこと', async () => {
    clock.current = NOW - 21 * MINUTE

    const result = await checkIn.execute({
      workerId: 'worker-1',
      assignmentId: 'assignment-1',
      code: 'ABC123',
    })

    expect(result).toEqual({ ok: false, error: 'TOO_EARLY' })
    expect((await assignments.findById('assignment-1'))?.status).toBe('applied')
  })

  it('異常系: 到着前に退勤しようとした場合、INVALID_STATUS を返し状態を変えないこと', async () => {
    const result = await checkOut.execute({ workerId: 'worker-1', assignmentId: 'assignment-1' })

    expect(result).toEqual({ ok: false, error: 'INVALID_STATUS' })
    expect((await assignments.findById('assignment-1'))?.status).toBe('applied')
  })

  it('異常系: 他人の応募を退勤にしようとした場合、NOT_FOUND を返すこと', async () => {
    const result = await checkOut.execute({ workerId: 'intruder', assignmentId: 'assignment-1' })
    expect(result).toEqual({ ok: false, error: 'NOT_FOUND' })
  })
})
