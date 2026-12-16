import { expect, test, type Page } from '@playwright/test'
import { siteMissionListSchema } from '../src/contract/api'
import { shot } from './shots'

const SOON_TITLE = '客室清掃 12 室（ベッドメイク込み）'

// 現場に掲示されるコードは企業側の API から取る（見本の案件の持ち主は見本の企業）
async function checkinCodeOf(page: Page, title: string): Promise<string> {
  expect((await page.request.post('/api/company/demo')).status()).toBe(200)
  const response = await page.request.get('/api/company/missions')
  const site = siteMissionListSchema.parse(await response.json())
  const code = site.missions.find((m) => m.title === title)?.checkinCode
  expect(code).toBeTruthy()
  return code ?? ''
}

// 絞り込みの枠を開いて条件を変え、「n 件を見る」で閉じる
async function changeFilter(page: Page, change: () => Promise<unknown>): Promise<void> {
  await page.getByRole('button', { name: /絞り込み/ }).click()
  await expect(page.getByRole('dialog', { name: '絞り込み' })).toBeVisible()
  await change()
  await page.getByRole('button', { name: /件を見る/ }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function applyTo(page: Page, title: RegExp): Promise<void> {
  await page.goto('/')
  await page.getByRole('link', { name: title }).click()
  await page.getByRole('button', { name: /出撃する/ }).click()
  await expect(page.getByText('出撃登録が完了しました')).toBeVisible()
}

test('探す→出撃→QR で到着→やり切って退勤まで 1 人で進められる', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'ミッションを探す' })).toBeVisible()
  await expect(page.getByRole('link', { name: /客室清掃 12 室/ })).toBeVisible()
  await shot(page, '01-search')

  // ランク B のお試しワーカーには、ランク A・S の案件が「解放」待ちとして見える
  await expect(page.getByText('ランク A 以上で解放')).toBeVisible()
  await page.getByRole('button', { name: /絞り込み/ }).click()
  await page.getByLabel('今のランクで出撃できるものだけ').check()
  await expect(page.getByRole('button', { name: '4 件を見る' })).toBeVisible()
  await shot(page, '02-search-filter-sheet')
  await page.getByRole('button', { name: '4 件を見る' }).click()
  await expect(page.getByText('ランク A 以上で解放')).toHaveCount(0)
  await expect(page.getByText('（絞り込み中）')).toBeVisible()
  await expect(page.getByRole('button', { name: '絞り込み（1）' })).toBeVisible()
  await shot(page, '02-search-filtered')

  await page.getByRole('link', { name: /客室清掃 12 室/ }).click()
  await expect(page.getByRole('heading', { name: 'ミッション詳細' })).toBeVisible()
  await expect(page.getByRole('button', { name: /出撃する/ })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Google マップで場所を見る' })).toHaveAttribute(
    'href',
    /google\.com\/maps\/search\/\?api=1&query=.*%E6%96%B0%E5%AE%BF/,
  )
  // 交通費は報酬とは別に示す
  await expect(page.getByText('＋ 交通費 一律 ¥500')).toBeVisible()
  await shot(page, '03-mission-detail')

  await page.getByRole('button', { name: /出撃する/ }).click()
  await expect(page.getByText('出撃登録が完了しました')).toBeVisible()
  await shot(page, '04-applied')

  await page.getByRole('link', { name: 'ミッション一覧で確認する' }).click()
  await expect(page.getByRole('heading', { name: 'ミッション', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /到着して QR を読み取る/ })).toBeVisible()
  await shot(page, '05-sorties-applied')

  // 企業に連絡を送れる
  await page.getByRole('button', { name: /企業に連絡する/ }).click()
  await expect(page.getByRole('dialog', { name: '企業との連絡' })).toBeVisible()
  await expect(page.getByText(/まだ連絡はありません/)).toBeVisible()
  await page.getByLabel(/企業への連絡/).fill('鍵はどこで受け取ればよいですか')
  await page.getByRole('button', { name: '送る' }).click()
  await expect(page.getByRole('list', { name: 'これまでの連絡' })).toContainText(
    '鍵はどこで受け取ればよいですか',
  )
  await shot(page, '50-chat-worker')
  await page.getByRole('button', { name: '閉じる' }).click()

  await page.getByRole('button', { name: /到着して QR を読み取る/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()

  // 違うコードでは到着にならない
  await page.getByLabel('コードを手で入力する').fill('ZZZZZZ')
  await page.getByRole('button', { name: '到着を記録する' }).click()
  await expect(page.getByText('コードが違います')).toBeVisible()
  await expect(page.getByRole('dialog')).toBeVisible()
  await shot(page, '06-scanner-wrong-code')

  await page.getByLabel('コードを手で入力する').fill(await checkinCodeOf(page, SOON_TITLE))
  await page.getByRole('button', { name: '到着を記録する' }).click()
  // 記録できたことを時刻つきで確かめてから、ミッションに戻る
  await expect(page.getByRole('heading', { name: '到着を記録しました' })).toBeVisible()
  await shot(page, '06-arrived')
  await page.getByRole('button', { name: 'ミッションに戻る' }).click()
  await expect(page.getByRole('button', { name: /作業を終えて退勤する/ })).toBeVisible()
  await expect(page.getByText('働いた時間')).toBeVisible()
  await shot(page, '07-working')

  // 報告がそろう前は、「すべてやり切った」を選べず、理由が出る
  await page.getByRole('button', { name: /作業を終えて退勤する/ }).click()
  await expect(page.getByText('完了チェックが、あと 3 項目')).toBeVisible()
  await expect(page.getByText('作業前・作業後の写真が、あと 2 枚')).toBeVisible()
  await expect(page.getByRole('button', { name: /すべてやり切った/ })).toHaveCount(0)
  await shot(page, '41-checkout-blocked')
  await page.getByRole('button', { name: '報告を続ける' }).click()

  // 現場の報告: 作業前と作業後の写真を撮り、完了チェックを入れる
  const report = page.getByRole('region', { name: '現場の報告' })
  await expect(report.getByText('あと 2 枚')).toBeVisible()
  await report
    .getByLabel('801 号室のベッドの作業前の写真を撮る')
    .setInputFiles('e2e/fixtures/before.jpg')
  await expect(report.getByRole('img', { name: '801 号室のベッドの作業前' })).toBeVisible()
  await report
    .getByLabel('801 号室のベッドの作業後の写真を撮る')
    .setInputFiles('e2e/fixtures/after.jpg')
  await expect(report.getByText('そろいました')).toBeVisible()
  await report.getByLabel('リネンを全室で交換した').check()
  await report.getByLabel('水回りを拭き上げた').check()
  await expect(report.getByText('あと 1 項目')).toBeVisible()
  await report.getByRole('heading', { name: /写真/ }).first().scrollIntoViewIfNeeded()
  await shot(page, '40-report-panel')
  await report.getByLabel('掃除機をかけた').check()
  await expect(report.getByText('すべて済み')).toBeVisible()

  // 想定外のことは、種類を選んで写真つきで企業に知らせる
  await report.getByRole('button', { name: '想定外のことを報告する' }).click()
  await expect(report.getByRole('button', { name: '企業に報告を送る' })).toBeDisabled()
  await report.getByText('汚れがひどい', { exact: true }).click()
  await expect(report.getByText('汚れがひどい（選択中）')).toBeVisible()
  await report.getByLabel(/くわしい内容/).fill('浴室のカビが想定より多く、30 分ほど延長したいです')
  await report.getByLabel('報告に付ける写真を撮る').setInputFiles('e2e/fixtures/before.jpg')
  await expect(report.getByRole('img', { name: '報告に付ける写真' })).toBeVisible()
  await report.getByRole('button', { name: '企業に報告を送る' }).scrollIntoViewIfNeeded()
  await shot(page, '51-irregular-form')
  await report.getByRole('button', { name: '企業に報告を送る' }).click()
  await expect(report.getByText(/報告を送りました/)).toBeVisible()
  await page.getByRole('button', { name: /企業に連絡する/ }).click()
  await expect(page.getByText('想定外の報告: 汚れがひどい')).toBeVisible()
  await shot(page, '52-chat-irregular')
  await page.getByRole('button', { name: '閉じる' }).click()

  // 退勤のときに「やり切った」か「途中で終える」かを選ぶ
  await page.getByRole('button', { name: /作業を終えて退勤する/ }).click()
  await expect(page.getByRole('dialog', { name: '作業はどこまで終わりましたか' })).toBeVisible()
  await expect(page.getByRole('button', { name: /途中で終える/ })).toBeVisible()
  await page.getByText('ひどい', { exact: true }).click()
  await expect(page.getByLabel(/^ひどい/)).toBeChecked()
  await shot(page, '08-checkout-choice')
  await page.getByRole('button', { name: /すべてやり切った/ }).click()
  await expect(page.getByText('企業の確認を待っています')).toBeVisible()
  await expect(page.getByText('完了の申告: ¥7,800')).toBeVisible()
  await shot(page, '09-completed')

  await page.getByRole('link', { name: 'プロフ' }).click()
  await expect(page.getByText('確定したミッション')).toBeVisible()
  // 承認待ちは、確定の件数にも「確定した報酬」にもまだ入らない
  await expect(page.getByText('0件')).toBeVisible()
  await expect(page.getByText('¥0')).toBeVisible()
  await expect(page.getByText('ほかに承認待ち 1 件')).toBeVisible()
  await shot(page, '10-profile')
  // 能力グラフは、評価が無いうちも経験と信頼を出す
  await expect(page.getByRole('img', { name: /スピード 記録なし.*信頼 5.*経験 0.3/ })).toBeVisible()
  await page.getByText('能力グラフ').scrollIntoViewIfNeeded()
  await shot(page, '42-profile-radar')
})

