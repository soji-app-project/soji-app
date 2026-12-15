import { z } from 'zod'

// サーバと画面のあいだでやり取りするデータの形（ドメインの型とは分けて持つ）
export const rankSchema = z.enum(['C', 'B', 'A', 'S'])

export const missionSchema = z.object({
  id: z.string(),
  companyName: z.string(),
  siteName: z.string(),
  title: z.string(),
  description: z.string(),
  area: z.string(),
  address: z.string(),
  nearestStation: z.string(),
  walkMinutes: z.number(),
  lat: z.number(),
  lng: z.number(),
  rewardYen: z.number(),
  requiredRank: rankSchema,
  startsAt: z.number(),
  endsAt: z.number(),
  capacity: z.number(),
  appliedCount: z.number(),
  // 企業が募集を締め切った時刻（締め切っていなければ null）
  closedAt: z.number().nullable(),
  // 内容の版（応募のときに送り返し、見ていた内容のまま応募することを確かめる）
  revision: z.number(),
})
export type MissionDto = z.infer<typeof missionSchema>

export const assignmentStatusSchema = z.enum([
  'applied',
  'working',
  'completed',
  'approved',
  'cancelled',
  'no_show',
])
export const workOutcomeSchema = z.enum(['done', 'partial'])
export type WorkOutcomeDto = z.infer<typeof workOutcomeSchema>
export const cancelKindSchema = z.enum(['free', 'late'])

export const assignmentSchema = z.object({
  id: z.string(),
  missionId: z.string(),
  status: assignmentStatusSchema,
  appliedAt: z.number(),
  checkedInAt: z.number().nullable(),
  checkedOutAt: z.number().nullable(),
  approvedAt: z.number().nullable(),
  autoApprovalDueAt: z.number().nullable(),
  outcome: workOutcomeSchema.nullable(),
  payYen: z.number().nullable(),
  cancelKind: cancelKindSchema.nullable(),
})
export type AssignmentDto = z.infer<typeof assignmentSchema>

export const applyErrorSchema = z.enum([
  'ALREADY_APPLIED',
  'WITHDRAWN',
  'CLOSED',
  'RANK_TOO_LOW',
  'TIME_OVERLAP',
  'FULL',
])
export type ApplyErrorCode = z.infer<typeof applyErrorSchema>

export const workerSchema = z.object({
  id: z.string(),
  name: z.string(),
  rank: rankSchema,
  completedCount: z.number(),
  pendingCount: z.number(),
  lateCancelCount: z.number(),
  noShowCount: z.number(),
  confirmedRewardYen: z.number(),
})
export type WorkerDto = z.infer<typeof workerSchema>

export const missionSearchQuerySchema = z.object({
  area: z.string().min(1).optional(),
  minRewardYen: z.coerce.number().int().min(0).optional(),
  maxWalkMinutes: z.coerce.number().int().min(0).optional(),
  onlyApplicable: z.enum(['true', 'false']).optional(),
  // 地図の表示範囲「西,南,東,北」
  bbox: z
    .string()
    .regex(/^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){3}$/)
    .optional(),
  // 中心「緯度,経度」と半径（km）。両方そろったときだけ効く
  near: z
    .string()
    .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/)
    .optional(),
  radiusKm: z.coerce.number().positive().max(100).optional(),
})
export type MissionSearchQuery = z.infer<typeof missionSearchQuerySchema>

export const missionListSchema = z.object({ missions: z.array(missionSchema) })

export const missionDetailSchema = z.object({
  mission: missionSchema,
  myAssignment: assignmentSchema.nullable(),
  blockedBy: applyErrorSchema.nullable(),
  workerRank: rankSchema,
})
export type MissionDetailDto = z.infer<typeof missionDetailSchema>

export const assignmentWithMissionSchema = z.object({
  assignment: assignmentSchema,
  mission: missionSchema,
  // いま取り消すとどの扱いになるか（取り消せないときは null）
  cancelKindNow: cancelKindSchema.nullable(),
})
export type AssignmentWithMissionDto = z.infer<typeof assignmentWithMissionSchema>

export const assignmentListSchema = z.object({ assignments: z.array(assignmentWithMissionSchema) })

