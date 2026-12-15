import {
  blob,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

export const workers = sqliteTable('workers', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  rank: text('rank').notNull(),
  stamina: integer('stamina').notNull().default(100),
  kycStatus: text('kyc_status').notNull().default('none'),
  createdAt: integer('created_at').notNull(),
})

export const missions = sqliteTable(
  'missions',
  {
    id: text('id').primaryKey(),
    companyName: text('company_name').notNull(),
    siteName: text('site_name').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    area: text('area').notNull(),
    address: text('address').notNull().default(''),
    nearestStation: text('nearest_station').notNull(),
    walkMinutes: integer('walk_minutes').notNull(),
    lat: real('lat').notNull(),
    lng: real('lng').notNull(),
    rewardYen: integer('reward_yen').notNull(),
    requiredRank: text('required_rank').notNull(),
    startsAt: integer('starts_at').notNull(),
    endsAt: integer('ends_at').notNull(),
    capacity: integer('capacity').notNull(),
    checkinCode: text('checkin_code').notNull(),
    companyId: text('company_id'),
    closedAt: integer('closed_at'),
    revision: integer('revision').notNull().default(0),
    transportKind: text('transport_kind').notNull().default('none'),
    transportYen: integer('transport_yen').notNull().default(0),
    // 文字列の配列を JSON で持つ
    checklistJson: text('checklist_json').notNull().default('[]'),
    photoSpotsJson: text('photo_spots_json').notNull().default('[]'),
    floorAreaM2: integer('floor_area_m2'),
  },
  (t) => [
    index('missions_ends_at_idx').on(t.endsAt),
    index('missions_company_idx').on(t.companyId),
  ],
)

export const companies = sqliteTable(
  'companies',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    passwordSalt: text('password_salt').notNull(),
    failedLogins: integer('failed_logins').notNull().default(0),
    lockedUntil: integer('locked_until'),
    createdAt: integer('created_at').notNull(),
  },
  // 同じメールアドレスでの二重登録を DB でも防ぐ
  (t) => [uniqueIndex('companies_email_uq').on(t.email)],
)

export const companySessions = sqliteTable(
  'company_sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    companyId: text('company_id')
      .notNull()
      .references(() => companies.id),
    expiresAt: integer('expires_at').notNull(),
  },
  (t) => [index('company_sessions_company_idx').on(t.companyId)],
)

export const venues = sqliteTable(
  'venues',
  {
    id: text('id').primaryKey(),
    companyId: text('company_id')
      .notNull()
      .references(() => companies.id),
    name: text('name').notNull(),
    address: text('address').notNull(),
    area: text('area').notNull(),
    nearestStation: text('nearest_station').notNull(),
    walkMinutes: integer('walk_minutes').notNull(),
    lat: real('lat').notNull(),
    lng: real('lng').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('venues_company_idx').on(t.companyId)],
)

export const assignments = sqliteTable(
  'assignments',
  {
    id: text('id').primaryKey(),
    missionId: text('mission_id')
      .notNull()
      .references(() => missions.id),
    workerId: text('worker_id')
      .notNull()
      .references(() => workers.id),
    status: text('status').notNull(),
    appliedAt: integer('applied_at').notNull(),
    checkedInAt: integer('checked_in_at'),
    checkedOutAt: integer('checked_out_at'),
    approvedAt: integer('approved_at'),
    outcome: text('outcome'),
    payYen: integer('pay_yen'),
    transportYen: integer('transport_yen'),
    // 数の配列を JSON で持つ
    checkedJson: text('checked_json'),
    dirtLevel: integer('dirt_level'),
    ratingSpeed: integer('rating_speed'),
    ratingCare: integer('rating_care'),
    ratingSkill: integer('rating_skill'),
    // 運営がトラブルの対応のために残すメモ
    adminNote: text('admin_note'),
    cancelledAt: integer('cancelled_at'),
    cancelKind: text('cancel_kind'),
  },
  (t) => [
    // 同じ案件への二重応募を DB でも防ぐ
    uniqueIndex('assignments_worker_mission_uq').on(t.workerId, t.missionId),
    index('assignments_mission_idx').on(t.missionId),
  ],
)

export const missionFavorites = sqliteTable(
  'mission_favorites',
  {
    workerId: text('worker_id')
      .notNull()
      .references(() => workers.id),
    missionId: text('mission_id')
      .notNull()
      .references(() => missions.id),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workerId, t.missionId] }),
    index('mission_favorites_mission_idx').on(t.missionId),
  ],
)

export const assignmentPhotos = sqliteTable(
  'assignment_photos',
  {
    id: text('id').primaryKey(),
    assignmentId: text('assignment_id')
      .notNull()
      .references(() => assignments.id),
    kind: text('kind').notNull(),
    spot: integer('spot'),
    contentType: text('content_type').notNull(),
    bytes: integer('bytes').notNull(),
    data: blob('data', { mode: 'buffer' }).notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    index('assignment_photos_assignment_idx').on(t.assignmentId),
    // 場所ごとに作業前・作業後は 1 枚ずつ（報告用は spot が NULL なので重ならない）
    uniqueIndex('assignment_photos_spot_uq').on(t.assignmentId, t.kind, t.spot),
  ],
)

export const messages = sqliteTable(
  'messages',
  {
    id: text('id').primaryKey(),
    assignmentId: text('assignment_id')
      .notNull()
      .references(() => assignments.id),
    sender: text('sender').notNull(),
    kind: text('kind').notNull(),
    category: text('category'),
    body: text('body').notNull(),
    photoId: text('photo_id'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('messages_assignment_idx').on(t.assignmentId, t.createdAt)],
)

// やり取りを最後に開いた時刻（応募ごと・立場ごと）
export const messageReads = sqliteTable(
  'message_reads',
  {
    assignmentId: text('assignment_id')
      .notNull()
      .references(() => assignments.id),
    side: text('side').notNull(),
    readAt: integer('read_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.assignmentId, t.side] })],
)

// 企業が「またお願いしたい」と登録したワーカー
export const companyFavoriteWorkers = sqliteTable(
  'company_favorite_workers',
  {
    companyId: text('company_id')
      .notNull()
      .references(() => companies.id),
    workerId: text('worker_id')
      .notNull()
      .references(() => workers.id),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.workerId] })],
)

// 企業がワーカーに出した、案件へのオファー
export const missionOffers = sqliteTable(
  'mission_offers',
  {
    missionId: text('mission_id')
      .notNull()
      .references(() => missions.id),
    workerId: text('worker_id')
      .notNull()
      .references(() => workers.id),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.missionId, t.workerId] }),
    index('mission_offers_worker_idx').on(t.workerId),
  ],
)

// スタミナを増減した記録
export const staminaLogs = sqliteTable(
  'stamina_logs',
  {
    id: text('id').primaryKey(),
    workerId: text('worker_id')
      .notNull()
      .references(() => workers.id),
    delta: integer('delta').notNull(),
    reason: text('reason').notNull(),
    note: text('note').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('stamina_logs_worker_idx').on(t.workerId, t.createdAt)],
)
