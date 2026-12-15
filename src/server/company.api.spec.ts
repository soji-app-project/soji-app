import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  companyResultSchema,
  missionListSchema,
  missionResultSchema,
  siteMissionListSchema,
  venueResultSchema,
} from '@/contract/api'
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
  inviteCode: 'test-site-key',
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
  beforeEach(async () => {
    await env.DB.batch([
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
})
