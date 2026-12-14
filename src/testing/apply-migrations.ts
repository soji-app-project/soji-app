import { applyD1Migrations, env } from 'cloudflare:test'

// テストごとの D1 に、本番と同じマイグレーションを当てる
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