export const assignmentResultSchema = z.object({ assignment: assignmentSchema })

export const applyBodySchema = z.object({ revision: z.number().int().min(0).optional() })
export const checkInBodySchema = z.object({ code: z.string().trim().min(1).max(64) })
export const checkOutBodySchema = z.object({ outcome: workOutcomeSchema })
export const reviewBodySchema = z.object({ decision: z.enum(['approve', 'partial']) })

export const crewMemberSchema = z.object({
  assignment: assignmentSchema,
  workerName: z.string(),
  workerRank: rankSchema,
})
export type CrewMemberDto = z.infer<typeof crewMemberSchema>

export const siteMissionSchema = missionSchema.extend({
  checkinCode: z.string(),
  crew: z.array(crewMemberSchema),
})
export type SiteMissionDto = z.infer<typeof siteMissionSchema>
export const siteMissionListSchema = z.object({ missions: z.array(siteMissionSchema) })

export const okSchema = z.object({ ok: z.literal(true) })

// 企業のアカウント（長さの下限の決まりはドメインの PASSWORD_MIN_LENGTH と同じ値。テストで一致を確かめる）
export const PASSWORD_MIN = 10
export const companySchema = z.object({ id: z.string(), name: z.string(), email: z.string() })
export type CompanyDto = z.infer<typeof companySchema>
export const companyResultSchema = z.object({ company: companySchema })

export const companyRegisterBodySchema = z.object({
  name: z.string().trim().min(1).max(60),
  email: z.string().trim().email().max(120),
  password: z.string().min(PASSWORD_MIN).max(128),
  // 運営から渡された登録コード
  inviteCode: z.string().trim().min(1).max(128),
})
export type CompanyRegisterBody = z.infer<typeof companyRegisterBodySchema>
export const companyLoginBodySchema = z.object({
  email: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(128),
})

// 店舗
export const venueBodySchema = z.object({
  name: z.string().trim().min(1).max(60),
  address: z.string().trim().min(1).max(120),
  area: z.string().trim().min(1).max(20),
  nearestStation: z.string().trim().min(1).max(30),
  walkMinutes: z.number().int().min(0).max(60),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
})
export type VenueBody = z.infer<typeof venueBodySchema>
export const venueSchema = venueBodySchema.extend({ id: z.string() })
export type VenueDto = z.infer<typeof venueSchema>
export const venueListSchema = z.object({ venues: z.array(venueSchema) })
export const venueResultSchema = z.object({ venue: venueSchema })

// 案件の登録・変更（時間と報酬の決まりはドメインで判定する）
export const missionDraftBodySchema = z.object({
  siteName: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(40),
  description: z.string().trim().min(1).max(600),
  rewardYen: z.number().int().min(1).max(1_000_000),
  requiredRank: rankSchema,
  startsAt: z.number().int(),
  endsAt: z.number().int(),
  capacity: z.number().int().min(1).max(20),
})
export type MissionDraftBody = z.infer<typeof missionDraftBodySchema>
export const missionCreateBodySchema = missionDraftBodySchema.extend({ venueId: z.string().min(1) })
export const missionResultSchema = z.object({ mission: missionSchema })

export const errorCodeSchema = z.enum([
  'NOT_FOUND',
  'BAD_REQUEST',
  'CLOSED',
  'ALREADY_APPLIED',
  'WITHDRAWN',
  'RANK_TOO_LOW',
  'TIME_OVERLAP',
  'FULL',
  'TOO_LATE',
  'INVALID_STATUS',
  'WRONG_CODE',
  'TOO_EARLY',
  'ENDED',
  'UNAUTHORIZED',
  'INVITE_REQUIRED',
  'EMAIL_TAKEN',
  'INVALID_CREDENTIALS',
  'LOCKED',
  'HAS_APPLICANTS',
  'START_TOO_SOON',
  'DURATION_OUT_OF_RANGE',
  'REWARD_BELOW_MINIMUM',
  'CAPACITY_OUT_OF_RANGE',
  'CHANGED',
  'INTERNAL',
])
export type ErrorCode = z.infer<typeof errorCodeSchema>
export const errorSchema = z.object({ error: errorCodeSchema })
