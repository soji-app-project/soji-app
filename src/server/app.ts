import { zValidator } from '@hono/zod-validator'
import { Hono, type MiddlewareHandler } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import {
  checkInBodySchema,
  checkOutBodySchema,
  reviewBodySchema,
  missionSearchQuerySchema,
  type AssignmentWithMissionDto,
  type ErrorCode,
  type MissionDetailDto,
  type MissionDto,
  type SiteMissionDto,
  type WorkerDto,
} from '@/contract/api'
import type { GeoBounds, GeoPoint } from '@/domain/geo'
import type { Worker } from '@/domain/worker'
import { createContainer, type Container } from './container'
import type { Env } from './env'
import { toAssignmentDto, toMissionDto, toSiteMissionDto } from './presenter'

type AppEnv = { Bindings: Env; Variables: { container: Container; worker: Worker } }

const WORKER_COOKIE = 'soji_worker'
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

const STATUS_BY_ERROR: Record<ErrorCode, 400 | 404 | 409 | 500> = {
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
  INTERNAL: 500,
}

export function createApp() {
  const app = new Hono<AppEnv>().basePath('/api')

  const fail = (code: ErrorCode) =>
    new Response(JSON.stringify({ error: code }), {
      status: STATUS_BY_ERROR[code],
      headers: { 'content-type': 'application/json' },
    })

  app.onError((error) => {
    console.error(error)
    return fail('INTERNAL')
  })
  app.notFound(() => fail('NOT_FOUND'))

  app.use('*', async (c, next) => {
    const container = createContainer(c.env)
    c.set('container', container)
    if (c.env.DEMO_MODE === 'true') await container.replenishDemoMissions.execute()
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
    const body: WorkerDto = { id: worker.id, name: worker.name, rank: worker.rank, ...record }
    return c.json(body)
  })

  app.get(
    '/missions',
    zValidator('query', missionSearchQuerySchema, (r) =>
      r.success ? undefined : fail('BAD_REQUEST'),
    ),
    async (c) => {
      const q = c.req.valid('query')
      const found = await c.get('container').searchMissions.execute({
        area: q.area,
        minRewardYen: q.minRewardYen,
        maxWalkMinutes: q.maxWalkMinutes,
        workerRank: q.onlyApplicable === 'true' ? c.get('worker').rank : undefined,
        bounds: q.bbox ? toBounds(numbers(q.bbox)) : undefined,
        near:
          q.near && q.radiusKm !== undefined
            ? { center: toPoint(numbers(q.near)), radiusKm: q.radiusKm }
            : undefined,
      })
      const missions: MissionDto[] = found.map((f) => toMissionDto(f.mission, f.appliedCount))
      return c.json({ missions })
    },
  )

  app.get('/missions/:id', async (c) => {
    const result = await c.get('container').getMissionDetail.execute({
      workerId: c.get('worker').id,
      missionId: c.req.param('id'),
    })
    if (!result.ok) return fail(result.error)
    const { mission, appliedCount, myAssignment, blockedBy } = result.value
    const body: MissionDetailDto = {
      mission: toMissionDto(mission, appliedCount),
      myAssignment: myAssignment ? toAssignmentDto(myAssignment) : null,
      blockedBy,
      workerRank: c.get('worker').rank,
    }
    return c.json(body)
  })

  app.post('/missions/:id/apply', async (c) => {
    const result = await c.get('container').applyToMission.execute({
      workerId: c.get('worker').id,
      missionId: c.req.param('id'),
    })
    if (!result.ok) return fail(result.error)
    return c.json({ assignment: toAssignmentDto(result.value) }, 201)
  })

  app.get('/assignments', async (c) => {
    const mine = await c.get('container').listMyAssignments.execute(c.get('worker').id)
    const assignments: AssignmentWithMissionDto[] = mine.map(
      ({ assignment, mission, appliedCount, cancelKindNow }) => ({
        assignment: toAssignmentDto(assignment),
        mission: toMissionDto(mission, appliedCount),
        cancelKindNow,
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
      })
      if (!result.ok) return fail(result.error)
      return c.json({ assignment: toAssignmentDto(result.value) })
    },
  )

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
    const found = await c.get('container').listSiteMissions.execute()
    const missions: SiteMissionDto[] = found.map(toSiteMissionDto)
    return c.json({ missions })
  })

  // 企業が退勤後の作業を確かめて確定する
  app.post(
    '/site/assignments/:id/review',
    zValidator('json', reviewBodySchema, (r) => (r.success ? undefined : fail('BAD_REQUEST'))),
    async (c) => {
      const result = await c.get('container').reviewAssignment.execute({
        assignmentId: c.req.param('id'),
        decision: c.req.valid('json').decision,
      })
      if (!result.ok) return fail(result.error)
      return c.json({ assignment: toAssignmentDto(result.value) })
    },
  )

  return app
}
