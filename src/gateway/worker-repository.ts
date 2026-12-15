import { eq, inArray } from 'drizzle-orm'
import { isRank } from '@/domain/rank'
import type { WorkerRepository } from '@/domain/repositories'
import type { Worker } from '@/domain/worker'
import type { Db } from '@/infra/db/client'
import { workers } from '@/infra/db/schema'

function toWorker(row: typeof workers.$inferSelect): Worker {
  if (!isRank(row.rank)) throw new Error(`unknown rank: ${row.rank}`)
  return { ...row, rank: row.rank }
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
}
