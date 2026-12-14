import type { z } from 'zod'
import {
  assignmentListSchema,
  assignmentResultSchema,
  errorSchema,
  missionDetailSchema,
  missionListSchema,
  siteMissionListSchema,
  workerSchema,
  type ErrorCode,
  type MissionSearchQuery,
  type WorkOutcomeDto,
} from '@/contract/api'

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

const post = (body?: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body ?? {}),
})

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
  apply: (id: string) => request(assignmentResultSchema, `/missions/${seg(id)}/apply`, post()),
  myAssignments: () => request(assignmentListSchema, '/assignments'),
  checkIn: (id: string, code: string) =>
    request(assignmentResultSchema, `/assignments/${seg(id)}/check-in`, post({ code })),
  checkOut: (id: string, outcome: WorkOutcomeDto) =>
    request(assignmentResultSchema, `/assignments/${seg(id)}/check-out`, post({ outcome })),
  cancel: (id: string) => request(assignmentResultSchema, `/assignments/${seg(id)}/cancel`, post()),
  review: (key: string, id: string, decision: 'approve' | 'partial') =>
    request(assignmentResultSchema, `/site/assignments/${seg(id)}/review`, {
      ...post({ decision }),
      headers: { 'content-type': 'application/json', 'x-site-key': key },
    }),
  siteMissions: (key: string) =>
    request(siteMissionListSchema, '/site/missions', { headers: { 'x-site-key': key } }),
}
