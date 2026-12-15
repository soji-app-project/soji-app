import { describe, expect, it } from 'vitest'
import { LOGIN_LOCK_MS, MAX_FAILED_LOGINS, SESSION_MS } from '@/domain/company'
import { NOW } from '@/testing/fixtures'
import {
  FixedClock,
  InMemoryCompanyRepository,
  InMemoryCompanySessionRepository,
  plainHasher,
  SequentialIds,
  SequentialTokens,
} from '@/testing/in-memory'
import {
  AuthenticateCompany,
  LoginCompany,
  LogoutCompany,
  RegisterCompany,
} from './company-account'

function setup() {
  const companies = new InMemoryCompanyRepository()
  const sessions = new InMemoryCompanySessionRepository()
  const tokens = new SequentialTokens()
  const clock = new FixedClock(NOW)
  return {
    companies,
    sessions,
    clock,
    register: new RegisterCompany(
      companies,
      sessions,
      plainHasher,
      tokens,
      clock,
      new SequentialIds('company'),
    ),
    login: new LoginCompany(companies, sessions, plainHasher, tokens, clock),
    authenticate: new AuthenticateCompany(companies, sessions, tokens, clock),
    logout: new LogoutCompany(sessions, tokens),
  }
}

const account = { name: 'テスト清掃', email: 'Owner@Example.com', password: 'correct-horse-1' }

describe('RegisterCompany', () => {
  it('正常系: 登録した場合、メールアドレスを小文字で持ち、パスワードをそのままの形では持たないこと', async () => {
    const { register, companies } = setup()

    const result = await register.execute(account)

    expect(result.ok).toBe(true)
    const saved = await companies.findByEmail('owner@example.com')
    expect(saved?.name).toBe('テスト清掃')
    expect(saved?.passwordHash).not.toBe(account.password)
  })

  it('異常系: 大文字と小文字だけが違う同じメールアドレスで登録した場合、EMAIL_TAKEN になること', async () => {
    const { register } = setup()
    await register.execute(account)

    const result = await register.execute({ ...account, email: 'owner@example.com' })

    expect(result).toEqual({ ok: false, error: 'EMAIL_TAKEN' })
  })
})

describe('LoginCompany', () => {
  it('正常系: 正しいパスワードの場合、ログイン中の印でその企業を求められること', async () => {
    const { register, login, authenticate } = setup()
    await register.execute(account)

    const result = await login.execute({ email: account.email, password: account.password })

    expect(result.ok).toBe(true)
    const company = await authenticate.execute(result.ok ? result.value.token : undefined)
    expect(company?.email).toBe('owner@example.com')
  })

  it('異常系: パスワードが違う場合と、登録の無いメールアドレスの場合を、同じ INVALID_CREDENTIALS で返すこと', async () => {
    const { register, login } = setup()
    await register.execute(account)

    const wrong = await login.execute({ email: account.email, password: 'wrong-password' })
    const unknown = await login.execute({ email: 'nobody@example.com', password: 'x' })

    expect(wrong).toEqual({ ok: false, error: 'INVALID_CREDENTIALS' })
    expect(unknown).toEqual(wrong)
  })

  it('異常系: 上限の回数だけ続けて間違えた場合、正しいパスワードでも LOCKED になり、時間が過ぎると通ること', async () => {
    const { register, login, clock } = setup()
    await register.execute(account)
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      await login.execute({ email: account.email, password: 'wrong-password' })
    }

    const locked = await login.execute({ email: account.email, password: account.password })
    clock.current = NOW + LOGIN_LOCK_MS
    const afterWait = await login.execute({ email: account.email, password: account.password })

    expect(locked).toEqual({ ok: false, error: 'LOCKED' })
    expect(afterWait.ok).toBe(true)
  })

  it('異常系: 上限の 1 回手前まで間違えたあとに正しく入れた場合、通って回数が消えること', async () => {
    const { register, login, companies } = setup()
    await register.execute(account)
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i += 1) {
      await login.execute({ email: account.email, password: 'wrong-password' })
    }

    const result = await login.execute({ email: account.email, password: account.password })

    expect(result.ok).toBe(true)
    expect((await companies.findByEmail('owner@example.com'))?.failedLogins).toBe(0)
  })

  it('異常系: 間違いを同時に上限の回数だけ送った場合も、数え損ねずに LOCKED になること', async () => {
    const { register, login } = setup()
    await register.execute(account)

    await Promise.all(
      Array.from({ length: MAX_FAILED_LOGINS }, () =>
        login.execute({ email: account.email, password: 'wrong-password' }),
      ),
    )
    const after = await login.execute({ email: account.email, password: account.password })

    expect(after).toEqual({ ok: false, error: 'LOCKED' })
  })
})

describe('AuthenticateCompany', () => {
  it('異常系: 知らない値・期限を過ぎた印・ログアウト後の印では、企業を返さないこと', async () => {
    const { register, authenticate, logout, clock } = setup()
    const first = await register.execute(account)
    const token = first.ok ? first.value.token : ''

    expect(await authenticate.execute('unknown')).toBeNull()
    expect(await authenticate.execute(undefined)).toBeNull()

    clock.current = NOW + SESSION_MS
    expect(await authenticate.execute(token)).toBeNull()

    clock.current = NOW
    expect(await authenticate.execute(token)).not.toBeNull()
    await logout.execute(token)
    expect(await authenticate.execute(token)).toBeNull()
  })
})
