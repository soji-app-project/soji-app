import { describe, expect, it } from 'vitest'
import { MAX_ISSUE_PHOTOS, MAX_PHOTO_BYTES } from '@/domain/report'
import { buildAssignment, buildMission, HOUR, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryAssignmentRepository,
  InMemoryMissionRepository,
  InMemoryPhotoRepository,
  SequentialIds,
} from '@/testing/in-memory'
import { CheckOut } from './check-out'
import { ReviewAssignment } from './review-assignment'
import { AddPhoto, GetPhoto } from './site-report'

// JPEG の先頭を持つ、n バイトの中身
const bytes = (n: number): Uint8Array => {
  const data = new Uint8Array(n).fill(7)
  data.set([0xff, 0xd8, 0xff])
  return data
}

function setup(status: 'applied' | 'working' | 'completed' = 'working') {
  const missions = new InMemoryMissionRepository([
    buildMission({
      companyId: 'company-1',
      startsAt: NOW - HOUR,
      endsAt: NOW + 2 * HOUR,
      checklist: ['床', '窓'],
      photoSpots: ['入口'],
    }),
  ])
  const assignments = new InMemoryAssignmentRepository([
    buildAssignment({ status, checkedInAt: status === 'applied' ? null : NOW - HOUR }),
  ])
  const photos = new InMemoryPhotoRepository(assignments)
  const clock = new FixedClock(NOW)
  return {
    photos,
    add: new AddPhoto(missions, assignments, photos, clock, new SequentialIds('photo')),
    get: new GetPhoto(missions, assignments, photos),
    checkOut: new CheckOut(missions, assignments, photos, clock),
    review: new ReviewAssignment(missions, assignments, clock),
  }
}

const input = {
  workerId: 'worker-1',
  assignmentId: 'assignment-1',
  kind: 'before' as const,
  spot: 0,
  contentType: 'image/jpeg',
  data: bytes(100),
}

describe('AddPhoto', () => {
  it('正常系: 作業中に決められた場所の写真を送った場合、記録が残ること', async () => {
    const { add, photos } = setup()

    const result = await add.execute(input)

    expect(result.ok && result.value).toMatchObject({ kind: 'before', spot: 0, bytes: 100 })
    expect(await photos.listByAssignments(['assignment-1'])).toHaveLength(1)
  })

  it('正常系: 同じ場所を撮り直した場合、前の 1 枚を置き換えること', async () => {
    const { add, photos } = setup()
    await add.execute(input)

    await add.execute({ ...input, data: bytes(200) })

    const listed = await photos.listByAssignments(['assignment-1'])
    expect(listed.map((p) => p.bytes)).toEqual([200])
  })

  it('正常系: 報告用の写真は、場所を持たずに何枚でも足せること', async () => {
    const { add, photos } = setup()

    await add.execute({ ...input, kind: 'issue', spot: null })
    await add.execute({ ...input, kind: 'issue', spot: null })

    expect(await photos.listByAssignments(['assignment-1'])).toHaveLength(2)
  })

  it('異常系: 到着前・退勤後に送った場合、INVALID_STATUS になること', async () => {
    expect(await setup('applied').add.execute(input)).toEqual({
      ok: false,
      error: 'INVALID_STATUS',
    })
    expect(await setup('completed').add.execute(input)).toEqual({
      ok: false,
      error: 'INVALID_STATUS',
    })
  })

  it('異常系: 撮り直しの写真が対応しない形式の場合、PHOTO_TYPE_UNSUPPORTED になり前の 1 枚が残ること', async () => {
    const { add, photos } = setup()
    await add.execute(input)

    const result = await add.execute({ ...input, contentType: 'image/gif' })

    expect(result).toEqual({ ok: false, error: 'PHOTO_TYPE_UNSUPPORTED' })
    expect((await photos.listByAssignments(['assignment-1'])).map((p) => p.bytes)).toEqual([100])
  })

  it('境界値: 報告用の写真を上限まで送ったあとでも、場所の写真は送れ、報告用は TOO_MANY_PHOTOS になること', async () => {
    const { add } = setup()
    for (let i = 0; i < MAX_ISSUE_PHOTOS; i += 1)
      await add.execute({ ...input, kind: 'issue', spot: null })

    expect((await add.execute(input)).ok).toBe(true)
    expect(await add.execute({ ...input, kind: 'issue', spot: null })).toEqual({
      ok: false,
      error: 'TOO_MANY_PHOTOS',
    })
  })

  it('異常系: ほかのワーカーの応募に送った場合、NOT_FOUND になること', async () => {
    const { add } = setup()

    expect(await add.execute({ ...input, workerId: 'worker-9' })).toEqual({
      ok: false,
      error: 'NOT_FOUND',
    })
  })

  it('異常系: 決められていない場所の番号・場所つきの報告用の写真の場合、BAD_REQUEST になること', async () => {
    const { add } = setup()

    expect(await add.execute({ ...input, spot: 1 })).toEqual({ ok: false, error: 'BAD_REQUEST' })
    expect(await add.execute({ ...input, spot: null })).toEqual({
      ok: false,
      error: 'BAD_REQUEST',
    })
    expect(await add.execute({ ...input, kind: 'issue', spot: 0 })).toEqual({
      ok: false,
      error: 'BAD_REQUEST',
    })
  })

  it('異常系: 上限を超える大きさの場合、PHOTO_TOO_LARGE になること', async () => {
    const { add } = setup()

    expect(await add.execute({ ...input, data: bytes(MAX_PHOTO_BYTES + 1) })).toEqual({
      ok: false,
      error: 'PHOTO_TOO_LARGE',
    })
  })
})

