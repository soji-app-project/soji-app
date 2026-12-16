import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  companyResultSchema,
  missionListSchema,
  missionResultSchema,
  siteMissionListSchema,
  statementSchema,
  venueListSchema,
  venueResultSchema,
} from '@/contract/api'
import { PASSWORD_MIN } from '@/contract/api'
import { PASSWORD_MIN_LENGTH } from '@/domain/company'
import { D1MissionRepository } from '@/gateway/mission-repository'
import { createDb } from '@/infra/db/client'
import { createApp } from './app'

const HOUR = 60 * 60_000

// 1 つのブラウザとして Cookie を引き継ぎながら API を呼ぶ（企業とワーカーの Cookie を両方持つ）
function createBrowser() {
  const app = createApp()
  const jar = new Map<string, string>()
  return async (path: string, init?: RequestInit): Promise<Response> => {
    const headers = new Headers(init?.headers)
    if (jar.size > 0) headers.set('cookie', [...jar].map(([k, v]) => `${k}=${v}`).join('; '))
    const response = await app.fetch(
      new Request(`https://soji.test/api${path}`, { ...init, headers }),
      env,
    )
    for (const line of response.headers.getSetCookie()) {
      const [pair = ''] = line.split(';')
      const [name = '', value = ''] = pair.split('=')
      if (value) jar.set(name, value)
      else jar.delete(name)
    }
    return response
  }
}

const json = (method: 'POST' | 'PUT', body: unknown = {}): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

const account = (email: string) => ({
  name: 'テスト清掃',
  email,
  password: 'correct-horse-1',
  inviteCode: 'test-invite-code',
})

const venueBody = {
  name: 'テストホテル',
  address: '東京都新宿区新宿 3-1-1 テストビル 2 階',
  area: '新宿',
  nearestStation: '新宿',
  walkMinutes: 5,
  lat: 35.69,
  lng: 139.7,
}

const draft = () => {
  const startsAt = Date.now() + 3 * HOUR
  return {
    siteName: '本館 2F',
    title: '客室清掃',
    description: '客室の清掃',
    rewardYen: 6000,
    requiredRank: 'C',
    startsAt,
    endsAt: startsAt + 3 * HOUR,
    capacity: 2,
    transportKind: 'none',
    transportYen: 0,
    checklist: [],
    photoSpots: [],
    floorAreaM2: null,
  }
}

// 企業を登録し、店舗と案件を 1 つずつ作る
async function setupCompany(email: string) {
  const browser = createBrowser()
  await browser('/company/register', json('POST', account(email)))
  const venueResponse = await browser('/company/venues', json('POST', venueBody))
  const { venue } = venueResultSchema.parse(await venueResponse.json())
  const created = await browser(
    '/company/missions',
    json('POST', { venueId: venue.id, ...draft() }),
  )
  const { mission } = missionResultSchema.parse(await created.json())
  return { browser, venue, mission }
}

