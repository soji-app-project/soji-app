import type { z } from 'zod'
import {
  assignmentListSchema,
  assignmentResultSchema,
  companyResultSchema,
  demoAvailabilitySchema,
  favoriteResultSchema,
  messageResultSchema,
  missionResultSchema,
  threadSchema,
  photoResultSchema,
  offerResultSchema,
  okSchema,
  statementSchema,
  venueListSchema,
  venueResultSchema,
  errorSchema,
  missionDetailSchema,
  missionListSchema,
  siteMissionListSchema,
  workerSchema,
  type CompanyRegisterBody,
  type ErrorCode,
  type MessageBody,
  type MissionDraftBody,
  type RatingDto,
  type VenueBody,
  type MissionSearchQuery,
  type WorkOutcomeDto,
} from '@/contract/api'

import type { ShrunkImage } from '../lib/image'

export class ApiError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code)
  }
}

async function request<S extends z.ZodType>(
  schema: S,
  path: string,
  init?: RequestInit,
): Promise<z.infer<S>> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, { credentials: 'same-origin', ...init })
  } catch {
    throw new ApiError('INTERNAL')
  }
  const json: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const parsed = errorSchema.safeParse(json)
    throw new ApiError(parsed.success ? parsed.data.error : 'INTERNAL')
  }
  // サーバの返す形が約束と違えばここで止める
  return schema.parse(json)
}

const seg = encodeURIComponent

const send = (method: 'POST' | 'PUT', body?: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body ?? {}),
})
const post = (body?: unknown): RequestInit => send('POST', body)

export const api = {
  me: () => request(workerSchema, '/me'),
  searchMissions: (query: MissionSearchQuery) => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') params.set(key, String(value))
    }
    const qs = params.toString()
    return request(missionListSchema, `/missions${qs ? `?${qs}` : ''}`)
  },
  missionDetail: (id: string) => request(missionDetailSchema, `/missions/${seg(id)}`),
  apply: (id: string, revision: number) =>
    request(assignmentResultSchema, `/missions/${seg(id)}/apply`, post({ revision })),
  myAssignments: () => request(assignmentListSchema, '/assignments'),
  checkIn: (id: string, code: string) =>
    request(assignmentResultSchema, `/assignments/${seg(id)}/check-in`, post({ code })),
  checkOut: (
    id: string,
    outcome: WorkOutcomeDto,
    report: { transportClaimYen?: number; checked?: number[]; dirtLevel?: number | null } = {},
  ) =>
    request(
      assignmentResultSchema,
      `/assignments/${seg(id)}/check-out`,
      post({ outcome, ...report }),
    ),
  addPhoto: (
    id: string,
    body: { kind: 'before' | 'after' | 'issue'; spot: number | null } & ShrunkImage,
  ) => request(photoResultSchema, `/assignments/${seg(id)}/photos`, post(body)),
  thread: (id: string) => request(threadSchema, `/assignments/${seg(id)}/messages`),
  postMessage: (id: string, body: MessageBody) =>
    request(messageResultSchema, `/assignments/${seg(id)}/messages`, post(body)),
  // 企業・運営から見たやり取り（運営は合言葉をヘッダで送る）
  partnerThread: (id: string, siteKey?: string) =>
    request(
      threadSchema,
      `/${siteKey === undefined ? 'company' : 'site'}/assignments/${seg(id)}/messages`,
      siteKey === undefined ? undefined : { headers: { 'x-site-key': siteKey } },
    ),
  partnerPostMessage: (id: string, body: MessageBody, siteKey?: string) =>
    request(
      messageResultSchema,
      `/${siteKey === undefined ? 'company' : 'site'}/assignments/${seg(id)}/messages`,
      siteKey === undefined
        ? post(body)
        : {
            ...post(body),
            headers: { 'content-type': 'application/json', 'x-site-key': siteKey },
          },
    ),
  setFavorite: (id: string, favorite: boolean) =>
    request(favoriteResultSchema, `/missions/${seg(id)}/favorite`, send('PUT', { favorite })),
  cancel: (id: string) => request(assignmentResultSchema, `/assignments/${seg(id)}/cancel`, post()),
  review: (key: string, id: string, decision: 'approve' | 'partial', rating?: RatingDto | null) =>
    request(assignmentResultSchema, `/site/assignments/${seg(id)}/review`, {
      ...post({ decision, rating }),
      headers: { 'content-type': 'application/json', 'x-site-key': key },
    }),
  // 企業の管理画面（ログイン中の印は Cookie で送られる）
  companyMe: () => request(companyResultSchema, '/company/me'),
  companyRegister: (body: CompanyRegisterBody) =>
    request(companyResultSchema, '/company/register', post(body)),
  companyLogin: (email: string, password: string) =>
    request(companyResultSchema, '/company/login', post({ email, password })),
  companyDemoAvailable: () => request(demoAvailabilitySchema, '/company/demo'),
  companyDemoEnter: () => request(companyResultSchema, '/company/demo', post()),
  companyLogout: () => request(okSchema, '/company/logout', post()),
  venues: () => request(venueListSchema, '/company/venues'),
  createVenue: (body: VenueBody) => request(venueResultSchema, '/company/venues', post(body)),
  companyMissions: () => request(siteMissionListSchema, '/company/missions'),
  createMission: (venueId: string, draft: MissionDraftBody) =>
    request(missionResultSchema, '/company/missions', post({ venueId, ...draft })),
  updateMission: (id: string, draft: MissionDraftBody) =>
    request(missionResultSchema, `/company/missions/${seg(id)}`, send('PUT', draft)),
  closeMission: (id: string) => request(okSchema, `/company/missions/${seg(id)}/close`, post()),
  setFavoriteWorker: (assignmentId: string, favorite: boolean) =>
    request(
      favoriteResultSchema,
      `/company/assignments/${seg(assignmentId)}/favorite-worker`,
      send('PUT', { favorite }),
    ),
  sendOffers: (missionId: string) =>
    request(offerResultSchema, `/company/missions/${seg(missionId)}/offers`, post()),
  statement: (month: string) => request(statementSchema, `/company/statement?month=${seg(month)}`),
  companyReview: (id: string, decision: 'approve' | 'partial', rating?: RatingDto | null) =>
    request(
      assignmentResultSchema,
      `/company/assignments/${seg(id)}/review`,
      post({ decision, rating }),
    ),
  siteMissions: (key: string) =>
    request(siteMissionListSchema, '/site/missions', { headers: { 'x-site-key': key } }),
}