test('途中で終えて退勤すると、働いた時間のぶんの額になる', async ({ page, browser }) => {
  await applyTo(page, /客室清掃 12 室/)
  await page.goto('/sorties')
  await page.getByRole('button', { name: /到着して QR を読み取る/ }).click()
  await page.getByLabel('コードを手で入力する').fill(await checkinCodeOf(page, SOON_TITLE))
  await page.getByRole('button', { name: '到着を記録する' }).click()
  await page.getByRole('button', { name: 'ミッションに戻る' }).click()

  // 作業の途中の計器を写す（同じワーカーの別の画面で、時計だけを開始の 90 分後に進める）
  const later = await browser.newContext({
    storageState: await page.context().storageState(),
    viewport: page.viewportSize(),
    deviceScaleFactor: await page.evaluate(() => window.devicePixelRatio),
    reducedMotion: 'reduce',
  })
  const laterPage = await later.newPage()
  await laterPage.clock.install({ time: Date.now() + 110 * 60 * 1000 })
  await laterPage.goto('/sorties')
  await expect(laterPage.getByText('1 時間 30 分')).toBeVisible()
  await shot(laterPage, '07-working-midway')
  await later.close()

  await page.getByRole('button', { name: /作業を終えて退勤する/ }).click()

  await page.getByRole('button', { name: /途中で終える/ }).click()

  // 到着の直後なので、時間ぶんの額は報酬（¥7,800）よりずっと小さい
  await expect(page.getByText(/途中終了の申告: ¥\d{1,2}$/)).toBeVisible()
  await shot(page, '11-completed-partial')
})

