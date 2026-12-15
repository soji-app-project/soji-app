import { and, count, desc, eq, isNull } from 'drizzle-orm'
import type { Company, CompanySession } from '@/domain/company'
import type { CompanyRepository, CompanySessionRepository } from '@/domain/repositories'
import type { Db } from '@/infra/db/client'
import { companies, companySessions } from '@/infra/db/schema'

export class D1CompanyRepository implements CompanyRepository {
  constructor(private readonly db: Db) {}

  async findById(id: string): Promise<Company | null> {
    return (await this.db.select().from(companies).where(eq(companies.id, id)).get()) ?? null
  }

  async findByEmail(email: string): Promise<Company | null> {
    return (await this.db.select().from(companies).where(eq(companies.email, email)).get()) ?? null
  }

  async listRecent(limit: number): Promise<Company[]> {
    return this.db.select().from(companies).orderBy(desc(companies.createdAt)).limit(limit)
  }

  async count(): Promise<number> {
    const row = await this.db.select({ n: count() }).from(companies).get()
    return row?.n ?? 0
  }

  async add(company: Company): Promise<boolean> {
    // 同じメールアドレスは一意制約に当たって登録されない
    const added = await this.db
      .insert(companies)
      .values(company)
      .onConflictDoNothing()
      .returning({ id: companies.id })
    return added.length > 0
  }

  async save(company: Company): Promise<void> {
    const { id, ...rest } = company
    await this.db.update(companies).set(rest).where(eq(companies.id, id))
  }

  async saveIfLoginStateIs(
    next: Company,
    previous: Pick<Company, 'failedLogins' | 'lockedUntil'>,
  ): Promise<boolean> {
    const updated = await this.db
      .update(companies)
      .set({ failedLogins: next.failedLogins, lockedUntil: next.lockedUntil })
      .where(
        and(
          eq(companies.id, next.id),
          eq(companies.failedLogins, previous.failedLogins),
          previous.lockedUntil === null
            ? isNull(companies.lockedUntil)
            : eq(companies.lockedUntil, previous.lockedUntil),
        ),
      )
      .returning({ id: companies.id })
    return updated.length > 0
  }
}

export class D1CompanySessionRepository implements CompanySessionRepository {
  constructor(private readonly db: Db) {}

  async add(session: CompanySession): Promise<void> {
    await this.db.insert(companySessions).values(session)
  }

  async findByTokenHash(tokenHash: string): Promise<CompanySession | null> {
    return (
      (await this.db
        .select()
        .from(companySessions)
        .where(eq(companySessions.tokenHash, tokenHash))
        .get()) ?? null
    )
  }

  async remove(tokenHash: string): Promise<void> {
    await this.db.delete(companySessions).where(eq(companySessions.tokenHash, tokenHash))
  }
}
