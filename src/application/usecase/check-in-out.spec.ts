import { beforeEach, describe, expect, it } from 'vitest'
import { buildAssignment, buildMission, MINUTE, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryAssignmentRepository,
  InMemoryMissionRepository,
  InMemoryPhotoRepository,
} from '@/testing/in-memory'
import { CancelAssignment } from './cancel-assignment'
import { CheckIn } from './check-in'
import { CheckOut } from './check-out'
import { ListMyAssignments } from './list-my-assignments'
import { ReviewAssignment } from './review-assignment'

describe('到着から確定までの流れ', () => {
  let clock: FixedClock
  let assignments: InMemoryAssignmentRepository
  let checkIn: CheckIn
  let checkOut: CheckOut
  let listMine: ListMyAssignments
  let cancelAssignment: CancelAssignment
  let review: ReviewAssignment

  beforeEach(() => {
    clock = new FixedClock(NOW)
    const missions = new InMemoryMissionRepository([
      buildMission({ startsAt: NOW + 10 * MINUTE, endsAt: NOW + 180 * MINUTE }),
    ])
    assignments = new InMemoryAssignmentRepository([buildAssignment()])
    checkIn = new CheckIn(missions, assignments, clock)
    checkOut = new CheckOut(missions, assignments, new InMemoryPhotoRepository(), clock)
    cancelAssignment = new CancelAssignment(missions, assignments, clock)
    review = new ReviewAssignment(missions, assignments, clock)
    listMine = new ListMyAssignments(missions, assignments, new InMemoryPhotoRepository(), clock)
  })

  it('正常系: 到着→退勤→15 分経過の順に進めた場合、一覧で確定になり保存もされること', async () => {
    const arrived = await checkIn.execute({
      workerId: 'worker-1',
      assignmentId: 'assignment-1',
      code: 'ABC123',
    })
    expect(arrived.ok && arrived.value.status).toBe('working')

    clock.current = NOW + 120 * MINUTE
    const left = await checkOut.execute({
      workerId: 'worker-1',
      assignmentId: 'assignment-1',
      outcome: 'done',
    })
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
    const result = await checkOut.execute({
      workerId: 'worker-1',
      assignmentId: 'assignment-1',
      outcome: 'done',
    })

    expect(result).toEqual({ ok: false, error: 'INVALID_STATUS' })
    expect((await assignments.findById('assignment-1'))?.status).toBe('applied')
  })

  it('異常系: 他人の応募を退勤にしようとした場合、NOT_FOUND を返すこと', async () => {
    const result = await checkOut.execute({
      workerId: 'intruder',
      assignmentId: 'assignment-1',
      outcome: 'done',
    })
    expect(result).toEqual({ ok: false, error: 'NOT_FOUND' })
  })

  it('正常系: 開始前に取り消した場合、取り消し済みで保存され、一覧では取り消せない表示になること', async () => {
    const result = await cancelAssignment.execute({
      workerId: 'worker-1',
      assignmentId: 'assignment-1',
    })

    expect(result.ok && result.value).toMatchObject({ status: 'cancelled', cancelKind: 'late' })
    expect((await listMine.execute('worker-1'))[0]).toMatchObject({
      assignment: { status: 'cancelled' },
      cancelKindNow: null,
    })
  })

  it('異常系: 他人の応募を取り消そうとした場合、NOT_FOUND を返し状態を変えないこと', async () => {
    const result = await cancelAssignment.execute({
      workerId: 'intruder',
      assignmentId: 'assignment-1',
    })

    expect(result).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect((await assignments.findById('assignment-1'))?.status).toBe('applied')
  })

  it('異常系: 開始後に取り消そうとした場合、TOO_LATE を返し状態を変えないこと', async () => {
    clock.current = NOW + 10 * MINUTE

    const result = await cancelAssignment.execute({
      workerId: 'worker-1',
      assignmentId: 'assignment-1',
    })

    expect(result).toEqual({ ok: false, error: 'TOO_LATE' })
    expect((await assignments.findById('assignment-1'))?.status).toBe('applied')
  })

  it('正常系: 到着しないまま案件が終わった応募は、一覧を読むと無断欠勤になり保存されること', async () => {
    clock.current = NOW + 180 * MINUTE

    const listed = await listMine.execute('worker-1')

    expect(listed[0]?.assignment.status).toBe('no_show')
    expect((await assignments.findById('assignment-1'))?.status).toBe('no_show')
  })

  it('正常系: 企業が未達と判断した場合、働いた時間のぶんの額で確定し保存されること', async () => {
    // 10 分後に始まる 170 分・6,000 円の案件に、開始時刻に到着して 85 分で退勤する
    clock.current = NOW + 10 * MINUTE
    await checkIn.execute({ workerId: 'worker-1', assignmentId: 'assignment-1', code: 'ABC123' })
    clock.current = NOW + 95 * MINUTE
    await checkOut.execute({ workerId: 'worker-1', assignmentId: 'assignment-1', outcome: 'done' })

    const result = await review.execute({
      assignmentId: 'assignment-1',
      decision: 'partial',
      companyId: null,
    })

    expect(result.ok && result.value).toMatchObject({
      status: 'approved',
      outcome: 'partial',
      payYen: 3000,
    })
    expect((await assignments.findById('assignment-1'))?.payYen).toBe(3000)
  })

  it('異常系: 自動確定の時刻を過ぎたあとに企業が未達と判断しても、額を変えられないこと', async () => {
    clock.current = NOW + 10 * MINUTE
    await checkIn.execute({ workerId: 'worker-1', assignmentId: 'assignment-1', code: 'ABC123' })
    clock.current = NOW + 95 * MINUTE
    await checkOut.execute({ workerId: 'worker-1', assignmentId: 'assignment-1', outcome: 'done' })
    clock.current = NOW + 110 * MINUTE

    const result = await review.execute({
      assignmentId: 'assignment-1',
      decision: 'partial',
      companyId: null,
    })

    expect(result).toEqual({ ok: false, error: 'INVALID_STATUS' })
    expect(await assignments.findById('assignment-1')).toMatchObject({
      status: 'approved',
      outcome: 'done',
      payYen: 6000,
    })
  })

  it('異常系: 取り消しと到着が同時に来た場合、後から保存しようとした側は INVALID_STATUS になり、先の結果が残ること', async () => {
    // 到着の判定のために記録を読んだ直後に、取り消しが先に保存された状況を作る
    class CancelledMeanwhile extends InMemoryAssignmentRepository {
      override async findById(id: string) {
        const found = await super.findById(id)
        if (found?.status === 'applied')
          this.items.set(id, {
            ...found,
            status: 'cancelled',
            cancelledAt: NOW,
            cancelKind: 'late',
          })
        return found
      }
    }
    const racing = new CancelledMeanwhile([buildAssignment()])
    const missions = new InMemoryMissionRepository([
      buildMission({ startsAt: NOW + 10 * MINUTE, endsAt: NOW + 180 * MINUTE }),
    ])

    const result = await new CheckIn(missions, racing, clock).execute({
      workerId: 'worker-1',
      assignmentId: 'assignment-1',
      code: 'ABC123',
    })

    expect(result).toEqual({ ok: false, error: 'INVALID_STATUS' })
    expect(racing.items.get('assignment-1')?.status).toBe('cancelled')
  })
})
