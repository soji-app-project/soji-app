import { fileURLToPath, URL } from 'node:url'
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) }

export default defineConfig(async () => {
  const migrations = await readD1Migrations(fileURLToPath(new URL('./migrations', import.meta.url)))
  return {
    test: {
      projects: [
        {
          // ドメイン・ユースケース・画面の純粋な関数（Node 上で速く回す）
          resolve: { alias },
          test: {
            name: 'unit',
            environment: 'node',
            include: ['src/**/*.spec.ts'],
            exclude: ['src/**/*.api.spec.ts'],
          },
        },
        {
          // API とリポジトリ実装（Workers の実行環境と本物の D1 で回す）
          resolve: { alias },
          plugins: [
            cloudflareTest({
              wrangler: { configPath: './wrangler.jsonc' },
              miniflare: {
                bindings: {
                  TEST_MIGRATIONS: migrations,
                  DEMO_MODE: 'false',
                  SITE_KEY: 'test-site-key',
                  ADMIN_KEY: 'test-admin-key',
                  COMPANY_INVITE_CODE: 'test-invite-code',
                },
              },
            }),
          ],
          test: {
            name: 'api',
            include: ['src/**/*.api.spec.ts'],
            setupFiles: ['./src/testing/apply-migrations.ts'],
          },
        },
      ],
    },
  }
})
