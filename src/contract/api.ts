import { z } from 'zod'

// サーバと画面のあいだでやり取りするデータの形（ドメインの型とは分けて持つ）
export const rankSchema = z.enum(['C', 'B', 'A', 'S'])

export const transportKindSchema = z.enum(['none', 'flat', 'capped'])
export type TransportKindDto = z.infer<typeof transportKindSchema>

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
  // 交通費の出し方と額（flat は一律の額、capped は実費の上限）
  transportKind: transportKindSchema,
  transportYen: z.number(),
  // 完了チェックシートの項目と、作業前・作業後の写真を撮る場所
  checklist: z.array(z.string()),
  photoSpots: z.array(z.string()),
  // 清掃する範囲の広さ（平方メートル）
  floorAreaM2: z.number().nullable(),
  // 見本の企業（だれでも入れる）が掲載した案件か
  sharedDemo: z.boolean(),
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

export const ratingSchema = z.object({
  speed: z.number().int().min(1).max(5),
  care: z.number().int().min(1).max(5),
  skill: z.number().int().min(1).max(5),
})
export type RatingDto = z.infer<typeof ratingSchema>

export const photoKindSchema = z.enum(['before', 'after', 'issue'])
export const photoSchema = z.object({
  id: z.string(),
  kind: photoKindSchema,
  spot: z.number().nullable(),
  createdAt: z.number(),
})
export type PhotoDto = z.infer<typeof photoSchema>
export const photoResultSchema = z.object({ photo: photoSchema })
// 画像は base64 で送る（上限はドメインの MAX_PHOTO_BYTES。base64 は 4/3 倍になる）
export const photoBodySchema = z.object({
  kind: photoKindSchema,
  spot: z.number().int().min(0).max(50).nullable(),
  contentType: z.string().max(40),
  dataBase64: z.string().min(1).max(900_000),
})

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
  transportYen: z.number().nullable(),
  // 退勤のときにチェックが入っていた項目の番号
  checked: z.array(z.number()).nullable(),
  dirtLevel: z.number().nullable(),
  rating: ratingSchema.nullable(),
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

export const kycStatusSchema = z.enum(['none', 'pending', 'verified', 'rejected'])
export type KycStatusDto = z.infer<typeof kycStatusSchema>
export const staminaReasonSchema = z.enum(['no_show', 'late_cancel', 'substitute_bonus', 'manual'])
export type StaminaReasonDto = z.infer<typeof staminaReasonSchema>

export const workerSchema = z.object({
  id: z.string(),
  name: z.string(),
  rank: rankSchema,
  completedCount: z.number(),
  pendingCount: z.number(),
  lateCancelCount: z.number(),
  noShowCount: z.number(),
  confirmedRewardYen: z.number(),
  confirmedTransportYen: z.number(),
  // 無断欠勤を防ぐための持ち点と、本人確認の状態
  stamina: z.number(),
  kycStatus: kycStatusSchema,
  // 能力グラフ（各軸 0〜5。まだ材料が無い軸は null）
  skill: z.object({
    speed: z.number().nullable(),
    care: z.number().nullable(),
    skill: z.number().nullable(),
    trust: z.number().nullable(),
    experience: z.number(),
    ratedCount: z.number(),
  }),
})
export type WorkerDto = z.infer<typeof workerSchema>

