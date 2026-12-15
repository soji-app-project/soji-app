export interface Env {
  DB: D1Database
  DEMO_MODE?: string
  // 企業ページを見るための合言葉（wrangler secret put SITE_KEY で設定する）
  SITE_KEY?: string
  // 企業のアカウントを作るときに求める登録コード（未設定なら SITE_KEY を使う）
  COMPANY_INVITE_CODE?: string
}
