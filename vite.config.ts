import { fileURLToPath, URL } from 'node:url'
import { cloudflare } from '@cloudflare/vite-plugin'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// 通しテストは開発用とは別の、毎回作り直す DB で動かす
const stateDir = process.env.SOJI_STATE_DIR

export default defineConfig({
  plugins: [vue(), cloudflare(stateDir ? { persistState: { path: stateDir } } : {})],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
})
