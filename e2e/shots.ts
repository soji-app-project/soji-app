import type { Page } from '@playwright/test'

// 見た目のレビューに使う画面写真（利用者に見える範囲）を e2e/screenshots/ に保存する
export async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `e2e/screenshots/${name}.png`, fullPage: false })
}
