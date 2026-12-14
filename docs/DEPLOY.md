# 公開の手順（Cloudflare）

画面と API は 1 つの Worker（名前 `soji-app`）、DB は D1（名前 `soji-db`）に置く。

## A. 手元から公開する（最初の 1 回はこれ）

```sh
npx wrangler login              # ブラウザが開くので Cloudflare にログインして許可する
npx wrangler d1 create soji-db  # 本番の DB を作る。表示された database_id を控える
```

`wrangler.jsonc` の `d1_databases` に、控えた ID を書き足してコミットする（ID は秘密の値ではない）。

```jsonc
"d1_databases": [
  { "binding": "DB", "database_name": "soji-db", "database_id": "ここに貼る", "migrations_dir": "migrations" }
]
```

企業ページ（現場に貼る QR の表示）を見るための合言葉を決めて登録する。合言葉はリポジトリに書かない。

```sh
npx wrangler secret put SITE_KEY   # 聞かれたら、長くて推測できない文字列を入力する
```

企業ページは `https://<公開先>/site?key=<合言葉>` で開く。合言葉を登録しないあいだ、公開先では企業ページは表示されない。

ここまでが最初の 1 回だけの準備。以後の公開は次の 1 行で行う。

```sh
npm run deploy
```

`npm run deploy` は、ビルド → 本番の DB へマイグレーション → 公開、の順に行う。終わると `https://soji-app.<アカウントのサブドメイン>.workers.dev` が表示される。

## B. push したら自動で公開されるようにする（Workers Builds）

GitHub の organization の **Owner**（または GitHub Apps Manager の役割）で行う。

1. Cloudflare の管理画面 → Workers & Pages → `soji-app` → Settings → Builds → Connect。
2. GitHub を選び、「Add GitHub account」で organization `soji-app-project` に Cloudflare の GitHub App を入れる。リポジトリは「Only select repositories」で `soji-app` だけを選ぶ。
3. 設定を次のとおりにする。

   | 項目              | 値                                                                    |
   | ----------------- | --------------------------------------------------------------------- |
   | Production branch | `main`                                                                |
   | Build command     | `npm run build`                                                       |
   | Deploy command    | `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy` |

4. 以後は `main` への push で公開される。

Worker の名前は `wrangler.jsonc` の `name`（`soji-app`）と同じでなければビルドが失敗する。

## 管理を複数人で分ける

- GitHub: organization の People で招待し、`soji-app` リポジトリに Admin か Maintain の権限を付ける。
- Cloudflare: 管理画面 → Manage Account → Members で相手のメールアドレスを招待する。個人のログイン情報は共有しない。

## 本番運用を始める前に

`wrangler.jsonc` の `DEMO_MODE` を `"false"` にする（見本の案件の自動補充が止まる）。その前に、企業のログインと案件の登録（フェーズ 2）が要る。

## Claude Code から Cloudflare を操作する

Cloudflare が配っているプラグインを入れると、Claude Code から Cloudflare の MCP サーバ（`https://mcp.cloudflare.com/mcp`）を使える。

```
/plugin marketplace add cloudflare/skills
/plugin install cloudflare@cloudflare
```

入れたあと `/mcp` で Cloudflare にログインする。
