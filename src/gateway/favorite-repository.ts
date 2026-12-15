import { and, count, eq, inArray } from 'drizzle-orm'
import type { FavoriteRepository } from '@/domain/repositories'
import type { Db } from '@/infra/db/client'
import { missionFavorites } from '@/infra/db/schema'

export class D1FavoriteRepository implements FavoriteRepository {
  constructor(private readonly db: Db) {}

  async add(workerId: string, missionId: string, createdAt: number): Promise<void> {
    await this.db
      .insert(missionFavorites)
      .values({ workerId, missionId, createdAt })
      .onConflictDoNothing()
  }

  async remove(workerId: string, missionId: string): Promise<void> {
    await this.db
      .delete(missionFavorites)
      .where(
        and(eq(missionFavorites.workerId, workerId), eq(missionFavorites.missionId, missionId)),
      )
  }

  async listMissionIds(workerId: string): Promise<string[]> {
    const rows = await this.db
      .select({ missionId: missionFavorites.missionId })
      .from(missionFavorites)
      .where(eq(missionFavorites.workerId, workerId))
    return rows.map((r) => r.missionId)
  }

  async countByMissions(missionIds: string[]): Promise<Map<string, number>> {
    if (missionIds.length === 0) return new Map()
    const rows = await this.db
      .select({ missionId: missionFavorites.missionId, n: count() })
      .from(missionFavorites)
      .where(inArray(missionFavorites.missionId, missionIds))
      .groupBy(missionFavorites.missionId)
    return new Map(rows.map((r) => [r.missionId, r.n]))
  }
}
