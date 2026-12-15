import { expect, test } from '@playwright/test'
import { shot } from './shots'

// 企業の管理画面: 登録 → 店舗の登録 → 案件の掲載 → 変更 → 締め切り → ログアウト
test('企業がアカウントを作り、店舗と案件を登録して、募集を締め切れる', async ({ page }) => {
  const email = `owner-${Date.now()}@example.com`
  const title = `ロビー清掃 ${Date.now()}`

  // ログインしていないときは、ログインの画面に送られる
  await page.goto('/company')
  await expect(page.getByRole('heading', { name: 'ログイン' })).toBeVisible()
  await shot(page, '20-company-login')

  await page.getByRole('link', { name: /はじめての方はこちら/ }).click()
  await expect(page.getByRole('heading', { name: 'アカウントの登録' })).toBeVisible()
  await page.getByLabel('会社名・屋号').fill('テスト清掃株式会社')
  await page.getByLabel('メールアドレス').fill(email)
  await page.getByLabel(/^パスワード(?!（)/).fill('short')
  await expect(page.getByText('パスワードは 10 文字以上にしてください。')).toBeVisible()
  await page.getByLabel(/^パスワード(?!（)/).fill('correct-horse-1')
  await page.getByLabel(/パスワード（確認/).fill('correct-horse-1')
  await page.getByLabel('登録コード').fill('local')
  await shot(page, '21-company-register')
  await page.getByRole('button', { name: '登録する' }).click()

  await expect(page.getByText('テスト清掃株式会社 様')).toBeVisible()
  await expect(page.getByText(/掲載中の案件はありません/)).toBeVisible()
  await shot(page, '22-company-empty')

  // 店舗が無いうちは、先に店舗の登録へ案内される
  await page.getByRole('link', { name: '案件を登録する' }).click()
  await page.getByRole('link', { name: '店舗を登録する' }).click()
  await expect(page.getByRole('heading', { name: '店舗の登録' })).toBeVisible()
  await page.getByLabel('施設の名前').fill('ホテル テスト新宿')
  await page.getByLabel(/住所/).fill('東京都新宿区新宿 3-1-1 テストビル 2 階')
  await page.getByLabel('エリア').fill('新宿')
  await page.getByLabel('最寄り駅').fill('新宿三丁目')
  await page.getByLabel('駅から歩いて何分').fill('4')
  await expect(page.getByText('地図を押して、施設の場所を決めてください。')).toBeVisible()
  await page.getByRole('application', { name: '施設の場所を決める地図' }).click()
  await expect(page.getByText('場所を決めました。')).toBeVisible()
  await shot(page, '23-company-venue')
  await page.getByRole('button', { name: '入力した内容を確認する' }).click()
  await expect(page.getByText('次の内容で登録します。よろしいですか。')).toBeVisible()
  await page.getByRole('button', { name: 'この内容で登録する' }).click()

  // 案件の登録: 下限を下回る報酬は先へ進めない
  await expect(page.getByRole('heading', { name: '案件の登録' })).toBeVisible()
  await page.getByLabel('作業する場所').fill('1 階 ロビー')
  await page.getByLabel('案件の名前').fill(title)
  await page.getByLabel('作業の内容').fill('ロビーの床の掃除機がけと、ガラスの拭き上げまで。')
  await page.getByLabel(/^報酬（1 人あたり/).fill('1000')
  await expect(page.getByText(/報酬は ¥3,678 以上にしてください/)).toBeVisible()
  await expect(page.getByRole('button', { name: '入力した内容を確認する' })).toBeDisabled()
  await shot(page, '24-company-mission-input')
  await page.getByLabel(/^報酬（1 人あたり/).fill('6000')
  await page.getByRole('button', { name: '入力した内容を確認する' }).click()
  await expect(page.getByText('次の内容で掲載します。よろしいですか。')).toBeVisible()
  await expect(page.getByText('時給に直すと ¥2,000')).toBeVisible()
  await shot(page, '25-company-mission-confirm')
  await page.getByRole('button', { name: 'この内容で掲載する' }).click()

  // 一覧に出て、ワーカーの検索にも出る
  const card = page.getByRole('listitem').filter({ hasText: title })
  await expect(card).toBeVisible()
  await expect(card.getByText('まだ応募はありません')).toBeVisible()
  const search = await page.request.get('/api/missions')
  expect(await search.text()).toContain(title)

  // 応募が無いうちは変更できる
  await card.getByRole('link', { name: '内容を変更する' }).click()
  await expect(page.getByRole('heading', { name: '案件の内容の変更' })).toBeVisible()
  await expect(page.getByLabel('案件の名前')).toHaveValue(title)
  await page.getByLabel(/^報酬（1 人あたり/).fill('7000')
  await page.getByRole('button', { name: '入力した内容を確認する' }).click()
  await page.getByRole('button', { name: 'この内容に変更する' }).click()
  await expect(card).toBeVisible()
  await shot(page, '26-company-home')

  // 締め切りは確認を挟む
  await card.getByRole('button', { name: '募集を締め切る' }).click()
  await expect(card.getByText(/元に戻せません/)).toBeVisible()
  await shot(page, '27-company-close-confirm')
  await card.getByRole('button', { name: 'はい、募集を締め切る' }).click()
  await expect(card.getByText(/募集を締め切りました/)).toBeVisible()
  await expect(card.getByRole('link', { name: '内容を変更する' })).toHaveCount(0)

  await page.getByRole('button', { name: 'ログアウトする' }).click()
  await expect(page.getByRole('heading', { name: 'ログイン' })).toBeVisible()
  await page.goto('/company')
  await expect(page.getByRole('heading', { name: 'ログイン' })).toBeVisible()
})