export const missionSearchQuerySchema = z.object({
  area: z.string().min(1).optional(),
  // 駅名・エリア・住所・店舗名などに含まれる語
  keyword: z.string().trim().min(1).max(60).optional(),
  onlyFavorites: z.enum(['true', 'false']).optional(),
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

export const missionListSchema = z.object({
  missions: z.array(missionSchema),
  // このうち、自分がお気に入りに入れている案件
  favoriteIds: z.array(z.string()),
  // このうち、企業から自分にオファーが届いている案件
  offeredIds: z.array(z.string()),
})
export const favoriteBodySchema = z.object({ favorite: z.boolean() })
export const favoriteResultSchema = z.object({ favorite: z.boolean() })

export const missionDetailSchema = z.object({
  mission: missionSchema,
  myAssignment: assignmentSchema.nullable(),
  blockedBy: applyErrorSchema.nullable(),
  workerRank: rankSchema,
  favorite: z.boolean(),
})
export type MissionDetailDto = z.infer<typeof missionDetailSchema>

export const assignmentWithMissionSchema = z.object({
  assignment: assignmentSchema,
  mission: missionSchema,
  // いま取り消すとどの扱いになるか（取り消せないときは null）
  cancelKindNow: cancelKindSchema.nullable(),
  photos: z.array(photoSchema),
  // 企業からの、まだ読んでいない連絡の数
  unreadCount: z.number(),
})
export type AssignmentWithMissionDto = z.infer<typeof assignmentWithMissionSchema>

export const assignmentListSchema = z.object({ assignments: z.array(assignmentWithMissionSchema) })

export const assignmentResultSchema = z.object({ assignment: assignmentSchema })

// ワーカーと企業のやり取り
export const messageSchema = z.object({
  id: z.string(),
  sender: z.enum(['worker', 'company']),
  kind: z.enum(['chat', 'irregular']),
  category: z.enum(['dirty', 'overtime', 'other']).nullable(),
  body: z.string(),
  photoId: z.string().nullable(),
  createdAt: z.number(),
})
export type MessageDto = z.infer<typeof messageSchema>
export const threadSchema = z.object({ messages: z.array(messageSchema), canSend: z.boolean() })
export type ThreadDto = z.infer<typeof threadSchema>
export const messageResultSchema = z.object({ message: messageSchema })
export const messageBodySchema = z.object({
  kind: z.enum(['chat', 'irregular']).default('chat'),
  category: z.enum(['dirty', 'overtime', 'other']).nullable().default(null),
  // 長さの決まりはドメインで判定する
  body: z.string().max(2000),
  photoId: z.string().max(64).nullable().default(null),
})
export type MessageBody = z.input<typeof messageBodySchema>

export const applyBodySchema = z.object({ revision: z.number().int().min(0).optional() })
export const checkInBodySchema = z.object({ code: z.string().trim().min(1).max(64) })
export const checkOutBodySchema = z.object({
  outcome: workOutcomeSchema,
  // 実費の交通費として申告する額（交通費が「実費・上限あり」の案件だけで使う）
  transportClaimYen: z.number().int().min(0).max(100_000).optional(),
  // チェックを入れた、チェックシートの項目の番号
  checked: z.array(z.number().int().min(0).max(50)).max(50).optional(),
  // 現場の汚れ具合（1: 軽い / 2: ふつう / 3: ひどい）
  dirtLevel: z.number().int().min(1).max(3).nullable().optional(),
})
export const reviewBodySchema = z.object({
  decision: z.enum(['approve', 'partial']),
  // 承認のときに付ける評価（付けなくてもよい）
  rating: ratingSchema.nullable().optional(),
})

export const crewMemberSchema = z.object({
  assignment: assignmentSchema,
  workerName: z.string(),
  workerRank: rankSchema,
  photos: z.array(photoSchema),
  // この企業がお気に入りに登録しているワーカーか
  favoriteWorker: z.boolean(),
  // ワーカーからの、まだ読んでいない連絡の数
  unreadCount: z.number(),
})
export type CrewMemberDto = z.infer<typeof crewMemberSchema>

export const siteMissionSchema = missionSchema.extend({
  checkinCode: z.string(),
  // お気に入りに入れているワーカーの人数
  favoriteCount: z.number(),
  // オファーを出した人数
  offerCount: z.number(),
  crew: z.array(crewMemberSchema),
})
export type SiteMissionDto = z.infer<typeof siteMissionSchema>
export const siteMissionListSchema = z.object({ missions: z.array(siteMissionSchema) })

export const offerResultSchema = z.object({ sent: z.number() })

// 月ごとの請求明細
export const statementQuerySchema = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) })
export const statementSchema = z.object({
  year: z.number(),
  month: z.number(),
  lines: z.array(
    z.object({
      assignmentId: z.string(),
      approvedAt: z.number(),
      missionTitle: z.string(),
      venueName: z.string(),
      workerName: z.string(),
      partial: z.boolean(),
      payYen: z.number(),
      transportYen: z.number(),
      // 報酬 + 交通費
      totalYen: z.number(),
    }),
  ),
  total: z.object({
    count: z.number(),
    payYen: z.number(),
    transportYen: z.number(),
    totalYen: z.number(),
  }),
})
export type StatementDto = z.infer<typeof statementSchema>

export const okSchema = z.object({ ok: z.literal(true) })

