import { eq } from 'drizzle-orm'
import { isRank } from '@/domain/rank'
import type { WorkerRepository } from '@/domain/repositories'
import type { Worker } from '@/domain/worker'
import type { Db } from '@/infra/db/client'
import { workers } from '@/infra/db/schema'

export class D1WorkerRepository implements WorkerRepository {
  constructor(private readonly db: Db) {}

  async findById(id: string): Promise<Worker | null> {
    const row = await this.db.select().from(workers).where(eq(workers.id, id)).get()
    if (!row) return null
    if (!isRank(row.rank)) throw new Error(`unknown rank: ${row.rank}`)
    return { ...row, rank: row.rank }
  }

  async save(worker: Worker): Promise<void> {
    const { id: _id, ...rest } = worker
    await this.db
      .insert(workers)
      .values(worker)
      .onConflictDoUpdate({ target: workers.id, set: rest })
  }
}
