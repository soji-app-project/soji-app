import { readFileSync } from 'node:fs'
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
  // 見本の案件は見本の企業の持ち物なので、見本の企業として入って確かめる
  expect((await page.request.post('/api/company/demo')).status()).toBe(200)
  const site = siteMissionListSchema.parse(
    await (await page.request.get('/api/company/missions')).json(),
  )
  const code = site.missions.find((m) => m.id === soon?.id)?.checkinCode
  await page.request.post(`/api/assignments/${assignment.id}/check-in`, { data: { code } })
  // 作業前と作業後の写真を送る
  for (const kind of ['before', 'after'] as const) {
    const sent = await page.request.post(`/api/assignments/${assignment.id}/photos`, {
      data: {
        kind,
        spot: 0,
        contentType: 'image/jpeg',
        dataBase64: readFileSync(`e2e/fixtures/${kind}.jpg`).toString('base64'),
      },
    })
    expect(sent.status()).toBe(201)
  }

  // ワーカーから連絡が届いている
  await page.request.post(`/api/assignments/${assignment.id}/messages`, {
    data: { body: '洗剤の置き場所を教えてください' },
  })

  const me = workerSchema.parse(await (await page.request.get('/api/me')).json())
  // ほかのテストのワーカーも並ぶので、自分のワーカーの行・カードに絞って確かめる
  const mine = page.getByRole('listitem').filter({ hasText: me.name })

  await page.goto('/company')
  await expect(page.getByRole('heading', { name: '清掃の受付と確認' })).toBeVisible()
  await expect(mine.getByText('作業中です')).toBeVisible()
  await shot(page, '20-site-status')

  // 新しい連絡の数が出ていて、開くと読めて返信できる
  await expect(mine.getByText('新しい連絡 1 件').last()).toBeVisible()
  // 案件のカードの中の、このワーカーの行（内側の項目）
  const row = mine.filter({ has: page.getByRole('button', { name: /連絡/ }) }).last()
  await row.getByRole('button', { name: /連絡する/ }).click()
  await expect(row.getByText('洗剤の置き場所を教えてください')).toBeVisible()
  await row.getByLabel(/への連絡/).fill('1 階の倉庫の棚にあります。')
  await row.getByRole('button', { name: '送る' }).click()
  await expect(row.getByText('1 階の倉庫の棚にあります。')).toBeVisible()
  await row.scrollIntoViewIfNeeded()
  await shot(page, '53-site-chat')
  await row.getByRole('button', { name: '連絡を閉じる' }).click()
  const thread = await page.request.get(`/api/assignments/${assignment.id}/messages`)
  expect(await thread.text()).toContain('1 階の倉庫の棚にあります。')

  await page.request.post(`/api/assignments/${assignment.id}/check-out`, {
    data: { outcome: 'done', checked: [0, 1, 2], dirtLevel: 3 },
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: '作業の確認をお願いします' })).toBeVisible()
  const card = mine.filter({ hasText: '本人の申告' })
  await expect(card.getByText('すべて終わった', { exact: true })).toBeVisible()
  await shot(page, '21-site-review')
  // 現場の報告（チェックシート・写真・汚れ具合）を見て、評価を付ける
  await expect(card.getByText('完了チェックシート（3 / 3 項目）')).toBeVisible()
  await expect(card.getByRole('img', { name: '801 号室のベッドの作業後' })).toBeVisible()
  await expect(card.getByText('現場の汚れ具合: ひどい')).toBeVisible()
  await card.getByLabel(/^スピード/).selectOption('4')
  await card.getByLabel(/^丁寧さ/).selectOption('5')
  await card.getByLabel(/^専門性/).selectOption('3')
  await card.getByText('作業前と作業後の写真').scrollIntoViewIfNeeded()
  await shot(page, '43-site-review-report')

  // 「作業が終わっていない」を押すと、変わる額を見せて確かめる
  await card.getByRole('button', { name: '作業が終わっていない' }).click()
  await expect(card.getByText('（働いた時間のぶんの報酬 ＋ 交通費）に変わります')).toBeVisible()
  await shot(page, '22-site-review-partial')
  await card.getByRole('button', { name: '額を変えずに戻る' }).click()

  await card.getByRole('button', { name: '承認する' }).click()
  await expect(card).toHaveCount(0)
  await expect(mine.getByText('支払いが確定しました ¥8,300')).toBeVisible()
  await shot(page, '23-site-approved')

  // 付けた評価が、ワーカーの能力グラフに出る
  const after = workerSchema.parse(await (await page.request.get('/api/me')).json())
  expect(after.skill).toMatchObject({ speed: 4, care: 5, skill: 3, ratedCount: 1 })
})

test('企業ページに案件ごとの QR とコードが並ぶ', async ({ page }) => {
  expect((await page.request.post('/api/company/demo')).status()).toBe(200)
  await page.goto('/company')
  await page.getByRole('button', { name: '入口に貼る QR コード' }).click()
  await expect(page.getByRole('img', { name: /到着確認 QR コード/ }).first()).toBeVisible()
  await shot(page, '24-site-qr')
})
