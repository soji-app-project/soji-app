import { eq } from 'drizzle-orm'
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
