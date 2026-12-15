// 時刻と ID はテストで固定できるように外から渡す
export interface Clock {
  now(): number
}

export interface IdGenerator {
  next(): string
}

// パスワードは元に戻せない形にして持つ
export interface PasswordHasher {
  hash(password: string): Promise<{ hash: string; salt: string }>
  verify(password: string, hash: string, salt: string): Promise<boolean>
}

// ログイン中の印（Cookie に入れる値）を作る。DB にはハッシュだけを置く
export interface SessionTokens {
  issue(): Promise<{ token: string; tokenHash: string }>
  hashOf(token: string): Promise<string>
}
