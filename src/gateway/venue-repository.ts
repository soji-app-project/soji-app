import { asc, eq } from 'drizzle-orm'
import type { VenueRepository } from '@/domain/repositories'
import type { Venue } from '@/domain/venue'
import type { Db } from '@/infra/db/client'
import { venues } from '@/infra/db/schema'

export class D1VenueRepository implements VenueRepository {
  constructor(private readonly db: Db) {}

  async add(venue: Venue): Promise<void> {
    // 同じ ID の店舗がすでにあれば入れない（見本の店舗を同時に作ろうとしたとき）
    await this.db.insert(venues).values(venue).onConflictDoNothing()
  }

  async findById(id: string): Promise<Venue | null> {
    return (await this.db.select().from(venues).where(eq(venues.id, id)).get()) ?? null
  }

  async listByCompany(companyId: string): Promise<Venue[]> {
    return this.db
      .select()
      .from(venues)
      .where(eq(venues.companyId, companyId))
      .orderBy(asc(venues.createdAt))
  }
}
