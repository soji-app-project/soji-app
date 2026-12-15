import { describe, expect, it } from 'vitest'
import { AUTO_APPROVE_AFTER_MS } from '@/domain/assignment'
import { MAX_MESSAGES_PER_THREAD } from '@/domain/chat'
import { buildAssignment, buildMission, HOUR, NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryAssignmentRepository,
  InMemoryMessageRepository,
  InMemoryMissionRepository,
  InMemoryPhotoRepository,
  SequentialIds,
} from '@/testing/in-memory'
import { CountUnread, PostMessage, ReadThread } from './chat'

function setup(status: 'applied' | 'working' | 'completed' | 'approved' = 'applied') {
  const missions = new InMemoryMissionRepository([
    buildMission({ companyId: 'company-1', startsAt: NOW - HOUR, endsAt: NOW + 5 * HOUR }),
  ])
  const assignments = new InMemoryAssignmentRepository([
    buildAssignment({
      status,
      checkedInAt: status === 'applied' ? null : NOW - HOUR,
      checkedOutAt: status === 'completed' || status === 'approved' ? NOW : null,
      outcome: status === 'completed' || status === 'approved' ? 'done' : null,
    }),
  ])
  const messages = new InMemoryMessageRepository(assignments)
  const photos = new InMemoryPhotoRepository()
  const clock = new FixedClock(NOW)
  return {
    clock,
    photos,
    assignments,
    post: new PostMessage(missions, assignments, messages, photos, clock, new SequentialIds('msg')),
    read: new ReadThread(missions, assignments, messages, clock),
    unread: new CountUnread(messages),
  }
}

const worker = { workerId: 'worker-1' }
const company = { companyId: 'company-1' }
const text = (body: string) => ({
  assignmentId: 'assignment-1',
  kind: 'chat' as const,
  category: null,
  body,
  photoId: null,
})

describe('PostMessage と ReadThread', () => {
  it('正常系: ワーカーと企業が送り合った場合、どちらからも古い順に読めること', async () => {
    const { post, read, clock } = setup()
    await post.execute({ ...text('  鍵はどこで受け取りますか  '), party: worker })
    clock.current += 1000
    await post.execute({ ...text('フロントでお渡しします'), party: company })

    const thread = await read.execute('assignment-1', worker)

    expect(thread?.messages.map((m) => [m.sender, m.body])).toEqual([
      ['worker', '鍵はどこで受け取りますか'],
      ['company', 'フロントでお渡しします'],
    ])
    expect(thread?.canSend).toBe(true)
  })

  it('異常系: ほかのワーカー・ほかの企業・運営は、読むことも送ることもできないこと', async () => {
    const { post, read } = setup()
    await post.execute({ ...text('こんにちは'), party: worker })

    for (const party of [
      { workerId: 'worker-9' },
      { companyId: 'company-9' },
      { companyId: null },
    ]) {
      expect(await read.execute('assignment-1', party)).toBeNull()
      expect(await post.execute({ ...text('割り込み'), party })).toEqual({
        ok: false,
        error: 'NOT_FOUND',
      })
    }
  })

  it('異常系: 確定したあとに送った場合、CHAT_CLOSED になり、読むことはできること', async () => {
    const { post, read } = setup('approved')

    const result = await post.execute({ ...text('ありがとうございました'), party: worker })

    expect(result).toEqual({ ok: false, error: 'CHAT_CLOSED' })
    expect((await read.execute('assignment-1', worker))?.canSend).toBe(false)
  })

  it('異常系: 判定のあとに確定していた場合、CHAT_CLOSED になり連絡が残らないこと', async () => {
    const { post, read, assignments } = setup()
    // 読み出しのあとで確定に変わった状況を、保存の直前に状態を変えて再現する
    const original = assignments.findById.bind(assignments)
    assignments.findById = async (id) => {
      const found = await original(id)
      assignments.items.set(id, buildAssignment({ status: 'approved' }))
      return found
    }

    const result = await post.execute({ ...text('間に合わなかった連絡'), party: worker })

    assignments.findById = original
    expect(result).toEqual({ ok: false, error: 'CHAT_CLOSED' })
    expect((await read.execute('assignment-1', worker))?.messages).toEqual([])
  })

  it('正常系: 作業中のワーカーが報告用の写真を付けて想定外の報告を出せること', async () => {
    const { post, photos } = setup('working')
    await photos.addIssue(
      {
        id: 'photo-1',
        assignmentId: 'assignment-1',
        kind: 'issue',
        spot: null,
        contentType: 'image/jpeg',
        bytes: 10,
        createdAt: NOW,
      },
      new Uint8Array(10),
      12,
    )

    const result = await post.execute({
      assignmentId: 'assignment-1',
      party: worker,
      kind: 'irregular',
      category: 'overtime',
      body: '30 分ほど延長したいです',
      photoId: 'photo-1',
    })

    expect(result.ok && result.value).toMatchObject({
      kind: 'irregular',
      category: 'overtime',
      photoId: 'photo-1',
    })
  })

  it('異常系: この応募のものでない写真を付けた場合、BAD_REQUEST になること', async () => {
    const { post } = setup('working')

    const result = await post.execute({
      assignmentId: 'assignment-1',
      party: worker,
      kind: 'irregular',
      category: 'dirty',
      body: '汚れがひどいです',
      photoId: 'someone-elses-photo',
    })

    expect(result).toEqual({ ok: false, error: 'BAD_REQUEST' })
  })
})