describe('企業向けの API', () => {
  it('正常系: 入力の検査で使うパスワードの長さの下限が、ドメインの決まりと同じ値であること', () => {
    expect(PASSWORD_MIN).toBe(PASSWORD_MIN_LENGTH)
  })

  beforeEach(async () => {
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
      env.DB.prepare('DELETE FROM venues'),
      env.DB.prepare('DELETE FROM company_sessions'),
      env.DB.prepare('DELETE FROM companies'),
    ])
  })

  it('正常系: 登録コードつきで登録した場合、ログインした状態になり、パスワードが DB にそのまま残らないこと', async () => {
    const browser = createBrowser()

    const registered = await browser('/company/register', json('POST', account('a@example.com')))
    const me = await browser('/company/me')

    expect(registered.status).toBe(201)
    expect(companyResultSchema.parse(await me.json()).company.email).toBe('a@example.com')
    const row = await env.DB.prepare('SELECT * FROM companies').first()
    expect(JSON.stringify(row)).not.toContain('correct-horse-1')
  })

  it('異常系: 登録コードが違う場合、403 と INVITE_REQUIRED を返し、企業が作られないこと', async () => {
    const response = await createBrowser()(
      '/company/register',
      json('POST', { ...account('a@example.com'), inviteCode: 'wrong' }),
    )

    expect(response.status).toBe(403)
    const row = await env.DB.prepare('SELECT count(*) AS n FROM companies').first<{ n: number }>()
    expect(row?.n).toBe(0)
  })

  it('異常系: パスワードが 10 文字に満たない場合、400 を返すこと', async () => {
    const response = await createBrowser()(
      '/company/register',
      json('POST', { ...account('a@example.com'), password: 'short-pw1' }),
    )

    expect(response.status).toBe(400)
  })

  it('異常系: ログインしていない場合、企業向けの一覧・登録がすべて 401 になること', async () => {
    const browser = createBrowser()

    const statuses = await Promise.all([
      browser('/company/me'),
      browser('/company/venues'),
      browser('/company/missions'),
      browser('/company/missions', json('POST', { venueId: 'x', ...draft() })),
      browser('/company/missions/x/close', json('POST')),
      browser('/company/assignments/x/review', json('POST', { decision: 'approve' })),
    ])

    expect(statuses.map((r) => r.status)).toEqual([401, 401, 401, 401, 401, 401])
  })

  it('正常系: ログアウトした場合、同じブラウザでも 401 になり、ログインし直すと使えること', async () => {
    const browser = createBrowser()
    await browser('/company/register', json('POST', account('a@example.com')))

    await browser('/company/logout', json('POST'))
    const afterLogout = await browser('/company/me')
    const wrong = await browser(
      '/company/login',
      json('POST', { email: 'a@example.com', password: 'wrong-password' }),
    )
    const login = await browser(
      '/company/login',
      json('POST', { email: 'A@example.com', password: 'correct-horse-1' }),
    )

    expect(afterLogout.status).toBe(401)
    expect(wrong.status).toBe(401)
    expect(login.status).toBe(200)
    expect((await browser('/company/me')).status).toBe(200)
  })

  it('正常系: 掲載した案件が、ワーカーの検索に到着確認コードなしで出て、企業の一覧にはコードつきで出ること', async () => {
    const { browser, mission } = await setupCompany('a@example.com')

    const forWorker = await createBrowser()('/missions')
    const forCompany = await browser('/company/missions')

    const workerText = await forWorker.text()
    expect(missionListSchema.parse(JSON.parse(workerText)).missions.map((m) => m.id)).toContain(
      mission.id,
    )
    expect(workerText).not.toContain('checkinCode')
    const { missions } = siteMissionListSchema.parse(await forCompany.json())
    expect(missions.map((m) => m.id)).toEqual([mission.id])
    expect(missions[0]?.checkinCode).toMatch(/^[0-9A-Z]{6}$/)
  })

  it('異常系: ほかの企業の案件は、一覧に出ず、変更・締め切り・確認のどれも 404 になること', async () => {
    const a = await setupCompany('a@example.com')
    const b = await setupCompany('b@example.com')
    const worker = createBrowser()
    const applied = await worker(`/missions/${a.mission.id}/apply`, json('POST'))
    const { assignment } = (await applied.json()) as { assignment: { id: string } }

    const list = siteMissionListSchema.parse(await (await b.browser('/company/missions')).json())
    const responses = await Promise.all([
      b.browser(`/company/missions/${a.mission.id}`, json('PUT', draft())),
      b.browser(`/company/missions/${a.mission.id}/close`, json('POST')),
      b.browser(
        `/company/assignments/${assignment.id}/review`,
        json('POST', { decision: 'approve' }),
      ),
      b.browser('/company/missions', json('POST', { venueId: a.venue.id, ...draft() })),
    ])

    expect(list.missions.map((m) => m.id)).toEqual([b.mission.id])
    expect(responses.map((r) => r.status)).toEqual([404, 404, 404, 404])
  })

  it('異常系: 応募が入ったあとに内容を変えようとした場合、409 と HAS_APPLICANTS を返し、報酬が変わらないこと', async () => {
    const { browser, mission } = await setupCompany('a@example.com')
    await createBrowser()(`/missions/${mission.id}/apply`, json('POST'))

    const response = await browser(
      `/company/missions/${mission.id}`,
      json('PUT', { ...draft(), rewardYen: 9000 }),
    )

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'HAS_APPLICANTS' })
    const row = await env.DB.prepare('SELECT reward_yen AS yen FROM missions').first<{
      yen: number
    }>()
    expect(row?.yen).toBe(6000)
  })

  it('正常系: 応募が無いうちは内容を変えられ、変えた内容がワーカーの詳細に出ること', async () => {
    const { browser, mission } = await setupCompany('a@example.com')

    const response = await browser(
      `/company/missions/${mission.id}`,
      json('PUT', { ...draft(), rewardYen: 9000 }),
    )
    const detail = await createBrowser()(`/missions/${mission.id}`)

    expect(response.status).toBe(200)
    expect(((await detail.json()) as { mission: { rewardYen: number } }).mission.rewardYen).toBe(
      9000,
    )
  })

  it('正常系: 募集を締め切った場合、ワーカーの応募が 409 と CLOSED になること', async () => {
    const { browser, mission } = await setupCompany('a@example.com')

    const closed = await browser(`/company/missions/${mission.id}/close`, json('POST'))
    const apply = await createBrowser()(`/missions/${mission.id}/apply`, json('POST'))

    expect(closed.status).toBe(200)
    expect(apply.status).toBe(409)
    expect(await apply.json()).toEqual({ error: 'CLOSED' })
  })

  it('異常系: 報酬が時給の下限を下回る案件は、400 と REWARD_BELOW_MINIMUM を返し、掲載されないこと', async () => {
    const { browser, venue } = await setupCompany('a@example.com')

    const response = await browser(
      '/company/missions',
      json('POST', { venueId: venue.id, ...draft(), rewardYen: 1000 }),
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'REWARD_BELOW_MINIMUM' })
    const row = await env.DB.prepare('SELECT count(*) AS n FROM missions').first<{ n: number }>()
    expect(row?.n).toBe(1)
  })

  it('異常系: 運営の合言葉で開く一覧には、企業が掲載した案件のコードが出ないこと', async () => {
    await setupCompany('a@example.com')

    const response = await createBrowser()('/site/missions', {
      headers: { 'x-site-key': 'test-site-key' },
    })

    expect(siteMissionListSchema.parse(await response.json()).missions).toEqual([])
  })

  it('異常系: 見ていたあとに企業が内容を変えた案件に、古い版のまま応募した場合、409 と CHANGED を返し、応募が残らないこと', async () => {
    const { browser, mission } = await setupCompany('a@example.com')
    await browser(`/company/missions/${mission.id}`, json('PUT', { ...draft(), rewardYen: 9000 }))

    const stale = await createBrowser()(
      `/missions/${mission.id}/apply`,
      json('POST', { revision: mission.revision }),
    )
    const fresh = await createBrowser()(
      `/missions/${mission.id}/apply`,
      json('POST', { revision: mission.revision + 1 }),
    )

    expect(stale.status).toBe(409)
    expect(await stale.json()).toEqual({ error: 'CHANGED' })
    expect(fresh.status).toBe(201)
    const row = await env.DB.prepare('SELECT count(*) AS n FROM assignments').first<{ n: number }>()
    expect(row?.n).toBe(1)
  })

  it('異常系: 応募がある案件は、DB の置き換えの文そのものが内容を変えないこと（取り消した応募だけなら変えられること）', async () => {
    const { mission } = await setupCompany('a@example.com')
    const repository = new D1MissionRepository(createDb(env.DB))
    const worker = createBrowser()
    const applied = await worker(`/missions/${mission.id}/apply`, json('POST'))
    const { assignment } = (await applied.json()) as { assignment: { id: string } }
    const current = await repository.findById(mission.id)
    if (!current) throw new Error('mission not found')

    const whileApplied = await repository.replaceIfNoApplicants({ ...current, rewardYen: 9000 })
    await worker(`/assignments/${assignment.id}/cancel`, json('POST'))
    const afterCancel = await repository.replaceIfNoApplicants({ ...current, rewardYen: 9500 })

    expect(whileApplied).toBe(false)
    expect(afterCancel).toBe(true)
    expect((await repository.findById(mission.id))?.rewardYen).toBe(9500)
  })

  it('異常系: 締め切った案件は、先に読んだ内容で置き換えようとしても締め切りが消えないこと', async () => {
    const { browser, mission } = await setupCompany('a@example.com')
    const repository = new D1MissionRepository(createDb(env.DB))
    const before = await repository.findById(mission.id)
    if (!before) throw new Error('mission not found')
    await browser(`/company/missions/${mission.id}/close`, json('POST'))

    const replaced = await repository.replaceIfNoApplicants({ ...before, rewardYen: 9000 })

    expect(replaced).toBe(false)
    expect((await repository.findById(mission.id))?.closedAt).not.toBeNull()
  })

  it('異常系: 運営の合言葉では、企業が掲載した案件の応募を確定できないこと', async () => {
    const { mission } = await setupCompany('a@example.com')
    const applied = await createBrowser()(`/missions/${mission.id}/apply`, json('POST'))
    const { assignment } = (await applied.json()) as { assignment: { id: string } }

    const response = await createBrowser()(`/site/assignments/${assignment.id}/review`, {
      ...json('POST', { decision: 'approve' }),
      headers: { 'content-type': 'application/json', 'x-site-key': 'test-site-key' },
    })

    expect(response.status).toBe(404)
  })

  it('異常系: 店舗の一覧に、ほかの企業の店舗が出ないこと', async () => {
    const a = await setupCompany('a@example.com')
    const b = await setupCompany('b@example.com')

    const response = await b.browser('/company/venues')

    const { venues } = (await response.json()) as { venues: { id: string }[] }
    expect(venues.map((v) => v.id)).toEqual([b.venue.id])
    expect(venues.map((v) => v.id)).not.toContain(a.venue.id)
  })

  it('異常系: 運営の合言葉を登録コードとして使った場合と、登録コードが未設定の本番の場合、403 になること', async () => {
    const withSiteKey = await createBrowser()(
      '/company/register',
      json('POST', { ...account('a@example.com'), inviteCode: 'test-site-key' }),
    )
    const unset = await createApp().fetch(
      new Request('https://soji.example/api/company/register', {
        ...json('POST', account('b@example.com')),
      }),
      { ...env, COMPANY_INVITE_CODE: undefined },
    )

    expect(withSiteKey.status).toBe(403)
    expect(unset.status).toBe(403)
  })

  it('異常系: 5 回続けて間違えた場合、正しいパスワードでも 429 と LOCKED を返すこと', async () => {
    const browser = createBrowser()
    await browser('/company/register', json('POST', account('a@example.com')))
    for (let i = 0; i < 5; i += 1) {
      await browser(
        '/company/login',
        json('POST', { email: 'a@example.com', password: 'wrong-pw' }),
      )
    }

    const response = await browser(
      '/company/login',
      json('POST', { email: 'a@example.com', password: 'correct-horse-1' }),
    )

    expect(response.status).toBe(429)
    expect(await response.json()).toEqual({ error: 'LOCKED' })
  })

  it('正常系: ログイン中の印の Cookie に HttpOnly・Secure・SameSite=Strict が付くこと', async () => {
    const response = await createApp().fetch(
      new Request('https://soji.test/api/company/register', json('POST', account('a@example.com'))),
      env,
    )

    const cookie = response.headers.getSetCookie().find((c) => c.startsWith('soji_company=')) ?? ''
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('Secure')
    expect(cookie).toContain('SameSite=Strict')
  })

  it('異常系: よそのサイトの Origin が付いた操作は 401 になり、締め切られないこと', async () => {
    const { browser, mission } = await setupCompany('a@example.com')

    const response = await browser(`/company/missions/${mission.id}/close`, {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
    })

    expect(response.status).toBe(401)
    const row = await env.DB.prepare('SELECT closed_at AS c FROM missions').first<{ c: unknown }>()
    expect(row?.c).toBeNull()
  })

  it('正常系: お試しの公開のあいだは、登録なしで見本の企業として入り、店舗が 1 つ用意されていること', async () => {
    const app = createApp()
    const demoEnv = { ...env, DEMO_MODE: 'true' }
    const call = (path: string, init?: RequestInit) =>
      app.fetch(new Request(`https://soji.test/api${path}`, init), demoEnv)

    const available = await call('/company/demo')
    const entered = await call('/company/demo', json('POST'))
    const cookie = (entered.headers.getSetCookie()[0] ?? '').split(';')[0] ?? ''
    const venues = await call('/company/venues', { headers: { cookie } })

    expect(await available.json()).toEqual({ available: true })
    expect(companyResultSchema.parse(await entered.json()).company.name).toContain('見本')
    expect(venueListSchema.parse(await venues.json()).venues).toHaveLength(1)
  })

  it('正常系: お試しの公開のあいだ、補充された見本の案件が、見本の企業の管理画面に到着確認コードつきで並ぶこと', async () => {
    const app = createApp()
    const demoEnv = { ...env, DEMO_MODE: 'true' }
    const call = (path: string, init?: RequestInit) =>
      app.fetch(new Request(`https://soji.test/api${path}`, init), demoEnv)
    const entered = await call('/company/demo', json('POST'))
    const cookie = (entered.headers.getSetCookie()[0] ?? '').split(';')[0] ?? ''

    const mine = siteMissionListSchema.parse(
      await (await call('/company/missions', { headers: { cookie } })).json(),
    )
    const workerText = await (await call('/missions')).text()

    expect(mine.missions.length).toBeGreaterThan(1)
    expect(mine.missions.every((m) => m.id.startsWith('demo-'))).toBe(true)
    expect(mine.missions.every((m) => m.checkinCode.length > 0)).toBe(true)
    // ワーカー向けの一覧には同じ案件が出るが、到着確認コードは出ない
    const forWorker = missionListSchema.parse(JSON.parse(workerText)).missions
    expect(forWorker.map((m) => m.id).sort()).toEqual(mine.missions.map((m) => m.id).sort())
    expect(workerText).not.toContain('checkinCode')
    for (const m of mine.missions) expect(workerText).not.toContain(m.checkinCode)
  })

  it('異常系: 補充された見本の案件は、見本の企業に入った人でも締め切れないこと', async () => {
    const app = createApp()
    const demoEnv = { ...env, DEMO_MODE: 'true' }
    const call = (path: string, init?: RequestInit) =>
      app.fetch(new Request(`https://soji.test/api${path}`, init), demoEnv)
    const entered = await call('/company/demo', json('POST'))
    const cookie = (entered.headers.getSetCookie()[0] ?? '').split(';')[0] ?? ''
    const mine = siteMissionListSchema.parse(
      await (await call('/company/missions', { headers: { cookie } })).json(),
    )
    const target = mine.missions[0]
    if (!target) throw new Error('見本の案件が補充されていない')

    const closed = await call(`/company/missions/${target.id}/close`, {
      ...json('POST'),
      headers: { ...json('POST').headers, cookie },
    })

    expect(closed.status).toBe(409)
    expect(await closed.json()).toEqual({ error: 'SEEDED_MISSION' })
  })

  it('異常系: お試しの公開でない場合、見本の企業として入れないこと', async () => {
    const browser = createBrowser()

    const available = await browser('/company/demo')
    const entered = await browser('/company/demo', json('POST'))

    expect(await available.json()).toEqual({ available: false })
    expect(entered.status).toBe(404)
  })

  it('異常系: 見本の企業からは、登録した企業の案件が見えず、変更も店舗の登録もできないこと', async () => {
    const { mission } = await setupCompany('real@example.com')
    const app = createApp()
    const demoEnv = { ...env, DEMO_MODE: 'true' }
    const entered = await app.fetch(
      new Request('https://soji.test/api/company/demo', json('POST')),
      demoEnv,
    )
    const cookie = (entered.headers.getSetCookie()[0] ?? '').split(';')[0] ?? ''
    const call = (path: string, init: RequestInit = {}) =>
      app.fetch(
        new Request(`https://soji.test/api${path}`, {
          ...init,
          headers: { ...(init.headers as Record<string, string>), cookie },
        }),
        demoEnv,
      )

    const list = await call('/company/missions')
    const update = await call(`/company/missions/${mission.id}`, json('PUT', draft()))
    const close = await call(`/company/missions/${mission.id}/close`, json('POST'))
    const venue = await call('/company/venues', json('POST', venueBody))

    const ids = siteMissionListSchema.parse(await list.json()).missions.map((m) => m.id)
    expect(ids).not.toContain(mission.id)
    expect(update.status).toBe(404)
    expect(close.status).toBe(404)
    expect(await venue.json()).toEqual({ error: 'DEMO_LIMIT' })
  })

  it('異常系: お試しの公開を終えたあとは、見本の企業のログインの印が残っていても 401 になること', async () => {
    const app = createApp()
    const entered = await app.fetch(
      new Request('https://soji.test/api/company/demo', json('POST')),
      { ...env, DEMO_MODE: 'true' },
    )
    const cookie = (entered.headers.getSetCookie()[0] ?? '').split(';')[0] ?? ''

    const after = await app.fetch(
      new Request('https://soji.test/api/company/venues', { headers: { cookie } }),
      env,
    )

    expect(after.status).toBe(401)
  })

  it('異常系: よそのサイトから見本の企業に入ろうとした場合、401 になること', async () => {
    const response = await createApp().fetch(
      new Request('https://soji.test/api/company/demo', {
        ...json('POST'),
        headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      }),
      { ...env, DEMO_MODE: 'true' },
    )

    expect(response.status).toBe(401)
  })

  it('異常系: 企業の案件で撮った写真は、掲載した企業だけが見られ、ほかの企業と運営には 404 になること', async () => {
    const PNG =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
    const owner = await setupCompany('owner@example.com')
    const other = await setupCompany('other@example.com')
    // 開始 30 分前から到着できるよう、開始を近づけてから応募する
    await env.DB.prepare('UPDATE missions SET starts_at = ?, ends_at = ? WHERE id = ?')
      .bind(Date.now() + 10 * 60_000, Date.now() + 3 * HOUR, owner.mission.id)
      .run()
    const worker = createBrowser()
    const applied = await worker(`/missions/${owner.mission.id}/apply`, json('POST'))
    const { assignment } = (await applied.json()) as { assignment: { id: string } }
    const mine = await owner.browser('/company/missions')
    const code = siteMissionListSchema.parse(await mine.json()).missions[0]?.checkinCode
    await worker(`/assignments/${assignment.id}/check-in`, json('POST', { code }))
    const sent = await worker(
      `/assignments/${assignment.id}/photos`,
      json('POST', { kind: 'issue', spot: null, contentType: 'image/png', dataBase64: PNG }),
    )
    const { photo } = (await sent.json()) as { photo: { id: string } }

    const byOwner = await owner.browser(`/company/photos/${photo.id}`)
    const byOther = await other.browser(`/company/photos/${photo.id}`)
    const bySite = await worker(`/site/photos/${photo.id}`, {
      headers: { 'x-site-key': 'test-site-key' },
    })
    const anonymous = await createBrowser()(`/company/photos/${photo.id}`)

    expect(sent.status).toBe(201)
    expect(byOwner.status).toBe(200)
    expect(byOther.status).toBe(404)
    expect(bySite.status).toBe(404)
    expect(anonymous.status).toBe(401)
  })

  it('異常系: 企業の案件のやり取りは、ログインなし・ほかの企業・運営・よそのサイトからは読み書きできないこと', async () => {
    const owner = await setupCompany('owner@example.com')
    const other = await setupCompany('other@example.com')
    const worker = createBrowser()
    const applied = await worker(`/missions/${owner.mission.id}/apply`, json('POST'))
    const { assignment } = (await applied.json()) as { assignment: { id: string } }
    const path = `/company/assignments/${assignment.id}/messages`
    await worker(`/assignments/${assignment.id}/messages`, json('POST', { body: '質問です' }))

    const byOwner = await owner.browser(path)
    const reply = await owner.browser(path, json('POST', { body: 'お答えします' }))
    const anonymous = await createBrowser()(path)
    const readByOther = await other.browser(path)
    const writeByOther = await other.browser(path, json('POST', { body: '割り込み' }))
    const bySite = await worker(`/site/assignments/${assignment.id}/messages`, {
      headers: { 'x-site-key': 'test-site-key' },
    })
    const crossSite = await owner.browser(path, {
      ...json('POST', { body: 'よそから' }),
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
    })
    const after = (await (await owner.browser(path)).json()) as { messages: unknown[] }

    expect(byOwner.status).toBe(200)
    expect(reply.status).toBe(201)
    expect(anonymous.status).toBe(401)
    expect(readByOther.status).toBe(404)
    expect(writeByOther.status).toBe(404)
    expect(bySite.status).toBe(404)
    expect(crossSite.status).toBe(401)
    expect(after.messages).toHaveLength(2)
  })

  it('正常系: 応募したワーカーをお気に入りに登録してオファーを出した場合、そのワーカーの検索にオファーの印が付くこと', async () => {
    const { browser, venue, mission } = await setupCompany('owner@example.com')
    const worker = createBrowser()
    const applied = await worker(`/missions/${mission.id}/apply`, json('POST'))
    const { assignment } = (await applied.json()) as { assignment: { id: string } }
    const second = await browser(
      '/company/missions',
      json('POST', { venueId: venue.id, ...draft() }),
    )
    const { mission: next } = missionResultSchema.parse(await second.json())

    const empty = await browser(`/company/missions/${next.id}/offers`, json('POST'))
    const marked = await browser(
      `/company/assignments/${assignment.id}/favorite-worker`,
      json('PUT', { favorite: true }),
    )
    const sent = await browser(`/company/missions/${next.id}/offers`, json('POST'))
    const mine = siteMissionListSchema.parse(await (await browser('/company/missions')).json())
    const search = missionListSchema.parse(await (await worker('/missions')).json())
    const stranger = missionListSchema.parse(await (await createBrowser()('/missions')).json())

    expect(await empty.json()).toEqual({ error: 'NO_FAVORITE_WORKERS' })
    expect(marked.status).toBe(200)
    expect(await sent.json()).toEqual({ sent: 1 })
    expect(mine.missions.find((m) => m.id === mission.id)?.crew[0]?.favoriteWorker).toBe(true)
    expect(mine.missions.find((m) => m.id === next.id)?.offerCount).toBe(1)
    expect(search.offeredIds).toEqual([next.id])
    expect(stranger.offeredIds).toEqual([])
  })

  it('異常系: ほかの企業の応募をお気に入りに登録しようとした場合・ほかの企業の案件にオファーを出そうとした場合、404 になること', async () => {
    const owner = await setupCompany('owner@example.com')
    const other = await setupCompany('other@example.com')
    const worker = createBrowser()
    const applied = await worker(`/missions/${owner.mission.id}/apply`, json('POST'))
    const { assignment } = (await applied.json()) as { assignment: { id: string } }

    const mark = await other.browser(
      `/company/assignments/${assignment.id}/favorite-worker`,
      json('PUT', { favorite: true }),
    )
    const offer = await other.browser(`/company/missions/${owner.mission.id}/offers`, json('POST'))

    expect(mark.status).toBe(404)
    expect(offer.status).toBe(404)
  })

  it('正常系: 請求明細は月を指定して取れ、確定した支払いが無い月は 0 件であること', async () => {
    const { browser } = await setupCompany('owner@example.com')

    const now = new Date(Date.now() + 9 * 60 * 60_000)
    const thisMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
    const ok = await browser(`/company/statement?month=${thisMonth}`)
    const future = await browser('/company/statement?month=2099-01')
    const bad = await browser('/company/statement?month=2026-13')
    const malformed = await browser('/company/statement?month=december')
    const anonymous = await createBrowser()('/company/statement?month=2026-12')

    expect(statementSchema.parse(await ok.json())).toMatchObject({
      year: now.getUTCFullYear(),
      month: now.getUTCMonth() + 1,
      lines: [],
      total: { count: 0, totalYen: 0 },
    })
    expect(bad.status).toBe(400)
    expect(future.status).toBe(400)
    expect(malformed.status).toBe(400)
    expect(anonymous.status).toBe(401)
  })
})