test('ランクが足りない案件は出撃ボタンを押せない', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /大浴場の深夜清掃/ }).click()
  // 押せないボタンは置かず、理由と次にできることを出す
  await expect(page.getByText('ランクが足りないため出撃できません')).toBeVisible()
  await expect(page.getByText('あなたのランクは B です')).toBeVisible()
  await expect(page.getByRole('button', { name: /出撃する/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'ほかのミッションを探す' })).toBeVisible()
  await shot(page, '12-mission-locked')
})

test('出撃を取り消すと、その案件には応募し直せない', async ({ page }) => {
  await applyTo(page, /オフィス定期清掃/)
  await page.goto('/sorties')

  await page.getByRole('button', { name: '出撃を取り消す' }).click()
  await expect(page.getByRole('dialog', { name: '出撃を取り消しますか' })).toBeVisible()
  // 開始まで 24 時間を切っている案件なので、記録に残ると知らせる
  await expect(page.getByText('直前の取り消し」としてプロフィールに記録されます')).toBeVisible()
  await shot(page, '13-cancel-confirm')
  await page.getByRole('button', { name: '取り消す', exact: true }).click()
  await expect(page.getByText('取り消し済み')).toBeVisible()
  await shot(page, '14-sorties-cancelled')

  await page.goto('/')
  await page.getByRole('link', { name: /オフィス定期清掃/ }).click()
  await expect(page.getByText('このミッションは取り消し済みです')).toBeVisible()
  await expect(page.getByRole('button', { name: /出撃する/ })).toHaveCount(0)

  await page.getByRole('link', { name: 'プロフ' }).click()
  await expect(page.getByText('直前の取り消し 1 回')).toBeVisible()
  await shot(page, '15-profile-trust')
})

test('出撃登録が無いときは探すページへ案内する', async ({ page }) => {
  await page.goto('/sorties')
  await expect(page.getByText('出撃登録したミッションはまだありません')).toBeVisible()
  await shot(page, '16-sorties-empty')
  await page.getByRole('link', { name: 'ミッションを探す' }).click()
  await expect(page).toHaveURL('/')
})

