import { describe, expect, it } from 'vitest'
import {
  afterFailedLogin,
  afterSuccessfulLogin,
  isLoginLocked,
  isSessionValid,
  LOGIN_LOCK_MS,
  MAX_FAILED_LOGINS,
  normalizeEmail,
  type Company,
} from './company'

const NOW = 1_000_000
const company: Company = {
  id: 'company-1',
  name: 'テスト清掃',
  email: 'owner@example.com',
  passwordHash: 'h',
  passwordSalt: 's',
  failedLogins: 0,
  lockedUntil: null,
  createdAt: 0,
}

describe('normalizeEmail', () => {
  it('正常系: 前後の空白を除き、小文字にそろえること', () => {
    expect(normalizeEmail('  Owner@Example.COM ')).toBe('owner@example.com')
  })
})

describe('afterFailedLogin', () => {
  it('境界値: 上限の 1 回手前までは、回数だけが増えて止まらないこと', () => {
    const next = afterFailedLogin({ ...company, failedLogins: MAX_FAILED_LOGINS - 2 }, NOW)

    expect(next.failedLogins).toBe(MAX_FAILED_LOGINS - 1)
    expect(isLoginLocked(next, NOW)).toBe(false)
  })

  it('境界値: 上限の回数に達した場合、決めた時間だけログインを止めること', () => {
    const next = afterFailedLogin({ ...company, failedLogins: MAX_FAILED_LOGINS - 1 }, NOW)

    expect(isLoginLocked(next, NOW + LOGIN_LOCK_MS - 1)).toBe(true)
    expect(isLoginLocked(next, NOW + LOGIN_LOCK_MS)).toBe(false)
  })
})

describe('afterSuccessfulLogin', () => {
  it('正常系: 間違えた回数と停止を消すこと', () => {
    expect(afterSuccessfulLogin({ ...company, failedLogins: 3, lockedUntil: NOW })).toMatchObject({
      failedLogins: 0,
      lockedUntil: null,
    })
  })
})

describe('isSessionValid', () => {
  it('境界値: 期限ちょうどで無効になること', () => {
    const session = { tokenHash: 't', companyId: 'company-1', expiresAt: NOW }

    expect(isSessionValid(session, NOW - 1)).toBe(true)
    expect(isSessionValid(session, NOW)).toBe(false)
  })
})
