/// <reference types="@cloudflare/vitest-plugin/types" />

// API のテストで使う環境（wrangler.jsonc の設定に、テスト用のマイグレーション一覧を足したもの）
declare namespace Cloudflare {
  interface Env {
    DB: D1Database
    DEMO_MODE: string
    SITE_KEY: string
    TEST_MIGRATIONS: import('cloudflare:test').D1Migration[]
  }
}
