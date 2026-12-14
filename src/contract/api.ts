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
  'INTERNAL',
])
export type ErrorCode = z.infer<typeof errorCodeSchema>
export const errorSchema = z.object({ error: errorCodeSchema })