describe('GetPhoto', () => {
  it('正常系: 撮った本人と、案件を掲載した企業は写真を見られること', async () => {
    const { add, get } = setup()
    const added = await add.execute(input)
    const id = added.ok ? added.value.id : ''

    expect((await get.execute(id, { workerId: 'worker-1' }))?.data.byteLength).toBe(100)
    expect((await get.execute(id, { companyId: 'company-1' }))?.photo.id).toBe(id)
  })

  it('異常系: ほかのワーカー・ほかの企業・運営（見本の案件だけ）は写真を見られないこと', async () => {
    const { add, get } = setup()
    const added = await add.execute(input)
    const id = added.ok ? added.value.id : ''

    expect(await get.execute(id, { workerId: 'worker-9' })).toBeNull()
    expect(await get.execute(id, { companyId: 'company-9' })).toBeNull()
    expect(await get.execute(id, { companyId: null })).toBeNull()
  })
})

describe('CheckOut（報告つき）', () => {
  const out = { workerId: 'worker-1', assignmentId: 'assignment-1' }

  it('正常系: 全項目にチェックし、前後の写真を送ってから退勤した場合、やり切ったと申告できること', async () => {
    const { add, checkOut } = setup()
    await add.execute(input)
    await add.execute({ ...input, kind: 'after' })

    const result = await checkOut.execute({
      ...out,
      outcome: 'done',
      checked: [0, 1],
      dirtLevel: 3,
    })

    expect(result.ok && result.value).toMatchObject({
      status: 'completed',
      checked: [0, 1],
      dirtLevel: 3,
    })
  })

  it('異常系: 作業後の写真が無いまま、やり切ったと申告した場合、PHOTOS_MISSING になること', async () => {
    const { add, checkOut } = setup()
    await add.execute(input)

    const result = await checkOut.execute({ ...out, outcome: 'done', checked: [0, 1] })

    expect(result).toEqual({ ok: false, error: 'PHOTOS_MISSING' })
  })

  it('異常系: チェックが欠けたまま、やり切ったと申告した場合、CHECKLIST_INCOMPLETE になること', async () => {
    const { checkOut } = setup()

    const result = await checkOut.execute({ ...out, outcome: 'done', checked: [0] })

    expect(result).toEqual({ ok: false, error: 'CHECKLIST_INCOMPLETE' })
  })

  it('正常系: 報告が欠けていても、途中で終えると申告した場合は退勤でき、入れたチェックが残ること', async () => {
    const { checkOut } = setup()

    const result = await checkOut.execute({ ...out, outcome: 'partial', checked: [1] })

    expect(result.ok && result.value).toMatchObject({ outcome: 'partial', checked: [1] })
  })
})

describe('ReviewAssignment（評価）', () => {
  it('正常系: 評価を付けて承認した場合、評価が記録に残ること', async () => {
    const { checkOut, review } = setup()
    await checkOut.execute({
      workerId: 'worker-1',
      assignmentId: 'assignment-1',
      outcome: 'partial',
    })

    const result = await review.execute({
      assignmentId: 'assignment-1',
      decision: 'approve',
      companyId: 'company-1',
      rating: { speed: 4, care: 5, skill: 3 },
    })

    expect(result.ok && result.value.rating).toEqual({ speed: 4, care: 5, skill: 3 })
  })

  it('境界値: 評価を付けずに承認した場合、評価は null のままであること', async () => {
    const { checkOut, review } = setup()
    await checkOut.execute({
      workerId: 'worker-1',
      assignmentId: 'assignment-1',
      outcome: 'partial',
    })

    const result = await review.execute({
      assignmentId: 'assignment-1',
      decision: 'approve',
      companyId: 'company-1',
    })

    expect(result.ok && result.value.rating).toBeNull()
  })
})
