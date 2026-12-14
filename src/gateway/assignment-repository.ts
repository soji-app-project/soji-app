import { and, count, eq, inArray, sql } from 'drizzle-orm'
import type { Assignment, AssignmentStatus } from '@/domain/assignment'
import type { AddAssignmentResult, AssignmentRepository } from '@/domain/repositories'
import type { Db } from '@/infra/db/client'
import { assignments } from '@/infra/db/schema'

type Row = typeof assignments.$inferSelect

const STATUSES: readonly string[] = ['applied', 'working', 'completed', 'approved']

function toAssignment(row: Row): Assignment {
  if (!STATUSES.includes(row.status)) throw new Error(`unknown status: ${row.status}`)
  return { ...row, status: row.status as AssignmentStatus }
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

  async countByMissions(missionIds: string[]): Promise<Map<string, number>> {
    if (missionIds.length === 0) return new Map()
    const rows = await this.db
      .select({ missionId: assignments.missionId, n: count() })
      .from(assignments)
      .where(inArray(assignments.missionId, missionIds))
      .groupBy(assignments.missionId)
    return new Map(rows.map((r) => [r.missionId, r.n]))
  }

  async addIfVacant(assignment: Assignment, capacity: number): Promise<AddAssignmentResult> {
    // 空きの確認と登録を 1 文で行う（二重応募は一意制約に当たって登録されない）
    const result = await this.db.run(sql`
      INSERT INTO assignments (id, mission_id, worker_id, status, applied_at)
      SELECT ${assignment.id}, ${assignment.missionId}, ${assignment.workerId},
             ${assignment.status}, ${assignment.appliedAt}
      WHERE (SELECT count(*) FROM assignments WHERE mission_id = ${assignment.missionId}) < ${capacity}
      ON CONFLICT DO NOTHING
    `)
    if (result.meta.changes > 0) return 'ADDED'
    const mine = await this.findByWorkerAndMission(assignment.workerId, assignment.missionId)
    return mine ? 'ALREADY_APPLIED' : 'FULL'
  }

  async save(assignment: Assignment): Promise<void> {
    const { id: _id, ...rest } = assignment
    await this.db
      .insert(assignments)
      .values(assignment)
      .onConflictDoUpdate({ target: assignments.id, set: rest })
  }
}