// お試しの公開のあいだは、登録なしで見本の企業として入れる
test('見本の企業として入り、交通費つきの案件を掲載できる', async ({ page }) => {
  const title = `見本の清掃 ${Date.now()}`
  await page.goto('/company')
  await expect(page.getByRole('heading', { name: '登録せずに試す' })).toBeVisible()
  await shot(page, '28-company-login-demo')
  await page.getByRole('button', { name: '見本の企業で管理画面に入る' }).click()
  await expect(page.getByText('見本の企業（お試し用） 様')).toBeVisible()

  // 店舗が 1 つ用意されているので、すぐ案件を登録できる
  await page.getByRole('link', { name: '案件を登録する' }).click()
  await expect(page.getByRole('heading', { name: '案件の登録' })).toBeVisible()
  await page.getByLabel('作業する場所').fill('5 階 客室')
  await page.getByLabel('案件の名前').fill(title)
  await page.getByLabel('作業の内容').fill('客室 6 室の清掃とリネンの交換まで。')
  await page.getByLabel(/^報酬（1 人あたり/).fill('6000')
  await page.getByLabel(/^交通費/).selectOption('capped')
  await page.getByLabel(/^上限の額（円）/).fill('800')
  await page.getByLabel(/^完了チェックシート/).fill('床の掃除機がけ\nゴミの回収\n\nゴミの回収')
  await page.getByLabel(/^写真を撮ってほしい場所/).fill('入口\n洗面台')
  await page.getByLabel(/^清掃する範囲の広さ/).fill('120')
  await page.getByRole('button', { name: '入力した内容を確認する' }).scrollIntoViewIfNeeded()
  await shot(page, '29-company-mission-transport')
  await page.getByRole('button', { name: '入力した内容を確認する' }).click()
  await expect(page.getByText('実費（上限 ¥800）')).toBeVisible()
  await expect(page.getByText('交通費を含みます')).toBeVisible()
  // 空の行と重複は落として見せる
  await expect(page.getByText('床の掃除機がけ ゴミの回収', { exact: true })).toBeVisible()
  await expect(page.getByText('120 平方メートル')).toBeVisible()
  await page.getByText('120 平方メートル').scrollIntoViewIfNeeded()
  await shot(page, '44-company-mission-report-confirm')
  await page.getByRole('button', { name: 'この内容で掲載する' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: title })).toBeVisible()
})
