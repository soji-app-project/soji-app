import { zValidator } from '@hono/zod-validator'
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import {
  applyBodySchema,
  companyLoginBodySchema,
  companyRegisterBodySchema,
  favoriteBodySchema,
  messageBodySchema,
  photoBodySchema,
  missionCreateBodySchema,
  missionDraftBodySchema,
  venueBodySchema,
  checkInBodySchema,
  checkOutBodySchema,
  reviewBodySchema,
  statementQuerySchema,
  missionSearchQuerySchema,
  type AssignmentWithMissionDto,
  type ErrorCode,
  type MissionDetailDto,
  type MissionDto,
  type SiteMissionDto,
  type WorkerDto,
  adminNoteBodySchema,
  kycBodySchema,
  rankBodySchema,
  staminaBodySchema,
} from '@/contract/api'
import type { GeoBounds, GeoPoint } from '@/domain/geo'
import type { ChatParty } from '@/application/usecase/chat'
import type { SignedIn } from '@/application/usecase/company-account'
import type { SiteMission } from '@/application/usecase/list-site-missions'
import type { Company } from '@/domain/company'
import type { Photo } from '@/domain/report'
import type { Worker } from '@/domain/worker'
import { createContainer, type Container } from './container'
import type { Env } from './env'
import {
  toAssignmentDto,
  toCompanyDto,
  toAdminOverviewDto,
  toMessageDto,
  toMissionDto,
  toPhotoDto,
  toSiteMissionDto,
  toStatementDto,
  toVenueDto,
} from './presenter'

type AppEnv = {
  Bindings: Env
  Variables: { container: Container; worker: Worker; company: Company }
}

const WORKER_COOKIE = 'soji_worker'
const COMPANY_COOKIE = 'soji_company'
const YEAR_SECONDS = 60 * 60 * 24 * 365
const LOCAL_HOSTS = ['localhost', '127.0.0.1']

// 「西,南,東,北」や「緯度,経度」の文字列を数の並びにする（形は Zod で検査済み）
const numbers = (text: string): number[] => text.split(',').map(Number)

const toBounds = ([west = 0, south = 0, east = 0, north = 0]: number[]): GeoBounds => ({
  west,
  south,
  east,
  north,
})
const toPoint = ([lat = 0, lng = 0]: number[]): GeoPoint => ({ lat, lng })

const STATUS_BY_ERROR: Record<ErrorCode, 400 | 401 | 403 | 404 | 409 | 429 | 500> = {
  NOT_FOUND: 404,
  BAD_REQUEST: 400,
  CLOSED: 409,
  ALREADY_APPLIED: 409,
  WITHDRAWN: 409,
  TIME_OVERLAP: 409,
  TOO_LATE: 409,
  RANK_TOO_LOW: 409,
  FULL: 409,
  INVALID_STATUS: 409,
  WRONG_CODE: 400,
  TOO_EARLY: 409,
  ENDED: 409,
  UNAUTHORIZED: 401,
  INVITE_REQUIRED: 403,
  EMAIL_TAKEN: 409,
  INVALID_CREDENTIALS: 401,
  LOCKED: 429,
  HAS_APPLICANTS: 409,
  SEEDED_MISSION: 409,
  START_TOO_SOON: 400,
  DURATION_OUT_OF_RANGE: 400,
  REWARD_BELOW_MINIMUM: 400,
  CAPACITY_OUT_OF_RANGE: 400,
  TRANSPORT_OUT_OF_RANGE: 400,
  DEMO_LIMIT: 409,
  FLOOR_AREA_OUT_OF_RANGE: 400,
  CHECKLIST_OUT_OF_RANGE: 400,
  PHOTO_SPOTS_OUT_OF_RANGE: 400,
  CHECKLIST_INCOMPLETE: 409,
  PHOTOS_MISSING: 409,
  PHOTO_TOO_LARGE: 400,
  PHOTO_TYPE_UNSUPPORTED: 400,
  TOO_MANY_PHOTOS: 409,
  PHOTO_STORAGE_FULL: 409,
  CHAT_CLOSED: 409,
  MESSAGE_EMPTY: 400,
  MESSAGE_TOO_LONG: 400,
  THREAD_FULL: 409,
  NO_FAVORITE_WORKERS: 409,
  FAVORITE_WORKERS_FULL: 409,
  CHANGED: 409,
  STAMINA_CHANGE_OUT_OF_RANGE: 400,
  NOTE_TOO_LONG: 400,
  INTERNAL: 500,
}

