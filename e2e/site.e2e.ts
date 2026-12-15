import { expect, test } from '@playwright/test'
import {
  assignmentResultSchema,
  missionListSchema,
  siteMissionListSchema,
  workerSchema,
} from '../src/contract/api'
import { shot } from './shots'

const SOON_TITLE = '客室清掃 12 室（ベッドメイク込み）'

test('退勤したワーカーを企業ページで確かめて承認できる', async ({ page }) => {
  // ワーカー側の操作（応募→到着→退勤）は API で済ませる
  const list = missionListSchema.parse(await (await page.request.get('/api/missions')).json())
  const soon = list.missions.find((m) => m.title === SOON_TITLE)
  expect(soon).toBeTruthy()
  const applied = await page.request.post(`/api/missions/${soon?.id}/apply`, { data: {} })
  const { assignment } = assignmentResultSchema.parse(await applied.json())
  const site = siteMissionListSchema.parse(
    await (await page.request.get('/api/site/missions')).json(),
  )
  const code = site.missions.find((m) => m.id === soon?.id)?.checkinCode
  await page.request.post(`/api/assignments/${assignment.id}/check-in`, { data: { code } })

  const me = workerSchema.parse(await (await page.request.get('/api/me')).json())
  // ほかのテストのワーカーも並ぶので、自分のワーカーの行・カードに絞って確かめる
  const mine = page.getByRole('listitem').filter({ hasText: me.name })

  await page.goto('/site')
  await expect(page.getByRole('heading', { name: '清掃の受付と確認' })).toBeVisible()
  await expect(mine.getByText('作業中です')).toBeVisible()
  await shot(page, '20-site-status')

  await page.request.post(`/api/assignments/${assignment.id}/check-out`, {
    data: { outcome: 'done' },
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: '作業の確認をお願いします' })).toBeVisible()
  const card = mine.filter({ hasText: '本人の申告' })
  await expect(card.getByText('すべて終わった', { exact: true })).toBeVisible()
  await shot(page, '21-site-review')

  // 「作業が終わっていない」を押すと、変わる額を見せて確かめる
  await card.getByRole('button', { name: '作業が終わっていない' }).click()
  await expect(card.getByText('（働いた時間のぶんの報酬 ＋ 交通費）に変わります')).toBeVisible()
  await shot(page, '22-site-review-partial')
  await card.getByRole('button', { name: '額を変えずに戻る' }).click()

  await card.getByRole('button', { name: '承認する' }).click()
  await expect(card).toHaveCount(0)
  await expect(mine.getByText('支払いが確定しました ¥8,300')).toBeVisible()
  await shot(page, '23-site-approved')
})

test('企業ページに案件ごとの QR とコードが並ぶ', async ({ page }) => {
  await page.goto('/site')
  await page.getByRole('button', { name: '入口に貼る QR コード' }).click()
  await expect(page.getByRole('img', { name: /到着確認 QR コード/ }).first()).toBeVisible()
  await shot(page, '24-site-qr')
})
