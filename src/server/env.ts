export interface Env {
  DB: D1Database
  DEMO_MODE?: string
  // 企業ページを見るための合言葉（wrangler secret put SITE_KEY で設定する）
  SITE_KEY?: string
  // 運営の管理画面を開くための合言葉（企業ページの合言葉とは別の値にする。企業には渡さない）
  ADMIN_KEY?: string
  // 企業のアカウントを作るときに求める登録コード（運営の合言葉とは別の値にする。未設定の本番では登録できない）
  COMPANY_INVITE_CODE?: string
}