test('地図を開いて、金額の札から詳細へ進める', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '地図で探す' }).click()
  await expect(page.getByRole('region', { name: 'ミッションの地図' })).toBeVisible()
  // 同じ建物の 2 件は 1 つの札にまとまる
  const hotel = page.getByRole('button', { name: /ホテル ルミエール新宿 2 件/ })
  const office = page.getByRole('button', { name: /オフィス定期清掃.*¥5,200/ })
  await expect(hotel).toBeVisible()
  await expect(office).toBeVisible()
  // 地図の絵が届くのを少し待ってから撮る（届かなくても札は出る）
  await page.waitForTimeout(4000)
  await shot(page, '17-search-map')

  // 「近さ」で地図の範囲を選ぶだけで、地図に表示している範囲で絞り込まれる
  await changeFilter(page, () => page.getByLabel('近さ').selectOption('map'))
  await expect(page.getByText('（絞り込み中）')).toBeVisible()
  await changeFilter(page, () => page.getByLabel('近さ').selectOption(''))

  // 複数ある場所の札を押すと、その場所の案件だけに絞られる
  await hotel.dispatchEvent('click')
  await expect(page.getByText('（絞り込み中）')).toBeVisible()
  await expect(page.getByRole('link', { name: /スイートルーム特別清掃/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /オフィス定期清掃/ })).toHaveCount(0)

  // 範囲の絞り込みを外すと、ほかの札が戻る
  await changeFilter(page, () => page.getByLabel('近さ').selectOption(''))

  // 1 件の札を押すと詳細が開く
  await office.dispatchEvent('click')
  await expect(page.getByRole('heading', { name: 'ミッション詳細' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /オフィス定期清掃/ })).toBeVisible()
})

test.describe('現在地からの距離で絞り込む', () => {
  // 渋谷駅の近くにいることにする
  test.use({ geolocation: { latitude: 35.658, longitude: 139.7016 }, permissions: ['geolocation'] })

  test('現在地から 1 km 以内を選ぶと、近くの案件だけになる', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('link', { name: /客室清掃 12 室/ })).toBeVisible()

    await changeFilter(page, () => page.getByLabel('近さ').selectOption('near1'))

    await expect(page.getByRole('link', { name: /オフィス定期清掃/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /客室清掃 12 室/ })).toHaveCount(0)
    await expect(page.getByText('（絞り込み中）')).toBeVisible()
    await expect(page.getByText(/現在地から 約 0\.\d km/)).toBeVisible()
    await shot(page, '18-search-near')
  })
})

test('駅名や住所で探し、気になる案件をお気に入りに入れて後から絞れる', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: /客室清掃 12 室/ })).toBeVisible()

  // 駅名（「駅」つき）と都道府県で探せる
  await page.getByLabel('駅名・エリア・住所で探す').fill('浅草駅')
  await expect(page.getByText('（「浅草駅」で検索中）')).toBeVisible()
  await expect(page.getByRole('link', { name: /客室清掃 12 室/ })).toHaveCount(0)
  const found = page.getByRole('listitem').filter({ hasText: '浅草' })
  await expect(found.first()).toBeVisible()
  await shot(page, '30-search-keyword')

  await page.getByLabel('駅名・エリア・住所で探す').fill('北海道')
  await expect(page.getByText('条件に合うミッションがありません')).toBeVisible()
  await shot(page, '32-search-keyword-empty')
  await page.getByLabel('駅名・エリア・住所で探す').fill('東京都')
  await expect(page.getByRole('link', { name: /客室清掃 12 室/ })).toBeVisible()

  // お気に入りに入れて、お気に入りだけに絞る
  const card = page.getByRole('listitem').filter({ hasText: '客室清掃 12 室' }).first()
  await card.getByRole('button', { name: 'お気に入り' }).click()
  await expect(card.getByRole('button', { name: 'お気に入り済み' })).toBeVisible()
  await page.getByLabel('駅名・エリア・住所で探す').fill('')
  await changeFilter(page, () => page.getByLabel('お気に入りに入れたものだけ').check())
  await expect(page.getByRole('listitem').filter({ hasText: '残り' })).toHaveCount(1)
  await shot(page, '31-search-favorites')

  // 詳細でも印が付いていて、外せる
  await page.getByRole('link', { name: /客室清掃 12 室/ }).click()
  await expect(page.getByRole('button', { name: 'お気に入り済み' })).toBeVisible()
  await page.getByRole('button', { name: 'お気に入り済み' }).click()
  await expect(page.getByRole('button', { name: 'お気に入り', exact: true })).toBeVisible()
})
