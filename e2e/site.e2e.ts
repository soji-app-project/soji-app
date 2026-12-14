import { expect, test } from '@playwright/test'
import { shot } from './shots'

test('企業ページに案件ごとの QR とコードが並ぶ', async ({ page }) => {
  await page.goto('/site')
  await expect(page.getByRole('heading', { name: '現場に掲示する QR コード' })).toBeVisible()
  await expect(page.getByRole('img', { name: /到着確認 QR コード/ }).first()).toBeVisible()
  await shot(page, '20-site-qr')
})
