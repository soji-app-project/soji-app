# SOJI 開発の決まり

清掃特化型のスポットワークのアプリ。ワーカー（スマホ・コックピット風の画面）と企業（大きな文字・高いコントラストの画面）の 2 種類の利用者がいる。

## コマンド（これ以外を増やさない）

| コマンド              | 用途                                                          |
| --------------------- | ------------------------------------------------------------- |
| `npm run dev`         | 開発サーバ（画面と API と手元の DB がまとめて動く）           |
| `npm run check`       | lint・型検査・単体テスト・API テスト（コミット前に必ず通す）  |
| `npm run e2e`         | 通しテスト。画面写真が `e2e/screenshots/` に出る              |
| `npm run deploy`      | 本番へ反映（ビルド → DB の更新 → 公開）                       |
| `npm run db:generate` | `src/infra/db/schema.ts` を変えたあとにマイグレーションを作る |

## 必ず守ること

1. **依存の向きは外から内へ**。`src/domain` は何も import しない。違反は `npm run lint` が止める（表は `docs/ARCHITECTURE.md`）。
2. **業務のルールは `src/domain` に純粋な関数で書く**。画面・API・DB の層に条件分岐を書き足さない。
3. **ルールを足したら同じコミットでテストを足し、`docs/RULES.md` の表も直す**。テストの書き方は `docs/TESTING.md`。
4. **画面を変えたら `npm run e2e` で画面写真を撮り直し、`ui-visual-reviewer`（Sonnet）に見せる**。指摘の「要修正」が 0 になるまで直す。手順は `/ui-review`。
5. **色・余白の値は `src/ui/styles/tokens.css` だけに書く**。コンポーネントに色コードを直接書かない。
6. **ワーカー向けの API に到着確認コード（`checkinCode`）を出さない**。コードを返す API は合言葉（`SITE_KEY`）で守る。
7. コード中のコメントは日本語で、句点を付けない。
8. 秘密の値（API キーなど）をリポジトリに入れない。このリポジトリは公開されている。

## レビュー

コミットの前に `code-reviewer`、テストを書いたら `test-reviewer` を呼ぶ。基準は `docs/REVIEW.md`。

## 使っている道具の注意

- `@cloudflare/vite-plugin` は 1 系に固定している（2 系は設定ファイルの形式が `cloudflare.config.ts` に変わるため、移るときは Wrangler・テスト用プラグインとまとめて移る）。
- 手元の DB は `.wrangler/` にある。消せば作り直される。
