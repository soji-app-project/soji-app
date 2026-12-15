import { and, count, eq, inArray, sql } from 'drizzle-orm'
import type { FavoriteWorkerRepository, OfferRepository } from '@/domain/repositories'
import type { Db } from '@/infra/db/client'
import { companyFavoriteWorkers, missionOffers } from '@/infra/db/schema'

export class D1FavoriteWorkerRepository implements FavoriteWorkerRepository {
  constructor(private readonly db: Db) {}

  async addIfRoom(
    companyId: string,
    workerId: string,
    createdAt: number,
    maxCount: number,
  ): Promise<boolean> {
    // 人数の確認と登録を 1 文で行う
    const result = await this.db.run(sql`
      INSERT INTO company_favorite_workers (company_id, worker_id, created_at)
      SELECT ${companyId}, ${workerId}, ${createdAt}
      WHERE (
        SELECT count(*) FROM company_favorite_workers WHERE company_id = ${companyId}
      ) < ${maxCount}
      ON CONFLICT DO NOTHING
    `)
    if (result.meta.changes > 0) return true
    // 入らなかったのが「すでに登録済み」だからなら、登録できたものとして扱う
    const existing = await this.db
      .select({ workerId: companyFavoriteWorkers.workerId })
      .from(companyFavoriteWorkers)
      .where(
        and(
          eq(companyFavoriteWorkers.companyId, companyId),
          eq(companyFavoriteWorkers.workerId, workerId),
        ),
      )
      .get()
    return existing !== undefined
  }

  async remove(companyId: string, workerId: string): Promise<void> {
    await this.db
      .delete(companyFavoriteWorkers)
      .where(
        and(
          eq(companyFavoriteWorkers.companyId, companyId),
          eq(companyFavoriteWorkers.workerId, workerId),
        ),
      )
  }

  async listWorkerIds(companyId: string): Promise<string[]> {
    const rows = await this.db
      .select({ workerId: companyFavoriteWorkers.workerId })
      .from(companyFavoriteWorkers)
      .where(eq(companyFavoriteWorkers.companyId, companyId))
    return rows.map((r) => r.workerId)
  }
}

export class D1OfferRepository implements OfferRepository {
  constructor(private readonly db: Db) {}

  async addForFavorites(companyId: string, missionId: string, createdAt: number): Promise<number> {
    // 人数に関わらず 1 文で入れる（すでに出した相手は一意の制約に当たって入らない）
    const result = await this.db.run(sql`
      INSERT OR IGNORE INTO mission_offers (mission_id, worker_id, created_at)
      SELECT ${missionId}, worker_id, ${createdAt}
      FROM company_favorite_workers WHERE company_id = ${companyId}
    `)
    return result.meta.changes
  }

  async listMissionIds(workerId: string): Promise<string[]> {
    const rows = await this.db
      .select({ missionId: missionOffers.missionId })
      .from(missionOffers)
      .where(eq(missionOffers.workerId, workerId))
    return rows.map((r) => r.missionId)
  }

  async countByMissions(missionIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>()
    for (let i = 0; i < missionIds.length; i += 80) {
      const rows = await this.db
        .select({ missionId: missionOffers.missionId, n: count() })
        .from(missionOffers)
        .where(inArray(missionOffers.missionId, missionIds.slice(i, i + 80)))
        .groupBy(missionOffers.missionId)
      for (const row of rows) counts.set(row.missionId, row.n)
    }
    return counts
  }
}