function fromBase64(text: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0))
  } catch {
    return null
  }
}

export function createApp() {
  const app = new Hono<AppEnv>().basePath('/api')

  const fail = (code: ErrorCode) =>
    new Response(JSON.stringify({ error: code }), {
      status: STATUS_BY_ERROR[code],
      headers: { 'content-type': 'application/json' },
    })

  // 写真は、見てよい人にだけ返す。ブラウザに種類を推測させず、ほかの場所に保存もさせない
  const servePhoto = (found: { photo: Photo; data: Uint8Array } | null): Response => {
    if (!found) return fail('NOT_FOUND')
    return new Response(new Uint8Array(found.data), {
      headers: {
        'content-type': found.photo.contentType,
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox",
        'cache-control': 'private, max-age=3600',
      },
    })
  }

  // やり取りを読む・送る（ワーカー・企業・運営で、だれとして扱うかだけが違う）
  const readThread = async (c: Context<AppEnv>, party: ChatParty) => {
    const thread = await c.get('container').readThread.execute(c.req.param('id') ?? '', party)
    if (!thread) return fail('NOT_FOUND')
    return c.json({ messages: thread.messages.map(toMessageDto), canSend: thread.canSend })
  }
  const postMessage = async (c: Context<AppEnv>, party: ChatParty) => {
    // 本文は JSON として送られたものだけを、大きさを限って読む
    if (!c.req.header('content-type')?.startsWith('application/json')) return fail('BAD_REQUEST')
    const raw = await c.req.text()
    if (raw.length > 20_000) return fail('BAD_REQUEST')
    const json = await Promise.resolve(raw)
      .then((text): unknown => JSON.parse(text))
      .catch(() => null)
    const parsed = messageBodySchema.safeParse(json)
    if (!parsed.success) return fail('BAD_REQUEST')
    const result = await c.get('container').postMessage.execute({
      assignmentId: c.req.param('id') ?? '',
      party,
      ...parsed.data,
    })
    if (!result.ok) return fail(result.error)
    return c.json({ message: toMessageDto(result.value) }, 201)
  }
  // 企業・運営の一覧に、ワーカーからの未読の数を添える
  const toSiteList = async (c: Context<AppEnv>, found: SiteMission[]) => {
    const ids = found.flatMap((m) => m.crew.map((member) => member.assignment.id))
    const unread = await c.get('container').countUnread.execute(ids, 'company')
    const missions: SiteMissionDto[] = found.map((m) => toSiteMissionDto(m, unread))
    return c.json({ missions })
  }

  app.onError((error) => {
    console.error(error)
    return fail('INTERNAL')
  })
  app.notFound(() => fail('NOT_FOUND'))

  app.use('*', async (c, next) => {
    const container = createContainer(c.env)
    c.set('container', container)
    if (c.env.DEMO_MODE === 'true') {
      // 見本の案件を補充できなくても、本来の処理は続ける
      try {
        await container.replenishDemoMissions.execute()
      } catch (cause) {
        console.error('見本の案件を補充できなかった', cause)
      }
    }
    await next()
  })

  // 本人確認を入れるまでの仮の識別: 推測できない ID を Cookie に持たせる
  // （お試しワーカーを作るのはワーカー向けのパスだけ。企業ページや存在しないパスでは作らない）
  const identifyWorker: MiddlewareHandler<AppEnv> = async (c, next) => {
    const worker = await c.get('container').ensureWorker.execute(getCookie(c, WORKER_COOKIE))
    setCookie(c, WORKER_COOKIE, worker.id, {
      httpOnly: true,
      secure: new URL(c.req.url).protocol === 'https:',
      sameSite: 'Lax',
      path: '/',
      maxAge: YEAR_SECONDS,
    })
    c.set('worker', worker)
    await next()
  }
  for (const path of ['/me', '/missions', '/missions/*', '/assignments', '/assignments/*']) {
    app.use(path, identifyWorker)
  }

  app.get('/me', async (c) => {
    const worker = c.get('worker')
    const record = await c.get('container').getWorkerProfile.execute(worker.id)
    const body: WorkerDto = {
      id: worker.id,
      name: worker.name,
      rank: worker.rank,
      stamina: worker.stamina,
      kycStatus: worker.kycStatus,
      ...record,
    }
    return c.json(body)
  })

  app.get(
    '/missions',
    zValidator('query', missionSearchQuerySchema, (r) =>
      r.success ? undefined : fail('BAD_REQUEST'),
    ),
    async (c) => {
      const q = c.req.valid('query')
      const filter = {
        area: q.area,
        keyword: q.keyword,
        minRewardYen: q.minRewardYen,
        maxWalkMinutes: q.maxWalkMinutes,
        workerRank: q.onlyApplicable === 'true' ? c.get('worker').rank : undefined,
        bounds: q.bbox ? toBounds(numbers(q.bbox)) : undefined,
        near:
          q.near && q.radiusKm !== undefined
            ? { center: toPoint(numbers(q.near)), radiusKm: q.radiusKm }
            : undefined,
      }
      const found = await c.get('container').searchMissions.execute(filter, {
        workerId: c.get('worker').id,
        onlyFavorites: q.onlyFavorites === 'true',
      })
      const missions: MissionDto[] = found.missions.map((f) =>
        toMissionDto(f.mission, f.appliedCount),
      )
      return c.json({
        missions,
        favoriteIds: found.favoriteIds,
        offeredIds: found.offeredIds,
      })
    },
  )

  app.get('/missions/:id', async (c) => {
    const result = await c.get('container').getMissionDetail.execute({
      workerId: c.get('worker').id,
      missionId: c.req.param('id'),
    })
    if (!result.ok) return fail(result.error)
    const { mission, appliedCount, myAssignment, blockedBy } = result.value
    const favorites = await c.get('container').listFavorites.execute(c.get('worker').id)
    const body: MissionDetailDto = {
      mission: toMissionDto(mission, appliedCount),
      myAssignment: myAssignment ? toAssignmentDto(myAssignment) : null,
      blockedBy,
      workerRank: c.get('worker').rank,
      favorite: favorites.includes(mission.id),
    }
    return c.json(body)
  })

  app.post(
    '/missions/:id/apply',
    zValidator('json', applyBodySchema, (r) => (r.success ? undefined : fail('BAD_REQUEST'))),
    async (c) => {
      const result = await c.get('container').applyToMission.execute({
        workerId: c.get('worker').id,
        missionId: c.req.param('id'),
        revision: c.req.valid('json').revision,
      })
      if (!result.ok) return fail(result.error)
      return c.json({ assignment: toAssignmentDto(result.value) }, 201)
    },
  )

  // 気になる案件に印を付ける・外す
  app.put(
    '/missions/:id/favorite',
    zValidator('json', favoriteBodySchema, (r) => (r.success ? undefined : fail('BAD_REQUEST'))),
    async (c) => {
      const result = await c.get('container').setFavorite.execute({
        workerId: c.get('worker').id,
        missionId: c.req.param('id'),
        favorite: c.req.valid('json').favorite,
      })
      if (!result.ok) return fail(result.error)
      return c.json({ favorite: result.value })
    },
  )

  app.get('/assignments', async (c) => {
    const mine = await c.get('container').listMyAssignments.execute(c.get('worker').id)
    const unread = await c.get('container').countUnread.execute(
      mine.map((item) => item.assignment.id),
      'worker',
    )
    const assignments: AssignmentWithMissionDto[] = mine.map(
      ({ assignment, mission, appliedCount, cancelKindNow, photos }) => ({
        assignment: toAssignmentDto(assignment),
        mission: toMissionDto(mission, appliedCount),
        cancelKindNow,
        photos: photos.map(toPhotoDto),
        unreadCount: unread.get(assignment.id) ?? 0,
      }),
    )
    return c.json({ assignments })
  })

  app.post(
    '/assignments/:id/check-in',
    zValidator('json', checkInBodySchema, (r) => (r.success ? undefined : fail('BAD_REQUEST'))),
    async (c) => {
      const result = await c.get('container').checkIn.execute({
        workerId: c.get('worker').id,
        assignmentId: c.req.param('id'),
        code: c.req.valid('json').code,
      })
      if (!result.ok) return fail(result.error)
      return c.json({ assignment: toAssignmentDto(result.value) })
    },
  )

  app.post(
    '/assignments/:id/check-out',
    zValidator('json', checkOutBodySchema, (r) => (r.success ? undefined : fail('BAD_REQUEST'))),
    async (c) => {
      const result = await c.get('container').checkOut.execute({
        workerId: c.get('worker').id,
        assignmentId: c.req.param('id'),
        outcome: c.req.valid('json').outcome,
        transportClaimYen: c.req.valid('json').transportClaimYen,
        checked: c.req.valid('json').checked,
        dirtLevel: c.req.valid('json').dirtLevel,
      })
      if (!result.ok) return fail(result.error)
      return c.json({ assignment: toAssignmentDto(result.value) })
    },
  )

  // 現場で撮った写真を送る（作業中だけ）
  app.post(
    '/assignments/:id/photos',
    // 大きすぎる本文は、読み込む前に断る
    bodyLimit({ maxSize: 1_000_000, onError: () => fail('PHOTO_TOO_LARGE') }),
    zValidator('json', photoBodySchema, (r) => (r.success ? undefined : fail('BAD_REQUEST'))),
    async (c) => {
      const body = c.req.valid('json')
      const data = fromBase64(body.dataBase64)
      if (!data) return fail('BAD_REQUEST')
      const result = await c.get('container').addPhoto.execute({
        workerId: c.get('worker').id,
        assignmentId: c.req.param('id'),
        kind: body.kind,
        spot: body.spot,
        contentType: body.contentType,
        data,
      })
      if (!result.ok) return fail(result.error)
      return c.json({ photo: toPhotoDto(result.value) }, 201)
    },
  )

  // 自分が撮った写真を見る
  app.get('/assignments/:id/photos/:photoId', async (c) =>
    servePhoto(
      await c.get('container').getPhoto.execute(c.req.param('photoId'), {
        workerId: c.get('worker').id,
      }),
    ),
  )

  app.get('/assignments/:id/messages', (c) => readThread(c, { workerId: c.get('worker').id }))
  app.post('/assignments/:id/messages', (c) => postMessage(c, { workerId: c.get('worker').id }))

  app.post('/assignments/:id/cancel', async (c) => {
    const result = await c.get('container').cancelAssignment.execute({
      workerId: c.get('worker').id,
      assignmentId: c.req.param('id'),
    })
    if (!result.ok) return fail(result.error)
    return c.json({ assignment: toAssignmentDto(result.value) })
  })

  // 企業側: 到着確認コードを返すので、合言葉を持つ人にだけ見せる
  // （合言葉が未設定のときは、手元の開発サーバからの呼び出しだけを通す）
  app.use('/site/*', async (c, next) => {
    const key = c.env.SITE_KEY
    const allowed = key
      ? c.req.header('x-site-key') === key
      : LOCAL_HOSTS.includes(new URL(c.req.url).hostname)
    if (!allowed) return fail('NOT_FOUND')
    await next()
  })

  app.get('/site/missions', async (c) => {
    return toSiteList(c, await c.get('container').listSiteMissions.execute(null))
  })

  app.get('/site/assignments/:id/messages', (c) => readThread(c, { companyId: null }))
  app.post('/site/assignments/:id/messages', (c) => postMessage(c, { companyId: null }))

  app.get('/site/photos/:photoId', async (c) =>
    servePhoto(
      await c.get('container').getPhoto.execute(c.req.param('photoId'), { companyId: null }),
    ),
  )

  // 企業が退勤後の作業を確かめて確定する
  app.post(
    '/site/assignments/:id/review',
    zValidator('json', reviewBodySchema, (r) => (r.success ? undefined : fail('BAD_REQUEST'))),
    async (c) => {
      const result = await c.get('container').reviewAssignment.execute({
        assignmentId: c.req.param('id'),
        decision: c.req.valid('json').decision,
        rating: c.req.valid('json').rating,
        companyId: null,
      })
      if (!result.ok) return fail(result.error)
      return c.json({ assignment: toAssignmentDto(result.value) })
    },
  )

  // ---- 運営の管理画面 ----
  // 企業ページの合言葉とは別の、運営だけが知る合言葉（ADMIN_KEY）で守る
  // （未設定のときは、手元の開発サーバからの呼び出しだけを通す）
  app.use('/admin/*', async (c, next) => {
    const key = c.env.ADMIN_KEY
    const allowed = key
      ? c.req.header('x-admin-key') === key
      : LOCAL_HOSTS.includes(new URL(c.req.url).hostname)
    if (!allowed) return fail('NOT_FOUND')
    await next()
  })
  const invalid = (r: { success: boolean }) => (r.success ? undefined : fail('BAD_REQUEST'))

  app.get('/admin/overview', async (c) =>
    c.json(toAdminOverviewDto(await c.get('container').getAdminOverview.execute())),
  )

  app.post(
    '/admin/workers/:id/stamina',
    zValidator('json', staminaBodySchema, invalid),
    async (c) => {
      const result = await c
        .get('container')
        .changeStamina.execute({ workerId: c.req.param('id'), ...c.req.valid('json') })
      if (!result.ok) return fail(result.error)
      return c.json(result.value)
    },
  )

  app.put('/admin/workers/:id/kyc', zValidator('json', kycBodySchema, invalid), async (c) => {
    const result = await c
      .get('container')
      .updateWorkerStanding.setKycStatus(c.req.param('id'), c.req.valid('json').status)
    return result.ok ? c.json({ ok: true }) : fail(result.error)
  })

  app.put('/admin/workers/:id/rank', zValidator('json', rankBodySchema, invalid), async (c) => {
    const result = await c
      .get('container')
      .updateWorkerStanding.setRank(c.req.param('id'), c.req.valid('json').rank)
    return result.ok ? c.json({ ok: true }) : fail(result.error)
  })

  app.put(
    '/admin/assignments/:id/note',
    zValidator('json', adminNoteBodySchema, invalid),
    async (c) => {
      const result = await c
        .get('container')
        .arbitrate.setNote(c.req.param('id'), c.req.valid('json').note)
      return result.ok ? c.json({ ok: true }) : fail(result.error)
    },
  )

  app.get('/admin/assignments/:id/messages', async (c) => {
    const messages = await c.get('container').arbitrate.readMessages(c.req.param('id'))
    if (!messages) return fail('NOT_FOUND')
    return c.json({ messages: messages.map(toMessageDto), canSend: false })
  })

  app.get('/admin/estimates.csv', async (c) => {
    const csv = await c.get('container').exportEstimates.execute()
    // 表計算ソフトが文字コードを取り違えないよう、先頭に BOM を付ける
    return new Response(`\uFEFF${csv}`, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="soji-estimates.csv"',
        'cache-control': 'no-store',
      },
    })
  })

  // ---- 企業の管理画面 ----
  const isSecure = (url: string): boolean => new URL(url).protocol === 'https:'
  const badRequest = (r: { success: boolean }) => (r.success ? undefined : fail('BAD_REQUEST'))

  const signIn = (c: Context<AppEnv>, signedIn: SignedIn, status: 200 | 201) => {
    setCookie(c, COMPANY_COOKIE, signedIn.token, {
      httpOnly: true,
      secure: isSecure(c.req.url),
      // 管理画面は同じサイトの中からしか呼ばないので、よそのサイトからの要求には付けない
      sameSite: 'Strict',
      path: '/',
      expires: new Date(signedIn.expiresAt),
    })
    return c.json({ company: toCompanyDto(signedIn.company) }, status)
  }

  // よそのサイトに置いたフォームやスクリプトからの操作を断る（Origin が付いていて、このサイトと違うとき）
  app.use('/company/*', async (c, next) => {
    const origin = c.req.header('origin')
    if (c.req.method !== 'GET' && origin && origin !== new URL(c.req.url).origin)
      return fail('UNAUTHORIZED')
    await next()
  })

  // アカウントを作れるのは、運営から登録コードを受け取った企業だけ
  // （コードが未設定のときは、手元の開発サーバからの呼び出しだけを通す。運営の合言葉とは別の値にする）
  app.post(
    '/company/register',
    zValidator('json', companyRegisterBodySchema, badRequest),
    async (c) => {
      const body = c.req.valid('json')
      const code = c.env.COMPANY_INVITE_CODE
      const allowed = code
        ? body.inviteCode === code
        : LOCAL_HOSTS.includes(new URL(c.req.url).hostname)
      if (!allowed) return fail('INVITE_REQUIRED')
      const result = await c.get('container').registerCompany.execute(body)
      if (!result.ok) return fail(result.error)
      return signIn(c, result.value, 201)
    },
  )

  app.post('/company/login', zValidator('json', companyLoginBodySchema, badRequest), async (c) => {
    const result = await c.get('container').loginCompany.execute(c.req.valid('json'))
    if (!result.ok) return fail(result.error)
    return signIn(c, result.value, 200)
  })

  // 見本の企業: お試しの公開のあいだ（DEMO_MODE）だけ、登録なしで管理画面に入れる
  const demoAvailable = (c: Context<AppEnv>): boolean => c.env.DEMO_MODE === 'true'
  app.get('/company/demo', (c) => c.json({ available: demoAvailable(c) }))
  app.post('/company/demo', async (c) => {
    if (!demoAvailable(c)) return fail('NOT_FOUND')
    return signIn(c, await c.get('container').enterDemoCompany.execute(), 200)
  })

  app.post('/company/logout', async (c) => {
    await c.get('container').logoutCompany.execute(getCookie(c, COMPANY_COOKIE))
    deleteCookie(c, COMPANY_COOKIE, { path: '/' })
    return c.json({ ok: true })
  })

  // ここから下の企業向けの API は、ログイン中の企業だけが使える
  const requireCompany: MiddlewareHandler<AppEnv> = async (c, next) => {
    const company = await c
      .get('container')
      .authenticateCompany.execute(getCookie(c, COMPANY_COOKIE))
    if (!company) return fail('UNAUTHORIZED')
    c.set('company', company)
    await next()
  }
  for (const path of [
    '/company/me',
    '/company/venues',
    '/company/missions',
    '/company/missions/*',
    '/company/assignments/*',
    '/company/photos/*',
    '/company/statement',
  ]) {
    app.use(path, requireCompany)
  }

  app.get('/company/me', (c) => c.json({ company: toCompanyDto(c.get('company')) }))

  app.get('/company/venues', async (c) => {
    const found = await c.get('container').listVenues.execute(c.get('company').id)
    return c.json({ venues: found.map(toVenueDto) })
  })

  app.post('/company/venues', zValidator('json', venueBodySchema, badRequest), async (c) => {
    const result = await c
      .get('container')
      .createVenue.execute(c.get('company').id, c.req.valid('json'))
    if (!result.ok) return fail(result.error)
    return c.json({ venue: toVenueDto(result.value) }, 201)
  })

  app.get('/company/missions', async (c) => {
    return toSiteList(c, await c.get('container').listSiteMissions.execute(c.get('company').id))
  })

  app.post(
    '/company/missions',
    zValidator('json', missionCreateBodySchema, badRequest),
    async (c) => {
      const { venueId, ...draft } = c.req.valid('json')
      const result = await c
        .get('container')
        .createMission.execute({ companyId: c.get('company').id, venueId, draft })
      if (!result.ok) return fail(result.error)
      return c.json({ mission: toMissionDto(result.value, 0) }, 201)
    },
  )

  app.put(
    '/company/missions/:id',
    zValidator('json', missionDraftBodySchema, badRequest),
    async (c) => {
      const result = await c.get('container').updateMission.execute({
        companyId: c.get('company').id,
        missionId: c.req.param('id'),
        draft: c.req.valid('json'),
      })
      if (!result.ok) return fail(result.error)
      return c.json({ mission: toMissionDto(result.value, 0) })
    },
  )

  app.post('/company/missions/:id/close', async (c) => {
    const result = await c.get('container').closeMission.execute({
      companyId: c.get('company').id,
      missionId: c.req.param('id'),
    })
    if (!result.ok) return fail(result.error)
    return c.json({ ok: true })
  })

  app.get('/company/assignments/:id/messages', (c) =>
    readThread(c, { companyId: c.get('company').id }),
  )
  app.post('/company/assignments/:id/messages', (c) =>
    postMessage(c, { companyId: c.get('company').id }),
  )

  // 自社の案件に来たワーカーを、お気に入りに登録する・外す
  app.put(
    '/company/assignments/:id/favorite-worker',
    zValidator('json', favoriteBodySchema, badRequest),
    async (c) => {
      const result = await c.get('container').setFavoriteWorker.execute({
        companyId: c.get('company').id,
        assignmentId: c.req.param('id'),
        favorite: c.req.valid('json').favorite,
      })
      if (!result.ok) return fail(result.error)
      return c.json({ favorite: result.value })
    },
  )

  // お気に入りのワーカーの全員に、案件へのオファーを出す
  app.post('/company/missions/:id/offers', async (c) => {
    const result = await c.get('container').sendOffers.execute({
      companyId: c.get('company').id,
      missionId: c.req.param('id'),
    })
    if (!result.ok) return fail(result.error)
    return c.json(result.value)
  })

  // 月ごとの請求明細（month は「2026-12」の形）
  app.get(
    '/company/statement',
    zValidator('query', statementQuerySchema, badRequest),
    async (c) => {
      const [year = 0, month = 0] = c.req.valid('query').month.split('-').map(Number)
      const result = await c
        .get('container')
        .getStatement.execute(c.get('company').id, { year, month })
      if (!result.ok) return fail(result.error)
      return c.json(toStatementDto(result.value))
    },
  )

  app.get('/company/photos/:photoId', async (c) =>
    servePhoto(
      await c.get('container').getPhoto.execute(c.req.param('photoId'), {
        companyId: c.get('company').id,
      }),
    ),
  )

  app.post(
    '/company/assignments/:id/review',
    zValidator('json', reviewBodySchema, badRequest),
    async (c) => {
      const result = await c.get('container').reviewAssignment.execute({
        assignmentId: c.req.param('id'),
        decision: c.req.valid('json').decision,
        rating: c.req.valid('json').rating,
        companyId: c.get('company').id,
      })
      if (!result.ok) return fail(result.error)
      return c.json({ assignment: toAssignmentDto(result.value) })
    },
  )

  return app
}
