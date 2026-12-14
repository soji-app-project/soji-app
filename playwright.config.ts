import { defineConfig, devices } from '@playwright/test'

const PORT = 5180
const STATE_DIR = '.wrangler/e2e-state'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    trace: 'retain-on-failure',
    // 画面写真が動きの途中で写らないよう、動きを減らす設定で動かす
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    // ワーカー側はスマホの縦画面で確かめる
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /worker.*\.e2e\.ts/ },
    {
      name: 'desktop',
      use: { viewport: { width: 1280, height: 900 } },
      testMatch: /site.*\.e2e\.ts/,
    },
  ],
  webServer: {
    command: `rm -rf ${STATE_DIR} && wrangler d1 migrations apply DB --local --persist-to ${STATE_DIR} && vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    env: { SOJI_STATE_DIR: STATE_DIR },
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
