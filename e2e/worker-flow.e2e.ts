import { expect, test } from '@playwright/test'
import { siteMissionListSchema } from '../src/contract/api'
import { shot } from './shots'

const SOON_TITLE = '客室清掃 12 室（ベッドメイク込み）'

test('探す→出撃→QR で到着→退勤まで 1 人で進められる', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'ミッションを探す' })).toBeVisible()
  await expect(page.getByRole('link', { name: /客室清掃 12 室/ })).toBeVisible()
  await shot(page, '01-search')

  // ランク B のお試しワーカーには、ランク A・S の案件が「解放」待ちとして見える
  await expect(page.getByText('ランク A 以上で解放')).toBeVisible()
  await page.getByLabel('今のランクで出撃できるものだけ').check()
  await expect(page.getByText('ランク A 以上で解放')).toHaveCount(0)
  await expect(page.getByText('（絞り込み中）')).toBeVisible()
  await shot(page, '02-search-filtered')

  await page.getByRole('link', { name: /客室清掃 12 室/ }).click()
  await expect(page.getByRole('heading', { name: 'ミッション詳細' })).toBeVisible()
  await expect(page.getByRole('button', { name: /出撃する/ })).toBeVisible()
  await shot(page, '03-mission-detail')

  await page.getByRole('button', { name: /出撃する/ }).click()
  await expect(page.getByText('出撃登録が完了しました')).toBeVisible()
  await shot(page, '04-applied')

  await page.getByRole('link', { name: 'ミッション一覧で確認する' }).click()
  await expect(page.getByRole('heading', { name: 'ミッション', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /到着して QR を読み取る/ })).toBeVisible()
  await shot(page, '05-sorties-applied')

  await page.getByRole('button', { name: /到着して QR を読み取る/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()

  // 違うコードでは到着にならない
  await page.getByLabel('コードを手で入力する').fill('ZZZZZZ')
  await page.getByRole('button', { name: '到着を記録する' }).click()
  await expect(page.getByText('コードが違います')).toBeVisible()
  await expect(page.getByRole('dialog')).toBeVisible()
  await shot(page, '06-scanner-wrong-code')

  // 現場に掲示されるコードは企業側の API から取る
  const response = await page.request.get('/api/site/missions')
  const site = siteMissionListSchema.parse(await response.json())
  const code = site.missions.find((m) => m.title === SOON_TITLE)?.checkinCode
  expect(code).toBeTruthy()
  await page.getByLabel('コードを手で入力する').fill(code ?? '')
  await page.getByRole('button', { name: '到着を記録する' }).click()
  await expect(page.getByRole('button', { name: /作業を終えて退勤する/ })).toBeVisible()
  await shot(page, '07-working')

  await page.getByRole('button', { name: /作業を終えて退勤する/ }).click()
  await expect(page.getByText('企業の確認を待っています')).toBeVisible()
  await shot(page, '08-completed')

  await page.getByRole('link', { name: 'プロフ' }).click()
  await expect(page.getByText('完了したミッション')).toBeVisible()
  // 承認待ちの報酬は「確定した報酬」にまだ入らない
  await expect(page.getByText('1件')).toBeVisible()
  await expect(page.getByText('¥0')).toBeVisible()
  await expect(page.getByText('ほかに承認待ち 1 件')).toBeVisible()
  await shot(page, '09-profile')
})

test('ランクが足りない案件は出撃ボタンを押せない', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /大浴場の深夜清掃/ }).click()
  await expect(page.getByRole('button', { name: 'ランクが足りません' })).toBeDisabled()
  await expect(page.getByText('あなたのランクは B です')).toBeVisible()
  await shot(page, '10-mission-locked')
})

test('出撃登録が無いときは探すページへ案内する', async ({ page }) => {
  await page.goto('/sorties')
  await expect(page.getByText('出撃登録したミッションはまだありません')).toBeVisible()
  await shot(page, '11-sorties-empty')
  await page.getByRole('link', { name: 'ミッションを探す' }).click()
  await expect(page).toHaveURL('/')
})
