import { expect, test } from '@playwright/test'
import { assignmentResultSchema, missionListSchema, workerSchema } from '../src/contract/api'
import { shot } from './shots'

const TITLE = '共用部の日常清掃とトイレ清掃'

test('運営がスタミナを没収し、本人確認を記録し、応募にメモを残せる', async ({ page }) => {
  // ワーカーが応募して、連絡を 1 通送っている
  const list = missionListSchema.parse(await (await page.request.get('/api/missions')).json())
  // ほかの通しテストが応募しない案件を使う（枠を取り合わないように）
  const open = list.missions.find((m) => m.title === TITLE)
  expect(open).toBeTruthy()
  const applied = await page.request.post(`/api/missions/${open?.id}/apply`, { data: {} })
  const { assignment } = assignmentResultSchema.parse(await applied.json())
  await page.request.post(`/api/assignments/${assignment.id}/messages`, {
    data: { body: '入口が分からず、10 分ほど遅れます' },
  })
  const me = workerSchema.parse(await (await page.request.get('/api/me')).json())

  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: '運営の管理画面' })).toBeVisible()
  await expect(page.getByText('確定した支払いの合計')).toBeVisible()
  await shot(page, '70-admin-overview')

  // ワーカー: 本人確認を記録して、スタミナを没収する
  await page.getByRole('tab', { name: 'ワーカー' }).click()
  const worker = page.getByRole('listitem').filter({ hasText: me.name })
  await worker.getByRole('button', { name: '変更する' }).click()
  await worker.getByLabel('本人確認').selectOption('verified')
  await expect(page.getByRole('status')).toContainText('確認済み')
  await worker.getByLabel('ポイント').fill('30')
  await worker.getByLabel(/^メモ/).fill('12/1 の無断欠勤')
  await shot(page, '71-admin-worker')
  await worker.getByRole('button', { name: '30 ポイントを没収する' }).click()
  await expect(page.getByRole('status')).toContainText('30 没収')
  await expect(worker.getByText('70 / 100')).toBeVisible()

  // 応募とトラブル: やり取りを読んで、メモを残す
  await page.getByRole('tab', { name: '応募とトラブル' }).click()
  const row = page.getByRole('listitem').filter({ hasText: me.name })
  await row.getByRole('button', { name: '開く' }).click()
  await expect(row.getByText('入口が分からず、10 分ほど遅れます')).toBeVisible()
  await row.getByLabel('対応のメモ').fill('企業に電話で伝えた')
  await row.getByRole('button', { name: 'メモを保存する' }).click()
  await expect(page.getByRole('status')).toContainText('メモを保存しました')
  await shot(page, '72-admin-assignment')

  // 全体: 記録が残っている
  await page.getByRole('tab', { name: '全体' }).click()
  await expect(page.getByRole('row').filter({ hasText: me.name })).toContainText('-30')

  // データ: CSV を保存できる
  await page.getByRole('tab', { name: 'データ' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /CSV で保存する/ }).click()
  expect((await download).suggestedFilename()).toBe('soji-estimates.csv')
  await shot(page, '73-admin-data')

  // ワーカーのプロフィールにも出る
  await page.goto('/profile')
  await expect(page.getByText('本人確認: 確認済み')).toBeVisible()
  await shot(page, '74-profile-stamina')
})