// 企業のアカウント（長さの下限の決まりはドメインの PASSWORD_MIN_LENGTH と同じ値。テストで一致を確かめる）
export const PASSWORD_MIN = 10
export const companySchema = z.object({ id: z.string(), name: z.string(), email: z.string() })
export type CompanyDto = z.infer<typeof companySchema>
export const companyResultSchema = z.object({ company: companySchema })
// 見本の企業で入れるか（お試しの公開のあいだだけ true）
export const demoAvailabilitySchema = z.object({ available: z.boolean() })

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
  transportKind: transportKindSchema,
  transportYen: z.number().int().min(0).max(100_000),
  // 1 行が 1 項目（数と長さの決まりはドメインで判定する）
  checklist: z.array(z.string().max(200)).max(100),
  photoSpots: z.array(z.string().max(200)).max(100),
  floorAreaM2: z.number().int().nullable(),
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
  'SEEDED_MISSION',
  'START_TOO_SOON',
  'DURATION_OUT_OF_RANGE',
  'REWARD_BELOW_MINIMUM',
  'CAPACITY_OUT_OF_RANGE',
  'TRANSPORT_OUT_OF_RANGE',
  'DEMO_LIMIT',
  'FLOOR_AREA_OUT_OF_RANGE',
  'CHECKLIST_OUT_OF_RANGE',
  'PHOTO_SPOTS_OUT_OF_RANGE',
  'CHECKLIST_INCOMPLETE',
  'PHOTOS_MISSING',
  'PHOTO_TOO_LARGE',
  'PHOTO_TYPE_UNSUPPORTED',
  'TOO_MANY_PHOTOS',
  'PHOTO_STORAGE_FULL',
  'CHAT_CLOSED',
  'MESSAGE_EMPTY',
  'MESSAGE_TOO_LONG',
  'THREAD_FULL',
  'NO_FAVORITE_WORKERS',
  'FAVORITE_WORKERS_FULL',
  'CHANGED',
  'STAMINA_CHANGE_OUT_OF_RANGE',
  'NOTE_TOO_LONG',
  'INTERNAL',
])
export type ErrorCode = z.infer<typeof errorCodeSchema>
export const errorSchema = z.object({ error: errorCodeSchema })

// ---- 運営の管理画面 ----
export const staminaBodySchema = z.object({
  delta: z.number().int(),
  reason: staminaReasonSchema,
  note: z.string().max(1000).default(''),
})
export type StaminaBody = z.input<typeof staminaBodySchema>
export const kycBodySchema = z.object({ status: kycStatusSchema })
export const rankBodySchema = z.object({ rank: rankSchema })
export const adminNoteBodySchema = z.object({ note: z.string().max(1000) })

export const adminWorkerSchema = z.object({
  id: z.string(),
  name: z.string(),
  rank: rankSchema,
  stamina: z.number(),
  kycStatus: kycStatusSchema,
  createdAt: z.number(),
})
export type AdminWorkerDto = z.infer<typeof adminWorkerSchema>

export const adminAssignmentSchema = z.object({
  id: z.string(),
  missionTitle: z.string(),
  siteName: z.string(),
  startsAt: z.number(),
  workerId: z.string(),
  workerName: z.string(),
  status: assignmentStatusSchema,
  payYen: z.number().nullable(),
  transportYen: z.number().nullable(),
  adminNote: z.string().nullable(),
})
export type AdminAssignmentDto = z.infer<typeof adminAssignmentSchema>

export const adminOverviewSchema = z.object({
  workerCount: z.number(),
  companyCount: z.number(),
  missionCount: z.number(),
  scannedCount: z.number(),
  scanLimit: z.number(),
  statusCounts: z.record(z.string(), z.number()),
  confirmedPayYen: z.number(),
  confirmedTransportYen: z.number(),
  confirmedTotalYen: z.number(),
  workers: z.array(adminWorkerSchema),
  companies: z.array(
    z.object({ id: z.string(), name: z.string(), email: z.string(), createdAt: z.number() }),
  ),
  assignments: z.array(adminAssignmentSchema),
  staminaLogs: z.array(
    z.object({
      id: z.string(),
      workerName: z.string(),
      delta: z.number(),
      reason: staminaReasonSchema,
      note: z.string(),
      createdAt: z.number(),
    }),
  ),
})
export type AdminOverviewDto = z.infer<typeof adminOverviewSchema>

export const staminaResultSchema = z.object({ stamina: z.number() })
