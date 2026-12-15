# 公開の手順（Cloudflare）

画面と API は 1 つの Worker（名前 `soji-app`）、DB は D1（名前 `soji-db`）に置く。

## A. push したら自動で公開されるようにする（Workers Builds。これが基本）

手元のコマンドは使わない。作業はすべて Cloudflare の管理画面（<https://dash.cloudflare.com>）で行う。画面の文言は Cloudflare の更新で少し変わることがある。

### 1. DB を作る（済み）

左のメニュー → Storage & Databases → D1 SQL Database → Create Database で `soji-db` を作り、Database ID を `wrangler.jsonc` の `database_id` に書く（ID は秘密の値ではない）。

### 2. リポジトリをつなぐ

GitHub の organization の **Owner**（または GitHub Apps Manager の役割）のアカウントで GitHub にログインしたブラウザで行う。

1. Workers & Pages の画面で、青い **Create application** を押す。
2. **From Git repository** → **Connect GitHub** を選ぶ。別の窓で GitHub が開くので、入れる先に organization `soji-app-project` を選び、**Only select repositories** で `soji-app` だけを選んで入れる。
3. Cloudflare の画面に戻り、一覧から `soji-app` を選ぶ。
4. 設定の画面で次のとおりに入れ、**Save and Deploy** を押す。書いていない欄は初めの値のままにする。

   | 項目           | 値                                                                      |
   | -------------- | ----------------------------------------------------------------------- |
   | 名前           | `soji-app`（`wrangler.jsonc` の `name` と同じ。違うとビルドが失敗する） |
   | Git branch     | `main`                                                                  |
   | Build command  | `npm run build`                                                         |
   | Deploy command | `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy`   |

5. Cloudflare が自動で作るビルド用の API トークンには D1 の権限が入っていないので、最初のビルドは DB の更新のところで失敗する。右上の人の印 → **My Profile** → **API Tokens** で、いま作られたビルド用のトークンを編集し、権限に **Account / D1 / Edit** を足して保存する。
6. Workers & Pages → `soji-app` → Deployments で、失敗したビルドをやり直す。終わると公開先 `https://soji-app.<アカウントのサブドメイン>.workers.dev` で開ける。以後は `main` への push で公開される。

### 3. 企業ページの合言葉を登録する

1. Workers & Pages の一覧で `soji-app` を押し、上のタブの **Settings** を開く。
2. **Variables and Secrets** の **Add** を押す。
3. Type を **Secret**、Variable name を `SITE_KEY`、Value を長くて推測できない文字列にして **Deploy** を押す。合言葉はリポジトリに書かない。

企業ページは `https://<公開先>/site?key=<合言葉>` で開く。合言葉を登録しないあいだ、公開先では企業ページは表示されない。

### 3-2. 運営の管理画面の合言葉を登録する

3 と同じ手順で、`ADMIN_KEY` を Secret として登録する。**`SITE_KEY`・`COMPANY_INVITE_CODE` とは必ず別の値にし、企業やお試しの相手には渡さない**（全ワーカーと全企業の一覧、やり取りの閲覧、スタミナ・ランク・本人確認の書き換えができる）。

運営の管理画面は `https://<公開先>/admin?key=<運営の合言葉>` で開く。登録していないあいだ、公開先では運営の管理画面は表示されない。

### 4. 企業に渡す登録コードを決める

企業が `/company/register` でアカウントを作るには、登録コードが要る。3 と同じ手順で、`COMPANY_INVITE_CODE` を Secret として登録する。運営の合言葉（`SITE_KEY`）とは必ず別の値にする（同じ値にすると、登録コードを受け取った企業が運営のページを開けてしまう）。登録していないあいだ、公開先では企業の登録はできない。

### 結果を見る場所

Workers & Pages → `soji-app` → **Deployments** タブ。失敗したビルドは行を押すと記録が読める。

## B. 手元から公開する（自動の公開が使えないとき）

```sh
npx wrangler login                 # ブラウザが開くので Cloudflare にログインして許可する
npx wrangler secret put SITE_KEY   # 合言葉を登録していないときだけ
npm run deploy                     # ビルド → 本番の DB へマイグレーション → 公開
```

## 管理を複数人で分ける

- GitHub: organization の People で招待し、`soji-app` リポジトリに Admin か Maintain の権限を付ける。
- Cloudflare: 管理画面 → Manage Account → Members で相手のメールアドレスを招待する。個人のログイン情報は共有しない。

## 本番運用を始める前に

`wrangler.jsonc` の `DEMO_MODE` を `"false"` にする。次の 3 つが止まる。

- 見本の案件の自動補充
- 見本の企業の入口（`/company/login` の「登録せずに試す」）
- 見本の企業としてすでに入っている人の操作（ログインの印が残っていても通らない）

見本の企業が掲載した案件は DB に残り、ワーカーの検索に出続ける。切り替えたら、Cloudflare の管理画面の D1（`soji-db`）の Console で次の 2 文を実行して片づける。

```sql
UPDATE missions SET closed_at = unixepoch() * 1000 WHERE company_id = 'demo-company' AND closed_at IS NULL;
DELETE FROM company_sessions WHERE company_id = 'demo-company';
```

## Claude Code から Cloudflare を操作する

Cloudflare が配っているプラグインを入れると、Claude Code から Cloudflare の MCP サーバ（`https://mcp.cloudflare.com/mcp`）を使える。

```
/plugin marketplace add cloudflare/skills
/plugin install cloudflare@cloudflare
```

入れたあと `/mcp` で Cloudflare にログインする。