describe('連絡と、時間で決まる状態', () => {
  it('境界値: 退勤から 15 分の 1 ミリ秒手前までは送れ、15 分ちょうどで CHAT_CLOSED になり確定が保存されること', async () => {
    const { post, clock, assignments } = setup('completed')

    clock.current = NOW + AUTO_APPROVE_AFTER_MS - 1
    const before = await post.execute({ ...text('確認をお願いします'), party: worker })
    clock.current = NOW + AUTO_APPROVE_AFTER_MS
    const after = await post.execute({ ...text('間に合わなかった連絡'), party: company })

    expect(before.ok).toBe(true)
    expect(after).toEqual({ ok: false, error: 'CHAT_CLOSED' })
    expect(assignments.items.get('assignment-1')?.status).toBe('approved')
  })

  it('異常系: 連絡が上限の数に達している場合、THREAD_FULL になること', async () => {
    const { post, clock } = setup()
    for (let i = 0; i < MAX_MESSAGES_PER_THREAD; i += 1) {
      clock.current += 1
      await post.execute({ ...text(`連絡 ${i}`), party: worker })
    }

    expect(await post.execute({ ...text('あふれた連絡'), party: worker })).toEqual({
      ok: false,
      error: 'THREAD_FULL',
    })
  })

  it('異常系: この応募の「作業前」の写真を報告に付けた場合、BAD_REQUEST になること', async () => {
    const { post, photos } = setup('working')
    await photos.putAtSpot(
      {
        id: 'before-1',
        assignmentId: 'assignment-1',
        kind: 'before',
        spot: 0,
        contentType: 'image/jpeg',
        bytes: 10,
        createdAt: NOW,
      },
      new Uint8Array(10),
    )

    const result = await post.execute({
      assignmentId: 'assignment-1',
      party: worker,
      kind: 'irregular',
      category: 'dirty',
      body: '汚れがひどいです',
      photoId: 'before-1',
    })

    expect(result).toEqual({ ok: false, error: 'BAD_REQUEST' })
  })
})

describe('CountUnread', () => {
  it('正常系: 相手が送った連絡は未読に数え、やり取りを開くと 0 になること', async () => {
    const { post, read, unread, clock } = setup()
    await post.execute({ ...text('1 通目'), party: company })
    clock.current += 1000
    await post.execute({ ...text('2 通目'), party: company })

    expect((await unread.execute(['assignment-1'], 'worker')).get('assignment-1')).toBe(2)
    expect((await unread.execute(['assignment-1'], 'company')).get('assignment-1')).toBe(0)

    clock.current += 1000
    await read.execute('assignment-1', worker)

    expect((await unread.execute(['assignment-1'], 'worker')).get('assignment-1')).toBe(0)
  })

  it('正常系: 企業の連絡を開かないままワーカーが送った場合、ワーカーの未読は残ること', async () => {
    const { post, unread, clock } = setup()
    await post.execute({ ...text('鍵はフロントです'), party: company })
    clock.current += 1000

    await post.execute({ ...text('別件の連絡です'), party: worker })

    expect((await unread.execute(['assignment-1'], 'worker')).get('assignment-1')).toBe(1)
  })

  it('境界値: やり取りを開いたあとに届いた連絡は、未読に数えること', async () => {
    const { post, read, unread, clock } = setup()
    await post.execute({ ...text('1 通目'), party: company })
    await read.execute('assignment-1', worker)
    clock.current += 1
    await post.execute({ ...text('2 通目'), party: company })

    expect((await unread.execute(['assignment-1'], 'worker')).get('assignment-1')).toBe(1)
  })
})
