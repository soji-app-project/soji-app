import {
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
