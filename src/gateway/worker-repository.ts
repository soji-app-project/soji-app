import { count, desc, eq, inArray, sql } from 'drizzle-orm'
import { isKycStatus, isStaminaReason, STAMINA_MAX, type KycStatus } from '@/domain/admin'
import { isRank, type Rank } from '@/domain/rank'
import type { StaminaLog, StaminaLogRepository, WorkerRepository } from '@/domain/repositories'
import type { Worker } from '@/domain/worker'
import type { Db } from '@/infra/db/client'
import { staminaLogs, workers } from '@/infra/db/schema'

function toWorker(row: typeof workers.$inferSelect): Worker {
  if (!isRank(row.rank)) throw new Error(`unknown rank: ${row.rank}`)
  if (!isKycStatus(row.kycStatus)) throw new Error(`unknown kyc status: ${row.kycStatus}`)
  return { ...row, rank: row.rank, kycStatus: row.kycStatus }
}

export class D1WorkerRepository implements WorkerRepository {
  constructor(private readonly db: Db) {}

  async findById(id: string): Promise<Worker | null> {
    const row = await this.db.select().from(workers).where(eq(workers.id, id)).get()
    return row ? toWorker(row) : null
  }

  async findByIds(ids: string[]): Promise<Worker[]> {
    // D1 は 1 文の変数の数に上限があるので、ID は分けて引く
    const found: Worker[] = []
    for (let i = 0; i < ids.length; i += 80) {
      const rows = await this.db
        .select()
        .from(workers)
        .where(inArray(workers.id, ids.slice(i, i + 80)))
      found.push(...rows.map(toWorker))
    }
    return found
  }

  async save(worker: Worker): Promise<void> {
    const { id: _id, ...rest } = worker
    await this.db
      .insert(workers)
      .values(worker)
      .onConflictDoUpdate({ target: workers.id, set: rest })
  }

  async listRecent(limit: number): Promise<Worker[]> {
    const rows = await this.db.select().from(workers).orderBy(desc(workers.createdAt)).limit(limit)
    return rows.map(toWorker)
  }

  async count(): Promise<number> {
    const row = await this.db.select({ n: count() }).from(workers).get()
    return row?.n ?? 0
  }

  async changeStamina(log: StaminaLog): Promise<number | null> {
    // ワーカーは消さないので、先にいることを確かめてよい
    if (!(await this.findById(log.workerId))) return null
    // 増減と記録を 1 つのまとまりで実行する（片方だけが残らないように）
    const [rows] = await this.db.batch([
      this.db
        .update(workers)
        .set({
          stamina: sql`max(0, min(${STAMINA_MAX}, ${workers.stamina} + ${log.delta}))`,
        })
        .where(eq(workers.id, log.workerId))
        .returning({ stamina: workers.stamina }),
      this.db.insert(staminaLogs).values(log),
    ])
    return rows[0]?.stamina ?? null
  }

  async setRank(id: string, rank: Rank): Promise<boolean> {
    const rows = await this.db
      .update(workers)
      .set({ rank })
      .where(eq(workers.id, id))
      .returning({ id: workers.id })
    return rows.length > 0
  }

  async setKycStatus(id: string, status: KycStatus): Promise<boolean> {
    const rows = await this.db
      .update(workers)
      .set({ kycStatus: status })
      .where(eq(workers.id, id))
      .returning({ id: workers.id })
    return rows.length > 0
  }
}

function toLog(row: typeof staminaLogs.$inferSelect): StaminaLog {
  if (!isStaminaReason(row.reason)) throw new Error(`unknown stamina reason: ${row.reason}`)
  return { ...row, reason: row.reason }
}

export class D1StaminaLogRepository implements StaminaLogRepository {
  constructor(private readonly db: Db) {}

  async listRecent(limit: number): Promise<StaminaLog[]> {
    const rows = await this.db
      .select()
      .from(staminaLogs)
      .orderBy(desc(staminaLogs.createdAt))
      .limit(limit)
    return rows.map(toLog)
  }
}
