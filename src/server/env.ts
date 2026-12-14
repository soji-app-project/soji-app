export interface Env {
  DB: D1Database
  DEMO_MODE?: string
  // 企業ページを見るための合言葉（wrangler secret put SITE_KEY で設定する）
  SITE_KEY?: string
}
