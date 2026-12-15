import {
  afterFailedLogin,
  afterSuccessfulLogin,
  isLoginLocked,
  isSessionValid,
  normalizeEmail,
  SESSION_MS,
  type Company,
} from '@/domain/company'
import type { CompanyRepository, CompanySessionRepository } from '@/domain/repositories'
import { err, ok, type Result } from '@/domain/result'
import type { Clock, IdGenerator, PasswordHasher, SessionTokens } from '../ports'

export interface SignedIn {
  company: Company
  // Cookie に入れる値と、その期限
  token: string
  expiresAt: number
}

async function openSession(
  sessions: CompanySessionRepository,
  tokens: SessionTokens,
  company: Company,
  now: number,
): Promise<SignedIn> {
  const { token, tokenHash } = await tokens.issue()
  const expiresAt = now + SESSION_MS
  await sessions.add({ tokenHash, companyId: company.id, expiresAt })
  return { company, token, expiresAt }
}

// 企業のアカウントを作り、そのままログインした状態にする
export class RegisterCompany {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly sessions: CompanySessionRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: SessionTokens,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(input: {
    name: string
    email: string
    password: string
  }): Promise<Result<SignedIn, 'EMAIL_TAKEN'>> {
    const now = this.clock.now()
    const { hash, salt } = await this.hasher.hash(input.password)
    const company: Company = {
      id: this.ids.next(),
      name: input.name.trim(),
      email: normalizeEmail(input.email),
      passwordHash: hash,
      passwordSalt: salt,
      failedLogins: 0,
      lockedUntil: null,
      createdAt: now,
    }
    if (!(await this.companies.add(company))) return err('EMAIL_TAKEN')
    return ok(await openSession(this.sessions, this.tokens, company, now))
  }
}

export class LoginCompany {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly sessions: CompanySessionRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: SessionTokens,
    private readonly clock: Clock,
  ) {}

  // メールアドレスが無い場合とパスワードが違う場合を、同じ失敗として返す
  // （どのメールアドレスが登録済みかを外から確かめられないようにする）
  async execute(input: {
    email: string
    password: string
  }): Promise<Result<SignedIn, 'INVALID_CREDENTIALS' | 'LOCKED'>> {
    const now = this.clock.now()
    const company = await this.companies.findByEmail(normalizeEmail(input.email))
    if (!company) return err('INVALID_CREDENTIALS')
    if (isLoginLocked(company, now)) return err('LOCKED')
    if (!(await this.hasher.verify(input.password, company.passwordHash, company.passwordSalt))) {
      await this.companies.save(afterFailedLogin(company, now))
      return err('INVALID_CREDENTIALS')
    }
    const cleared = afterSuccessfulLogin(company)
    if (company.failedLogins > 0 || company.lockedUntil !== null) await this.companies.save(cleared)
    return ok(await openSession(this.sessions, this.tokens, cleared, now))
  }
}

// Cookie の値から、ログイン中の企業を求める（期限切れ・不明な値は null）
export class AuthenticateCompany {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly sessions: CompanySessionRepository,
    private readonly tokens: SessionTokens,
    private readonly clock: Clock,
  ) {}

  async execute(token: string | undefined): Promise<Company | null> {
    if (!token) return null
    const session = await this.sessions.findByTokenHash(await this.tokens.hashOf(token))
    if (!session || !isSessionValid(session, this.clock.now())) return null
    return this.companies.findById(session.companyId)
  }
}

export class LogoutCompany {
  constructor(
    private readonly sessions: CompanySessionRepository,
    private readonly tokens: SessionTokens,
  ) {}

  async execute(token: string | undefined): Promise<void> {
    if (token) await this.sessions.remove(await this.tokens.hashOf(token))
  }
}
