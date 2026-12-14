import { asc, eq, gt, inArray } from 'drizzle-orm'
import type { Mission } from '@/domain/mission'
import { isRank } from '@/domain/rank'
import type { MissionRepository } from '@/domain/repositories'
import type { Db } from '@/infra/db/client'
import { missions } from '@/infra/db/schema'

type Row = typeof missions.$inferSelect

function toMission(row: Row): Mission {
  if (!isRank(row.requiredRank)) throw new Error(`unknown rank: ${row.requiredRank}`)
  return { ...row, requiredRank: row.requiredRank }
}

export class D1MissionRepository implements MissionRepository {
  constructor(private readonly db: Db) {}

  async listNotEnded(now: number): Promise<Mission[]> {
    const rows = await this.db
      .select()
      .from(missions)
      .where(gt(missions.endsAt, now))
      .orderBy(asc(missions.startsAt))
    return rows.map(toMission)
  }

  async findById(id: string): Promise<Mission | null> {
    const row = await this.db.select().from(missions).where(eq(missions.id, id)).get()
    return row ? toMission(row) : null
  }

  async findByIds(ids: string[]): Promise<Mission[]> {
    if (ids.length === 0) return []
    const rows = await this.db.select().from(missions).where(inArray(missions.id, ids))
    return rows.map(toMission)
  }

  async addMissing(items: Mission[]): Promise<void> {
    // D1 は 1 文あたりの変数の数に上限があるので 1 件ずつ入れる
    for (const item of items) {
      await this.db.insert(missions).values(item).onConflictDoNothing()
    }
  }
}
