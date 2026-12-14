import { and, count, eq, inArray, ne, sql } from 'drizzle-orm'
import type { Assignment, AssignmentStatus, CancelKind, WorkOutcome } from '@/domain/assignment'
import type { AddAssignmentResult, AssignmentRepository } from '@/domain/repositories'
import type { Db } from '@/infra/db/client'
import { assignments } from '@/infra/db/schema'

type Row = typeof assignments.$inferSelect

const STATUSES: readonly string[] = [
  'applied',
  'working',
  'completed',
  'approved',
  'cancelled',
  'no_show',
]

// DB の文字列を、決まった値のどれかとして読む（知らない値は止める）
function oneOf<T extends string>(
  value: string | null,
  allowed: readonly string[],
  what: string,
): T {
  if (value === null || !allowed.includes(value)) throw new Error(`unknown ${what}: ${value}`)
  return value as T
}

function toAssignment(row: Row): Assignment {
  return {
    ...row,
    status: oneOf<AssignmentStatus>(row.status, STATUSES, 'status'),
    outcome:
      row.outcome === null ? null : oneOf<WorkOutcome>(row.outcome, ['done', 'partial'], 'outcome'),
    cancelKind:
      row.cancelKind === null
        ? null
        : oneOf<CancelKind>(row.cancelKind, ['free', 'late'], 'cancel kind'),
  }
}

export class D1AssignmentRepository implements AssignmentRepository {
  constructor(private readonly db: Db) {}

  async findById(id: string): Promise<Assignment | null> {
    const row = await this.db.select().from(assignments).where(eq(assignments.id, id)).get()
    return row ? toAssignment(row) : null
  }

  async findByWorker(workerId: string): Promise<Assignment[]> {
    const rows = await this.db.select().from(assignments).where(eq(assignments.workerId, workerId))
    return rows.map(toAssignment)
  }

  async findByWorkerAndMission(workerId: string, missionId: string): Promise<Assignment | null> {
    const row = await this.db
      .select()
      .from(assignments)
      .where(and(eq(assignments.workerId, workerId), eq(assignments.missionId, missionId)))
      .get()
    return row ? toAssignment(row) : null
  }

  async findByMissions(missionIds: string[]): Promise<Assignment[]> {
    if (missionIds.length === 0) return []
    const rows = await this.db
      .select()
      .from(assignments)
      .where(inArray(assignments.missionId, missionIds))
    return rows.map(toAssignment)
  }

  async countByMissions(missionIds: string[]): Promise<Map<string, number>> {
    if (missionIds.length === 0) return new Map()
    const rows = await this.db
      .select({ missionId: assignments.missionId, n: count() })
      .from(assignments)
      .where(and(inArray(assignments.missionId, missionIds), ne(assignments.status, 'cancelled')))
      .groupBy(assignments.missionId)
    return new Map(rows.map((r) => [r.missionId, r.n]))
  }

  async addIfVacant(assignment: Assignment, capacity: number): Promise<AddAssignmentResult> {
    // 空きの確認と登録を 1 文で行う（二重応募は一意制約に当たって登録されない）
    const result = await this.db.run(sql`
      INSERT INTO assignments (id, mission_id, worker_id, status, applied_at)
      SELECT ${assignment.id}, ${assignment.missionId}, ${assignment.workerId},
             ${assignment.status}, ${assignment.appliedAt}
      WHERE (
        SELECT count(*) FROM assignments
        WHERE mission_id = ${assignment.missionId} AND status != 'cancelled'
      ) < ${capacity}
      ON CONFLICT DO NOTHING
    `)
    if (result.meta.changes > 0) return 'ADDED'
    const mine = await this.findByWorkerAndMission(assignment.workerId, assignment.missionId)
    return mine ? 'ALREADY_APPLIED' : 'FULL'
  }

  async transition(next: Assignment, from: AssignmentStatus): Promise<boolean> {
    const { id, ...rest } = next
    const result = await this.db
      .update(assignments)
      .set(rest)
      .where(and(eq(assignments.id, id), eq(assignments.status, from)))
    return result.meta.changes > 0
  }

  async findUnsettled(): Promise<Assignment[]> {
    const rows = await this.db
      .select()
      .from(assignments)
      .where(inArray(assignments.status, ['working', 'completed']))
    return rows.map(toAssignment)
  }
}
