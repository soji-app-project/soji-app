// 案件を掲載する企業のアカウント（時刻はすべてエポックミリ秒）
export interface Company {
  id: string
  // 法人名・屋号
  name: string
  // ログインに使うメールアドレス（小文字にそろえて持つ）
  email: string
  passwordHash: string
  passwordSalt: string
  // 続けて間違えた回数と、ログインを止めている期限
  failedLogins: number
  lockedUntil: number | null
  createdAt: number
}

export interface CompanySession {
  // Cookie に入れる値そのものは持たず、ハッシュだけを持つ
  tokenHash: string
  companyId: string
  expiresAt: number
}

export const PASSWORD_MIN_LENGTH = 10
export const MAX_FAILED_LOGINS = 5
export const LOGIN_LOCK_MS = 15 * 60_000
export const SESSION_MS = 30 * 24 * 60 * 60_000

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function isLoginLocked(company: Company, now: number): boolean {
  return company.lockedUntil !== null && now < company.lockedUntil
}

// パスワードを間違えたあとの状態。続けて MAX_FAILED_LOGINS 回で、LOGIN_LOCK_MS のあいだ止める
export function afterFailedLogin(company: Company, now: number): Company {
  const failedLogins = company.failedLogins + 1
  return failedLogins >= MAX_FAILED_LOGINS
    ? { ...company, failedLogins: 0, lockedUntil: now + LOGIN_LOCK_MS }
    : { ...company, failedLogins }
}

export function afterSuccessfulLogin(company: Company): Company {
  return { ...company, failedLogins: 0, lockedUntil: null }
}

export function isSessionValid(session: CompanySession, now: number): boolean {
  return now < session.expiresAt
}

// お試し用の、みんなで共有する見本の企業
export const DEMO_COMPANY_ID = 'demo-company'
// 見本の企業が同時に掲載できる（まだ終わっていない）案件の数
// （自動で補充する見本の案件は数えない。入った人が登録したぶんだけを数える）
export const DEMO_MAX_OPEN_MISSIONS = 10

export function isDemoCompany(companyId: string | null): boolean {
  return companyId === DEMO_COMPANY_ID
}

// その企業として操作できるか。見本の企業は、お試しの公開のあいだだけ使える
export function canActAsCompany(companyId: string, demoEnabled: boolean): boolean {
  return demoEnabled || !isDemoCompany(companyId)
}

// 企業 1 社が登録できるお気に入りのワーカーの人数
export const MAX_FAVORITE_WORKERS = 100
