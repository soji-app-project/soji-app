import { and, asc, eq, gt, inArray, isNull, sql, count } from 'drizzle-orm'
import { isTransportKind, type Mission } from '@/domain/mission'
import { isRank } from '@/domain/rank'
import type { MissionRepository } from '@/domain/repositories'
import type { Db } from '@/infra/db/client'
import { missions } from '@/infra/db/schema'

type Row = typeof missions.$inferSelect

function toMission(row: Row): Mission {
  if (!isRank(row.requiredRank)) throw new Error(`unknown rank: ${row.requiredRank}`)
  if (!isTransportKind(row.transportKind))
    throw new Error(`unknown transport kind: ${row.transportKind}`)
  const { checklistJson, photoSpotsJson, ...rest } = row
  return {
    ...rest,
    requiredRank: row.requiredRank,
    transportKind: row.transportKind,
    checklist: toStrings(checklistJson),
    photoSpots: toStrings(photoSpotsJson),
  }
}

// JSON で持った文字列の配列を読む（形が違えば空として扱う）
function toStrings(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json)
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

function toRow(mission: Mission): typeof missions.$inferInsert {
  const { checklist, photoSpots, ...rest } = mission
  return {
    ...rest,
    checklistJson: JSON.stringify(checklist),
    photoSpotsJson: JSON.stringify(photoSpots),
  }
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
    // D1 は 1 文の変数の数に上限があるので、ID は分けて引く
    const found: Mission[] = []
    for (let i = 0; i < ids.length; i += 80) {
      const rows = await this.db
        .select()
        .from(missions)
        .where(inArray(missions.id, ids.slice(i, i + 80)))
      found.push(...rows.map(toMission))
    }
    return found
  }

  async count(): Promise<number> {
    const row = await this.db.select({ n: count() }).from(missions).get()
    return row?.n ?? 0
  }

  async listByCompany(companyId: string): Promise<Mission[]> {
    const rows = await this.db
      .select()
      .from(missions)
      .where(eq(missions.companyId, companyId))
      .orderBy(asc(missions.startsAt))
    return rows.map(toMission)
  }

  async addMissing(items: Mission[]): Promise<void> {
    // D1 は 1 文あたりの変数の数に上限があるので 1 件ずつ入れる
    for (const item of items) {
      await this.db.insert(missions).values(toRow(item)).onConflictDoNothing()
    }
  }

  async replaceIfNoApplicants(mission: Mission): Promise<boolean> {
    const { id } = mission
    // 応募の有無の確認と置き換えを 1 文で行う。置き換えるのは企業が入力できる項目と版だけ
    // （場所・到着確認コード・締め切りを、先に読んだ値で上書きしない）
    const updated = await this.db
      .update(missions)
      .set({
        siteName: mission.siteName,
        title: mission.title,
        description: mission.description,
        rewardYen: mission.rewardYen,
        requiredRank: mission.requiredRank,
        startsAt: mission.startsAt,
        endsAt: mission.endsAt,
        capacity: mission.capacity,
        transportKind: mission.transportKind,
        transportYen: mission.transportYen,
        checklistJson: JSON.stringify(mission.checklist),
        photoSpotsJson: JSON.stringify(mission.photoSpots),
        floorAreaM2: mission.floorAreaM2,
        revision: mission.revision,
      })
      .where(
        and(
          eq(missions.id, id),
          isNull(missions.closedAt),
          sql`NOT EXISTS (SELECT 1 FROM assignments WHERE mission_id = ${id} AND status <> 'cancelled')`,
        ),
      )
      .returning({ id: missions.id })
    return updated.length > 0
  }

  async close(id: string, closedAt: number): Promise<boolean> {
    const updated = await this.db
      .update(missions)
      .set({ closedAt })
      .where(and(eq(missions.id, id), isNull(missions.closedAt)))
      .returning({ id: missions.id })
    return updated.length > 0
  }
}
