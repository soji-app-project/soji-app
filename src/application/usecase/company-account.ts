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

const LOGIN_RETRIES = 5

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
    const email = normalizeEmail(input.email)
    // 同時に来た失敗を数え損ねないよう、照合の前に「失敗 1 回」として数えておき、正しければ戻す
    // 数える直前にほかの試行が数えていたら、読み直してやり直す
    for (let attempt = 0; attempt < LOGIN_RETRIES; attempt += 1) {
      const company = await this.companies.findByEmail(email)
      if (!company) {
        // 登録の有無を応答の速さで見分けられないよう、同じ重さの計算をしてから断る
        await this.hasher.verify(input.password, '00', '00')
        return err('INVALID_CREDENTIALS')
      }
      if (isLoginLocked(company, now)) return err('LOCKED')
      const counted = afterFailedLogin(company, now)
      if (!(await this.companies.saveIfLoginStateIs(counted, company))) continue
      if (!(await this.hasher.verify(input.password, company.passwordHash, company.passwordSalt)))
        return err('INVALID_CREDENTIALS')
      const cleared = afterSuccessfulLogin(company)
      await this.companies.save(cleared)
      return ok(await openSession(this.sessions, this.tokens, cleared, now))
    }
    // 数え直しが続くのは、同じ企業へ大量の試行が同時に来ているとき
    return err('LOCKED')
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
