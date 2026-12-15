import type { PasswordHasher, SessionTokens } from '@/application/ports'

// Workers の PBKDF2 は 100,000 回が上限
const PBKDF2_ITERATIONS = 100_000

const toHex = (bytes: Uint8Array): string =>
  [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')

const fromHex = (hex: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array((hex.match(/.{2}/g) ?? []).map((pair) => parseInt(pair, 16)))

async function derive(password: string, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  )
  return new Uint8Array(bits)
}

// 長さが同じなら、どこで違っても同じ時間で比べる
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}

export const pbkdf2Hasher: PasswordHasher = {
  async hash(password) {
    const salt = crypto.getRandomValues(new Uint8Array(16))
    return { hash: toHex(await derive(password, salt)), salt: toHex(salt) }
  },
  async verify(password, hash, salt) {
    return sameBytes(await derive(password, fromHex(salt)), fromHex(hash))
  },
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return toHex(new Uint8Array(digest))
}

export const randomSessionTokens: SessionTokens = {
  async issue() {
    const token = toHex(crypto.getRandomValues(new Uint8Array(32)))
    return { token, tokenHash: await sha256Hex(token) }
  },
  hashOf: sha256Hex,
}
