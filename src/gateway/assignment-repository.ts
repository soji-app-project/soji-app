import { and, count, eq, inArray, ne, sql, desc } from 'drizzle-orm'
import type { Mission } from '@/domain/mission'
import type { Assignment, AssignmentStatus, CancelKind, WorkOutcome } from '@/domain/assignment'
import type { AddAssignmentResult, AssignmentRepository } from '@/domain/repositories'
import type { Db } from '@/infra/db/client'
import { assignments, missions } from '@/infra/db/schema'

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

// JSON で持った番号の配列を読む（形が違えば空として扱う）
function toNumbers(json: string): number[] {
  try {
    const value: unknown = JSON.parse(json)
    return Array.isArray(value) ? value.filter((v): v is number => typeof v === 'number') : []
  } catch {
    return []
  }
}

function toRowValues(assignment: Assignment): typeof assignments.$inferInsert {
  const { checked, rating, ...rest } = assignment
  return {
    ...rest,
    checkedJson: checked === null ? null : JSON.stringify(checked),
    ratingSpeed: rating?.speed ?? null,
    ratingCare: rating?.care ?? null,
    ratingSkill: rating?.skill ?? null,
  }
}

function toAssignment(row: Row): Assignment {
  const { checkedJson, ratingSpeed, ratingCare, ratingSkill, ...rest } = row
  return {
    ...rest,
    checked: checkedJson === null ? null : toNumbers(checkedJson),
    rating:
      ratingSpeed !== null && ratingCare !== null && ratingSkill !== null
        ? { speed: ratingSpeed, care: ratingCare, skill: ratingSkill }
        : null,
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
    // D1 は 1 文の変数の数に上限があるので、ID は分けて引く
    const found: Assignment[] = []
    for (let i = 0; i < missionIds.length; i += 80) {
      const rows = await this.db
        .select()
        .from(assignments)
        .where(inArray(assignments.missionId, missionIds.slice(i, i + 80)))
      found.push(...rows.map(toAssignment))
    }
    return found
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

  async addIfVacant(
    assignment: Assignment,
    judged: Pick<Mission, 'capacity' | 'revision'>,
  ): Promise<AddAssignmentResult> {
    // 空き・版・締め切りの確認と登録を 1 文で行う（二重応募は一意制約に当たって登録されない）
    // 定員は、いま DB にある値と比べる
    const result = await this.db.run(sql`
      INSERT INTO assignments (id, mission_id, worker_id, status, applied_at)
      SELECT ${assignment.id}, ${assignment.missionId}, ${assignment.workerId},
             ${assignment.status}, ${assignment.appliedAt}
      WHERE (
        SELECT count(*) FROM assignments
        WHERE mission_id = ${assignment.missionId} AND status != 'cancelled'
      ) < (SELECT capacity FROM missions WHERE id = ${assignment.missionId})
      AND EXISTS (
        SELECT 1 FROM missions
        WHERE id = ${assignment.missionId} AND revision = ${judged.revision} AND closed_at IS NULL
      )
      ON CONFLICT DO NOTHING
    `)
    if (result.meta.changes > 0) return 'ADDED'
    const mine = await this.findByWorkerAndMission(assignment.workerId, assignment.missionId)
    if (mine) return 'ALREADY_APPLIED'
    const now = await this.db
      .select({ revision: missions.revision, closedAt: missions.closedAt })
      .from(missions)
      .where(eq(missions.id, assignment.missionId))
      .get()
    if (!now || now.revision !== judged.revision) return 'CHANGED'
    return now.closedAt !== null ? 'CLOSED' : 'FULL'
  }

  async transition(next: Assignment, from: AssignmentStatus): Promise<boolean> {
    // 運営のメモは setAdminNote だけが書く（読んでから保存するまでに付いたメモを消さない）
    const { id, adminNote: _adminNote, ...rest } = toRowValues(next)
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

  async listRecent(limit: number): Promise<Assignment[]> {
    const rows = await this.db
      .select()
      .from(assignments)
      .orderBy(desc(assignments.appliedAt))
      .limit(limit)
    return rows.map(toAssignment)
  }

  async setAdminNote(id: string, note: string | null): Promise<boolean> {
    const rows = await this.db
      .update(assignments)
      .set({ adminNote: note })
      .where(eq(assignments.id, id))
      .returning({ id: assignments.id })
    return rows.length > 0
  }
}
