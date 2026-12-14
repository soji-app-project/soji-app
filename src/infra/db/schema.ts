import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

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
  },
  (t) => [index('missions_ends_at_idx').on(t.endsAt)],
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
    cancelledAt: integer('cancelled_at'),
    cancelKind: text('cancel_kind'),
  },
  (t) => [
    // 同じ案件への二重応募を DB でも防ぐ
    uniqueIndex('assignments_worker_mission_uq').on(t.workerId, t.missionId),
    index('assignments_mission_idx').on(t.missionId),
  ],
)
