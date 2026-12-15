import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  assignmentListSchema,
  assignmentResultSchema,
  missionDetailSchema,
  missionListSchema,
  adminOverviewSchema,
  siteMissionListSchema,
  threadSchema,
  workerSchema,
} from '@/contract/api'
import { D1AssignmentRepository } from '@/gateway/assignment-repository'
import { D1MissionRepository } from '@/gateway/mission-repository'
import { createDb } from '@/infra/db/client'
import { buildMission } from '@/testing/fixtures'
import { createApp } from './app'

const HOUR = 60 * 60_000

// 1 人の訪問者として Cookie を引き継ぎながら API を呼ぶ
function createVisitor() {
  const app = createApp()
  let cookie = ''
  return async (path: string, init?: RequestInit): Promise<Response> => {
    const headers = new Headers(init?.headers)
    if (cookie) headers.set('cookie', cookie)
    const response = await app.fetch(
      new Request(`https://soji.test/api${path}`, { ...init, headers }),
      env,
    )
    const setCookie = response.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0] ?? ''
    return response
  }
}

const postJson = (body: unknown = {}): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

describe('API', () => {
  beforeEach(async () => {
    // テストどうしで DB を共有するので、毎回からにしてから案件を入れる
    await env.DB.batch([
      env.DB.prepare('DELETE FROM stamina_logs'),
      env.DB.prepare('DELETE FROM mission_offers'),
      env.DB.prepare('DELETE FROM company_favorite_workers'),
      env.DB.prepare('DELETE FROM message_reads'),
      env.DB.prepare('DELETE FROM messages'),
      env.DB.prepare('DELETE FROM assignment_photos'),
      env.DB.prepare('DELETE FROM mission_favorites'),
      env.DB.prepare('DELETE FROM assignments'),
      env.DB.prepare('DELETE FROM workers'),
      env.DB.prepare('DELETE FROM missions'),
    ])
    const now = Date.now()
    await new D1MissionRepository(createDb(env.DB)).addMissing([
      buildMission({
        id: 'soon',
        startsAt: now + 10 * 60_000,
        endsAt: now + 3 * HOUR,
        capacity: 1,
      }),
      buildMission({
        id: 'rank-a',
        requiredRank: 'A',
        startsAt: now + 5 * HOUR,
        endsAt: now + 8 * HOUR,
      }),
    ])
  })

  it('正常系: 初めての訪問者に、ランク B のお試しワーカーと Cookie を発行すること', async () => {
    const visit = createVisitor()

    const first = workerSchema.parse(await (await visit('/me')).json())
    const second = workerSchema.parse(await (await visit('/me')).json())

    expect(first.rank).toBe('B')
    expect(second.id).toBe(first.id)
  })

  it('正常系: 案件の一覧を開始の早い順に返すこと', async () => {
    const response = await createVisitor()('/missions')

    expect(missionListSchema.parse(await response.json()).missions.map((m) => m.id)).toEqual([
      'soon',
      'rank-a',
    ])
  })

  it('異常系: ワーカー向けのどの応答にも到着確認コードを含めないこと', async () => {
    const visit = createVisitor()
    const applied = await visit('/missions/soon/apply', postJson())
    const appliedText = await applied.text()
    const { assignment } = assignmentResultSchema.parse(JSON.parse(appliedText))
    const texts = [
      appliedText,
      await (await visit('/me')).text(),
      await (await visit('/missions')).text(),
      await (await visit('/missions/soon')).text(),
      await (await visit('/assignments')).text(),
      await (
        await visit(`/assignments/${assignment.id}/check-in`, postJson({ code: 'NOPE' }))
      ).text(),
      await (await visit('/site/missions')).text(),
    ]

    for (const text of texts) {
      expect(text).not.toContain('ABC123')
      expect(text).not.toContain('checkinCode')
    }
  })

  it('正常系: 合言葉をヘッダに付けた場合だけ、企業向けの一覧が到着確認コードつきで返ること', async () => {
    const withKey = await createVisitor()('/site/missions', {
      headers: { 'x-site-key': 'test-site-key' },
    })
    const wrongKey = await createVisitor()('/site/missions', { headers: { 'x-site-key': 'x' } })

    expect(withKey.status).toBe(200)
    expect(await withKey.text()).toContain('ABC123')
    expect(wrongKey.status).toBe(404)
  })

  it('異常系: 合言葉が未設定の本番では、企業向けの一覧を 404 にすること', async () => {
    const app = createApp()
    const response = await app.fetch(new Request('https://soji.example/api/site/missions'), {
      ...env,
      SITE_KEY: undefined,
    })

    expect(response.status).toBe(404)
  })

  it('異常系: 定員 1 の案件に 2 人が同時に応募した場合、1 人だけが通り DB の応募も 1 件であること', async () => {
    const results = await Promise.all([
      createVisitor()('/missions/soon/apply', postJson()),
      createVisitor()('/missions/soon/apply', postJson()),
    ])

    expect(results.map((r) => r.status).sort()).toEqual([201, 409])
    const row = await env.DB.prepare('SELECT count(*) AS n FROM assignments').first<{ n: number }>()
    expect(row?.n).toBe(1)
  })

  it('異常系: 同じ人が同時に 2 回応募した場合、500 にならず 1 回だけ通ること', async () => {
    const visit = createVisitor()
    await visit('/me')

    const results = await Promise.all([
      visit('/missions/soon/apply', postJson()),
      visit('/missions/soon/apply', postJson()),
    ])

    expect(results.map((r) => r.status).sort()).toEqual([201, 409])
  })

  it('異常系: 到着前に退勤を呼んだ場合、409 と INVALID_STATUS を返すこと', async () => {
    const visit = createVisitor()
    const applied = await visit('/missions/soon/apply', postJson())
    const { assignment } = assignmentResultSchema.parse(await applied.json())

    const response = await visit(
      `/assignments/${assignment.id}/check-out`,
      postJson({ outcome: 'done' }),
    )

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'INVALID_STATUS' })
  })

  it('異常系: 他の訪問者の応募を退勤にしようとした場合、404 を返すこと', async () => {
    const owner = createVisitor()
    const applied = await owner('/missions/soon/apply', postJson())
    const { assignment } = assignmentResultSchema.parse(await applied.json())

    const response = await createVisitor()(
      `/assignments/${assignment.id}/check-out`,
      postJson({ outcome: 'done' }),
    )

    expect(response.status).toBe(404)
  })

  it('正常系: 退勤から 15 分たった応募は、一覧を読むと確定になり DB にも保存されること', async () => {
    const visit = createVisitor()
    const applied = await visit('/missions/soon/apply', postJson())
    const { assignment } = assignmentResultSchema.parse(await applied.json())
    const longAgo = Date.now() - 16 * 60_000
    await env.DB.prepare(
      "UPDATE assignments SET status = 'completed', outcome = 'done', pay_yen = 6000, checked_in_at = ?, checked_out_at = ? WHERE id = ?",
    )
      .bind(longAgo, longAgo, assignment.id)
      .run()

    const list = assignmentListSchema.parse(await (await visit('/assignments')).json())
    const me = workerSchema.parse(await (await visit('/me')).json())

    expect(list.assignments[0]?.assignment.status).toBe('approved')
    expect(me).toMatchObject({ completedCount: 1, confirmedRewardYen: 6000 })
    const row = await env.DB.prepare('SELECT status FROM assignments WHERE id = ?')
      .bind(assignment.id)
      .first<{ status: string }>()
    expect(row?.status).toBe('approved')
  })

  it('異常系: 存在しないパスや企業向けのパスを呼んでも、お試しワーカーを作らないこと', async () => {
    await createVisitor()('/no-such')
    await createVisitor()('/site/missions')

    const row = await env.DB.prepare('SELECT count(*) AS n FROM workers').first<{ n: number }>()
    expect(row?.n).toBe(0)
  })

  it('正常系: onlyApplicable=true の場合、ランクが足りない案件を除くこと', async () => {
    const response = await createVisitor()('/missions?onlyApplicable=true')
    expect(missionListSchema.parse(await response.json()).missions.map((m) => m.id)).toEqual([
      'soon',
    ])
  })

  it('異常系: 報酬の下限に数字でない値を渡した場合、400 と BAD_REQUEST を返すこと', async () => {
    const response = await createVisitor()('/missions?minRewardYen=abc')

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'BAD_REQUEST' })
  })

  it('正常系: 応募→到着→退勤の順に呼んだ場合、状態が順に進み一覧に反映されること', async () => {
    const visit = createVisitor()

    const applied = await visit('/missions/soon/apply', postJson())
    expect(applied.status).toBe(201)
    const { assignment } = assignmentResultSchema.parse(await applied.json())

    const detail = missionDetailSchema.parse(await (await visit('/missions/soon')).json())
    expect(detail.blockedBy).toBe('ALREADY_APPLIED')
    expect(detail.mission.appliedCount).toBe(1)

    const arrived = await visit(
      `/assignments/${assignment.id}/check-in`,
      postJson({ code: 'ABC123' }),
    )
    expect(assignmentResultSchema.parse(await arrived.json()).assignment.status).toBe('working')

    const left = await visit(
      `/assignments/${assignment.id}/check-out`,
      postJson({ outcome: 'done' }),
    )
    const done = assignmentResultSchema.parse(await left.json()).assignment
    expect(done.status).toBe('completed')
    expect(done.autoApprovalDueAt).toBe((done.checkedOutAt ?? 0) + 15 * 60_000)

    const list = assignmentListSchema.parse(await (await visit('/assignments')).json())
    expect(list.assignments.map((a) => a.assignment.status)).toEqual(['completed'])
  })

  it('異常系: 定員 1 の案件に 2 人目が応募した場合、409 と FULL を返すこと', async () => {
    await createVisitor()('/missions/soon/apply', postJson())

    const second = await createVisitor()('/missions/soon/apply', postJson())

    expect(second.status).toBe(409)
    expect(await second.json()).toEqual({ error: 'FULL' })
  })

  it('異常系: ランクが足りない案件に応募した場合、409 と RANK_TOO_LOW を返すこと', async () => {
    const response = await createVisitor()('/missions/rank-a/apply', postJson())

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'RANK_TOO_LOW' })
  })

  it('異常系: 他の訪問者の応募に到着を記録しようとした場合、404 を返すこと', async () => {
    const owner = createVisitor()
    const applied = await owner('/missions/soon/apply', postJson())
    const { assignment } = assignmentResultSchema.parse(await applied.json())

    const response = await createVisitor()(
      `/assignments/${assignment.id}/check-in`,
      postJson({ code: 'ABC123' }),
    )

    expect(response.status).toBe(404)
  })

  it('異常系: 到着確認コードが違う場合、400 と WRONG_CODE を返すこと', async () => {
    const visit = createVisitor()
    const applied = await visit('/missions/soon/apply', postJson())
    const { assignment } = assignmentResultSchema.parse(await applied.json())

    const response = await visit(
      `/assignments/${assignment.id}/check-in`,
      postJson({ code: 'NOPE' }),
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'WRONG_CODE' })
  })

  it('異常系: 存在しないパスを呼んだ場合、404 と NOT_FOUND を返すこと', async () => {
    const response = await createVisitor()('/no-such')

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'NOT_FOUND' })
  })

  it('正常系: 地図の範囲（bbox）を渡した場合、範囲の中の案件だけを返すこと', async () => {
    const inside = await createVisitor()('/missions?bbox=139.69,35.68,139.71,35.70')
    const outside = await createVisitor()('/missions?bbox=139.80,35.60,139.90,35.65')

    expect(missionListSchema.parse(await inside.json()).missions).toHaveLength(2)
    expect(missionListSchema.parse(await outside.json()).missions).toEqual([])
  })

  it('正常系: 中心と半径を渡した場合、半径の中の案件だけを返すこと', async () => {
    const near = await createVisitor()('/missions?near=35.66,139.70&radiusKm=5')
    const far = await createVisitor()('/missions?near=35.66,139.70&radiusKm=1')

    expect(missionListSchema.parse(await near.json()).missions).toHaveLength(2)
    expect(missionListSchema.parse(await far.json()).missions).toEqual([])
  })

  it('異常系: bbox の形が違う場合、400 と BAD_REQUEST を返すこと', async () => {
    const response = await createVisitor()('/missions?bbox=1,2,3')
    expect(response.status).toBe(400)
  })

  it('正常系: 取り消した場合、枠が空き、同じ案件には応募し直せないこと', async () => {
    const visit = createVisitor()
    const applied = await visit('/missions/soon/apply', postJson())
    const { assignment } = assignmentResultSchema.parse(await applied.json())

    const cancelled = await visit(`/assignments/${assignment.id}/cancel`, postJson())
    const again = await visit('/missions/soon/apply', postJson())
    const other = await createVisitor()('/missions/soon/apply', postJson())

    expect(assignmentResultSchema.parse(await cancelled.json()).assignment).toMatchObject({
      status: 'cancelled',
      cancelKind: 'late',
    })
    expect(await again.json()).toEqual({ error: 'WITHDRAWN' })
    expect(other.status).toBe(201)
  })

  it('異常系: 他の訪問者の応募を取り消そうとした場合、404 を返すこと', async () => {
    const owner = createVisitor()
    const applied = await owner('/missions/soon/apply', postJson())
    const { assignment } = assignmentResultSchema.parse(await applied.json())

    const response = await createVisitor()(`/assignments/${assignment.id}/cancel`, postJson())

    expect(response.status).toBe(404)
  })

  it('異常系: 退勤のときに結果（outcome）を渡さない場合、400 を返すこと', async () => {
    const visit = createVisitor()
    const applied = await visit('/missions/soon/apply', postJson())
    const { assignment } = assignmentResultSchema.parse(await applied.json())
    await visit(`/assignments/${assignment.id}/check-in`, postJson({ code: 'ABC123' }))

    const response = await visit(`/assignments/${assignment.id}/check-out`, postJson())

    expect(response.status).toBe(400)
  })

  it('正常系: 企業が合言葉つきで承認した場合、確定になり、合言葉なしでは 404 になること', async () => {
    const visit = createVisitor()
    const applied = await visit('/missions/soon/apply', postJson())
    const { assignment } = assignmentResultSchema.parse(await applied.json())
    await visit(`/assignments/${assignment.id}/check-in`, postJson({ code: 'ABC123' }))
    await visit(`/assignments/${assignment.id}/check-out`, postJson({ outcome: 'done' }))
    const path = `/site/assignments/${assignment.id}/review`

    const noKey = await createVisitor()(path, postJson({ decision: 'approve' }))
    const withKey = await createVisitor()(path, {
      ...postJson({ decision: 'approve' }),
      headers: { 'content-type': 'application/json', 'x-site-key': 'test-site-key' },
    })

    expect(noKey.status).toBe(404)
    expect(assignmentResultSchema.parse(await withKey.json()).assignment).toMatchObject({
      status: 'approved',
      payYen: 6000,
    })
  })

  it('正常系: 企業向けの一覧に、案件ごとのワーカーの名前と状態が入ること', async () => {
    await createVisitor()('/missions/soon/apply', postJson())

    const response = await createVisitor()('/site/missions', {
      headers: { 'x-site-key': 'test-site-key' },
    })

    const { missions } = siteMissionListSchema.parse(await response.json())
    expect(missions.find((m) => m.id === 'soon')?.crew).toMatchObject([
      { workerRank: 'B', assignment: { status: 'applied' } },
    ])
  })

  it('正常系: 検索語を指定した場合、駅名や住所にその語を含む案件だけを返すこと', async () => {
    const visit = createVisitor()

    const hit = await visit(`/missions?keyword=${encodeURIComponent('東京都 新宿駅')}`)
    const miss = await visit(`/missions?keyword=${encodeURIComponent('札幌')}`)

    expect(missionListSchema.parse(await hit.json()).missions).toHaveLength(2)
    expect(missionListSchema.parse(await miss.json()).missions).toEqual([])
  })

  it('正常系: 案件をお気に入りに入れた場合、一覧と詳細に印が付き、お気に入りだけに絞れること', async () => {
    const visit = createVisitor()
    const put = (favorite: boolean): RequestInit => ({ ...postJson({ favorite }), method: 'PUT' })

    const marked = await visit('/missions/rank-a/favorite', put(true))
    const list = missionListSchema.parse(await (await visit('/missions')).json())
    const only = missionListSchema.parse(await (await visit('/missions?onlyFavorites=true')).json())
    const detail = missionDetailSchema.parse(await (await visit('/missions/rank-a')).json())

    expect(marked.status).toBe(200)
    expect(list.favoriteIds).toEqual(['rank-a'])
    expect(only.missions.map((m) => m.id)).toEqual(['rank-a'])
    expect(detail.favorite).toBe(true)

    await visit('/missions/rank-a/favorite', put(false))
    const after = missionListSchema.parse(await (await visit('/missions')).json())
    expect(after.favoriteIds).toEqual([])
  })

  it('境界値: ほかの訪問者のお気に入りは、自分の一覧に付かないこと', async () => {
    const one = createVisitor()
    const other = createVisitor()
    await one('/missions/soon/favorite', { ...postJson({ favorite: true }), method: 'PUT' })

    const list = missionListSchema.parse(await (await other('/missions')).json())

    expect(list.favoriteIds).toEqual([])
  })

  it('異常系: 存在しない案件をお気に入りに入れた場合、404 を返すこと', async () => {
    const visit = createVisitor()

    const response = await visit('/missions/nope/favorite', {
      ...postJson({ favorite: true }),
      method: 'PUT',
    })

    expect(response.status).toBe(404)
  })

  it('正常系: 交通費が実費の案件で退勤した場合、申告した額が上限までで記録されること', async () => {
    const now = Date.now()
    await new D1MissionRepository(createDb(env.DB)).addMissing([
      buildMission({
        id: 'capped',
        startsAt: now + 10 * 60_000,
        endsAt: now + 3 * HOUR,
        checkinCode: 'CAP123',
        transportKind: 'capped',
        transportYen: 1000,
      }),
    ])
    const visit = createVisitor()
    const applied = await visit('/missions/capped/apply', postJson())
    const { assignment } = assignmentResultSchema.parse(await applied.json())
    await visit(`/assignments/${assignment.id}/check-in`, postJson({ code: 'CAP123' }))

    const response = await visit(
      `/assignments/${assignment.id}/check-out`,
      postJson({ outcome: 'done', transportClaimYen: 1800 }),
    )

    expect(assignmentResultSchema.parse(await response.json()).assignment.transportYen).toBe(1000)
  })

  describe('現場の報告', () => {
    // 1x1 の PNG
    const PNG =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
    const photo = (kind: 'before' | 'after' | 'issue', spot: number | null) =>
      postJson({ kind, spot, contentType: 'image/png', dataBase64: PNG })

    async function arrive() {
      const now = Date.now()
      await new D1MissionRepository(createDb(env.DB)).addMissing([
        buildMission({
          id: 'report',
          startsAt: now + 10 * 60_000,
          endsAt: now + 3 * HOUR,
          checkinCode: 'REP123',
          checklist: ['床', '窓'],
          photoSpots: ['入口'],
        }),
      ])
      const visit = createVisitor()
      const applied = await visit('/missions/report/apply', postJson())
      const { assignment } = assignmentResultSchema.parse(await applied.json())
      await visit(`/assignments/${assignment.id}/check-in`, postJson({ code: 'REP123' }))
      return { visit, id: assignment.id }
    }

    it('正常系: 作業前後の写真を送り、全項目にチェックして退勤した場合、やり切ったと申告できること', async () => {
      const { visit, id } = await arrive()

      const before = await visit(`/assignments/${id}/photos`, photo('before', 0))
      await visit(`/assignments/${id}/photos`, photo('after', 0))
      const listed = assignmentListSchema.parse(await (await visit('/assignments')).json())
      const done = await visit(
        `/assignments/${id}/check-out`,
        postJson({ outcome: 'done', checked: [0, 1], dirtLevel: 2 }),
      )

      expect(before.status).toBe(201)
      expect(listed.assignments[0]?.photos.map((p) => p.kind)).toEqual(['before', 'after'])
      expect(assignmentResultSchema.parse(await done.json()).assignment).toMatchObject({
        status: 'completed',
        checked: [0, 1],
        dirtLevel: 2,
      })
    })

    it('異常系: 写真もチェックも無いまま、やり切ったと申告した場合、409 になり退勤にならないこと', async () => {
      const { visit, id } = await arrive()

      const response = await visit(`/assignments/${id}/check-out`, postJson({ outcome: 'done' }))

      const listed = assignmentListSchema.parse(await (await visit('/assignments')).json())
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ error: 'CHECKLIST_INCOMPLETE' })
      expect(listed.assignments[0]?.assignment.status).toBe('working')
    })

    it('正常系: 送った写真は本人が同じ中身で取り出せ、ほかの訪問者には 404 になること', async () => {
      const { visit, id } = await arrive()
      const sent = await visit(`/assignments/${id}/photos`, photo('issue', null))
      const { photo: saved } = (await sent.json()) as { photo: { id: string } }

      const mine = await visit(`/assignments/${id}/photos/${saved.id}`)
      const others = await createVisitor()(`/assignments/${id}/photos/${saved.id}`)
      const site = await visit(`/site/photos/${saved.id}`, {
        headers: { 'x-site-key': 'test-site-key' },
      })

      expect(mine.headers.get('content-type')).toBe('image/png')
      expect(mine.headers.get('x-content-type-options')).toBe('nosniff')
      expect(new Uint8Array(await mine.arrayBuffer())).toEqual(
        Uint8Array.from(atob(PNG), (ch) => ch.charCodeAt(0)),
      )
      expect(others.status).toBe(404)
      // 見本の案件の写真は、合言葉を持つ運営が見られる
      expect(site.status).toBe(200)
    })

    it('異常系: 画像でない形式・base64 でない中身を送った場合、400 になること', async () => {
      const { visit, id } = await arrive()

      const html = await visit(
        `/assignments/${id}/photos`,
        postJson({ kind: 'issue', spot: null, contentType: 'text/html', dataBase64: PNG }),
      )
      const broken = await visit(
        `/assignments/${id}/photos`,
        postJson({ kind: 'issue', spot: null, contentType: 'image/png', dataBase64: '%%%' }),
      )

      // 画像と申告していても、中身が画像でなければ受け付けない
      const fake = await visit(
        `/assignments/${id}/photos`,
        postJson({
          kind: 'issue',
          spot: null,
          contentType: 'image/png',
          dataBase64: btoa('<html>'),
        }),
      )
      const others = await createVisitor()(`/assignments/${id}/photos`, photo('issue', null))

      expect(await html.json()).toEqual({ error: 'PHOTO_TYPE_UNSUPPORTED' })
      expect(broken.status).toBe(400)
      expect(await fake.json()).toEqual({ error: 'PHOTO_TYPE_UNSUPPORTED' })
      expect(others.status).toBe(404)
    })

    it('正常系: 同じ場所を撮り直した場合は 1 枚のままで、退勤したあとは送れないこと', async () => {
      const { visit, id } = await arrive()
      await visit(`/assignments/${id}/photos`, photo('before', 0))
      await visit(`/assignments/${id}/photos`, photo('before', 0))
      await visit(`/assignments/${id}/check-out`, postJson({ outcome: 'partial' }))

      const late = await visit(`/assignments/${id}/photos`, photo('after', 0))
      const listed = assignmentListSchema.parse(await (await visit('/assignments')).json())

      expect(late.status).toBe(409)
      expect(listed.assignments[0]?.photos.map((p) => p.kind)).toEqual(['before'])
    })

    it('正常系: 企業（運営）が評価を付けて承認した場合、プロフィールの能力グラフに評価が出ること', async () => {
      const { visit, id } = await arrive()
      await visit(`/assignments/${id}/check-out`, postJson({ outcome: 'partial' }))

      await visit(`/site/assignments/${id}/review`, {
        ...postJson({ decision: 'approve', rating: { speed: 4, care: 5, skill: 3 } }),
        headers: { 'content-type': 'application/json', 'x-site-key': 'test-site-key' },
      })
      const me = workerSchema.parse(await (await visit('/me')).json())

      expect(me.skill).toMatchObject({ speed: 4, care: 5, skill: 3, trust: 5, ratedCount: 1 })
    })

    it('異常系: 1〜5 でない評価を送った場合、400 になること', async () => {
      const { visit, id } = await arrive()
      await visit(`/assignments/${id}/check-out`, postJson({ outcome: 'partial' }))

      const response = await visit(`/site/assignments/${id}/review`, {
        ...postJson({ decision: 'approve', rating: { speed: 6, care: 5, skill: 3 } }),
        headers: { 'content-type': 'application/json', 'x-site-key': 'test-site-key' },
      })

      expect(response.status).toBe(400)
    })
  })

  describe('ワーカーと企業のやり取り', () => {
    const site = (body?: unknown): RequestInit => ({
      ...(body === undefined ? {} : postJson(body)),
      headers: { 'content-type': 'application/json', 'x-site-key': 'test-site-key' },
    })

    it('正常系: ワーカーが送った連絡を運営が読んで返信した場合、未読の数が一覧に出て、開くと消えること', async () => {
      const visit = createVisitor()
      const applied = await visit('/missions/soon/apply', postJson())
      const { assignment } = assignmentResultSchema.parse(await applied.json())

      const sent = await visit(
        `/assignments/${assignment.id}/messages`,
        postJson({ body: '鍵の場所を教えてください' }),
      )
      const listed = siteMissionListSchema.parse(
        await (await visit('/site/missions', site())).json(),
      )
      const crew = listed.missions.flatMap((m) => m.crew)
      await visit(`/site/assignments/${assignment.id}/messages`, site())
      await visit(
        `/site/assignments/${assignment.id}/messages`,
        site({ body: 'フロントでお渡しします' }),
      )
      const mine = assignmentListSchema.parse(await (await visit('/assignments')).json())
      const thread = threadSchema.parse(
        await (await visit(`/assignments/${assignment.id}/messages`)).json(),
      )
      const after = assignmentListSchema.parse(await (await visit('/assignments')).json())

      expect(sent.status).toBe(201)
      expect(crew.find((m) => m.assignment.id === assignment.id)?.unreadCount).toBe(1)
      expect(mine.assignments[0]?.unreadCount).toBe(1)
      expect(thread.messages.map((m) => m.sender)).toEqual(['worker', 'company'])
      expect(after.assignments[0]?.unreadCount).toBe(0)
    })

    it('異常系: ほかの訪問者は、やり取りを読むことも送ることもできないこと', async () => {
      const visit = createVisitor()
      const applied = await visit('/missions/soon/apply', postJson())
      const { assignment } = assignmentResultSchema.parse(await applied.json())
      const other = createVisitor()

      const read = await other(`/assignments/${assignment.id}/messages`)
      const write = await other(`/assignments/${assignment.id}/messages`, postJson({ body: 'x' }))

      const noKey = await visit(`/site/assignments/${assignment.id}/messages`)
      const wrongKey = await visit(`/site/assignments/${assignment.id}/messages`, {
        headers: { 'x-site-key': 'wrong' },
      })
      const asText = await visit(`/assignments/${assignment.id}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: JSON.stringify({ body: 'x' }),
      })

      expect(read.status).toBe(404)
      expect(write.status).toBe(404)
      expect(noKey.status).toBe(404)
      expect(wrongKey.status).toBe(404)
      expect(asText.status).toBe(400)
    })

    it('異常系: 空の連絡・501 文字の連絡・作業中でない想定外の報告は、400 になること', async () => {
      const visit = createVisitor()
      const applied = await visit('/missions/soon/apply', postJson())
      const { assignment } = assignmentResultSchema.parse(await applied.json())
      const post = (body: unknown) =>
        visit(`/assignments/${assignment.id}/messages`, postJson(body))

      expect(await (await post({ body: '   ' })).json()).toEqual({ error: 'MESSAGE_EMPTY' })
      expect(await (await post({ body: 'あ'.repeat(501) })).json()).toEqual({
        error: 'MESSAGE_TOO_LONG',
      })
      expect(
        (await post({ kind: 'irregular', category: 'dirty', body: '汚れがひどい' })).status,
      ).toBe(400)
    })
  })

  describe('運営の管理', () => {
    const admin = (method = 'GET', body?: unknown): RequestInit => ({
      method,
      headers: { 'content-type': 'application/json', 'x-admin-key': 'test-admin-key' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const overview = async (visit: ReturnType<typeof createVisitor>) =>
      adminOverviewSchema.parse(await (await visit('/admin/overview', admin())).json())

    it('正常系: スタミナを没収して本人確認とランクを記録した場合、一覧とワーカーのプロフィールに反映され、記録が残ること', async () => {
      const visit = createVisitor()
      const me = workerSchema.parse(await (await visit('/me')).json())

      const taken = await visit(
        `/admin/workers/${me.id}/stamina`,
        admin('POST', { delta: -30, reason: 'no_show', note: '12/1 の無断欠勤' }),
      )
      const kyc = await visit(`/admin/workers/${me.id}/kyc`, admin('PUT', { status: 'verified' }))
      const rank = await visit(`/admin/workers/${me.id}/rank`, admin('PUT', { rank: 'A' }))
      const after = workerSchema.parse(await (await visit('/me')).json())
      const seen = await overview(visit)

      expect([taken.status, kyc.status, rank.status]).toEqual([200, 200, 200])
      expect(await taken.json()).toEqual({ stamina: 70 })
      expect(after).toMatchObject({ stamina: 70, kycStatus: 'verified', rank: 'A' })
      expect(seen.workerCount).toBe(1)
      expect(seen.workers[0]).toMatchObject({ id: me.id, stamina: 70, kycStatus: 'verified' })
      expect(seen.staminaLogs).toMatchObject([
        { workerName: me.name, delta: -30, reason: 'no_show', note: '12/1 の無断欠勤' },
      ])
    })

    it('境界値: 100 を上回る付与・0 を下回る没収をした場合、スタミナは端に収まること', async () => {
      const visit = createVisitor()
      const me = workerSchema.parse(await (await visit('/me')).json())
      const path = `/admin/workers/${me.id}/stamina`

      const bonus = await visit(path, admin('POST', { delta: 20, reason: 'substitute_bonus' }))
      await visit(path, admin('POST', { delta: -100, reason: 'manual' }))
      const floor = await visit(path, admin('POST', { delta: -100, reason: 'manual' }))

      expect(await bonus.json()).toEqual({ stamina: 100 })
      expect(await floor.json()).toEqual({ stamina: 0 })
    })

    it('正常系: 応募にメモを残した場合、運営の一覧にだけ出て、ワーカーには返らないこと', async () => {
      const visit = createVisitor()
      const applied = await visit('/missions/soon/apply', postJson())
      const { assignment } = assignmentResultSchema.parse(await applied.json())
      await visit(`/assignments/${assignment.id}/messages`, postJson({ body: '遅れます' }))

      const noted = await visit(
        `/admin/assignments/${assignment.id}/note`,
        admin('PUT', { note: '企業に電話で確認中' }),
      )
      const seen = await overview(visit)
      const thread = threadSchema.parse(
        await (await visit(`/admin/assignments/${assignment.id}/messages`, admin())).json(),
      )
      const listed = siteMissionListSchema.parse(
        await (
          await visit('/site/missions', { headers: { 'x-site-key': 'test-site-key' } })
        ).json(),
      )
      const mineText = await (await visit('/assignments')).text()

      expect(noted.status).toBe(200)
      expect(seen.assignments[0]).toMatchObject({
        id: assignment.id,
        status: 'applied',
        adminNote: '企業に電話で確認中',
      })
      expect(seen.statusCounts.applied).toBe(1)
      expect(thread.messages.map((m) => m.body)).toEqual(['遅れます'])
      // 運営が読んでも、企業側の未読は減らない
      expect(listed.missions.flatMap((m) => m.crew)[0]?.unreadCount).toBe(1)
      expect(mineText).not.toContain('企業に電話で確認中')
      expect(JSON.stringify(listed)).not.toContain('企業に電話で確認中')
      expect(JSON.stringify(seen)).not.toContain('checkinCode')
    })

    it('正常系: 見積もり用の CSV を取り出した場合、BOM と見出しの行から始まること', async () => {
      const response = await createVisitor()('/admin/estimates.csv', admin())

      const bytes = new Uint8Array(await response.clone().arrayBuffer())

      expect(response.headers.get('content-type')).toContain('text/csv')
      expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
      expect((await response.text()).replace('\uFEFF', '').split('\r\n')[0]).toContain('広さ(m2)')
    })

    it('正常系: 運営のメモを付けたあとに応募の状態が進んだ場合、メモが残ること', async () => {
      const visit = createVisitor()
      const applied = await visit('/missions/soon/apply', postJson())
      const { assignment } = assignmentResultSchema.parse(await applied.json())
      const repo = new D1AssignmentRepository(createDb(env.DB))
      // メモが付く前に読んだ応募（古い値）で、状態を進める
      const stale = await repo.findById(assignment.id)
      if (!stale) throw new Error('assignment not found')
      await visit(`/admin/assignments/${assignment.id}/note`, admin('PUT', { note: '確認中' }))

      const moved = await repo.transition({ ...stale, status: 'cancelled' }, 'applied')

      expect(moved).toBe(true)
      expect(await repo.findById(assignment.id)).toMatchObject({
        status: 'cancelled',
        adminNote: '確認中',
      })
    })

    it('異常系: 合言葉が無い・違う・企業ページの合言葉の場合、運営の API はどれも開けないこと', async () => {
      const visit = createVisitor()
      const routes: [string, string, unknown?][] = [
        ['GET', '/admin/overview'],
        ['GET', '/admin/estimates.csv'],
        ['GET', '/admin/assignments/x/messages'],
        ['POST', '/admin/workers/x/stamina', { delta: -10, reason: 'manual' }],
        ['PUT', '/admin/workers/x/kyc', { status: 'verified' }],
        ['PUT', '/admin/workers/x/rank', { rank: 'S' }],
        ['PUT', '/admin/assignments/x/note', { note: 'x' }],
      ]
      const keys = [undefined, 'wrong', 'test-site-key']

      const statuses: number[] = []
      for (const [method, path, body] of routes) {
        for (const key of keys) {
          const response = await visit(path, {
            method,
            headers: {
              'content-type': 'application/json',
              ...(key ? { 'x-admin-key': key, 'x-site-key': key } : {}),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          })
          statuses.push(response.status)
        }
      }

      expect(statuses).toEqual(Array(routes.length * keys.length).fill(404))
    })

    it('異常系: 幅を超える・相手がいない操作は受け付けないこと', async () => {
      const visit = createVisitor()
      const me = workerSchema.parse(await (await visit('/me')).json())
      const path = `/admin/workers/${me.id}/stamina`

      const zero = await visit(path, admin('POST', { delta: 0, reason: 'manual' }))
      const tooMuch = await visit(path, admin('POST', { delta: 101, reason: 'manual' }))
      const badReason = await visit(path, admin('POST', { delta: 5, reason: 'gift' }))
      const longNote = await visit(
        path,
        admin('POST', { delta: 5, reason: 'manual', note: 'あ'.repeat(201) }),
      )
      const nobody = await visit(
        '/admin/workers/none/stamina',
        admin('POST', { delta: 5, reason: 'manual' }),
      )
      const badKyc = await visit(`/admin/workers/${me.id}/kyc`, admin('PUT', { status: 'ok' }))
      const noNote = await visit('/admin/assignments/none/note', admin('PUT', { note: 'x' }))
      const after = workerSchema.parse(await (await visit('/me')).json())

      expect([zero.status, tooMuch.status, badReason.status, longNote.status]).toEqual([
        400, 400, 400, 400,
      ])
      expect([nobody.status, badKyc.status, noNote.status]).toEqual([404, 400, 404])
      expect(after.stamina).toBe(100)
    })
  })
})
