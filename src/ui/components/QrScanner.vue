<script setup lang="ts">
import jsQR from 'jsqr'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { extractCheckinCode, formatTime } from '../lib/format'
import PrimaryButton from './PrimaryButton.vue'

const props = defineProps<{
  busy?: boolean
  error?: string | null
  // 到着を記録できた時刻。入ると確認の表示に切り替わる
  arrivedAt?: number | null
  // 作業の開始時刻（到着が開始より前のとき、いつ始めるかを書くため）
  startsAt?: number | null
  // 見本の企業の案件か（コードを見られる場所を案内する）
  demo?: boolean
}>()
const emit = defineEmits<{ code: [code: string]; close: [] }>()

const video = ref<HTMLVideoElement | null>(null)
const cameraState = ref<'starting' | 'on' | 'unavailable'>('starting')
const manual = ref('')
let stream: MediaStream | null = null
let timer: ReturnType<typeof setInterval> | undefined
const canvas = document.createElement('canvas')
let lastCode = ''
let lastAt = 0

function scanFrame(): void {
  const el = video.value
  if (props.busy || props.arrivedAt || !el || el.readyState < 2 || el.videoWidth === 0) return
  // 読み取りを軽くするため幅 480px に縮めてから解析する
  const scale = Math.min(1, 480 / el.videoWidth)
  canvas.width = Math.round(el.videoWidth * scale)
  canvas.height = Math.round(el.videoHeight * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return
  ctx.drawImage(el, 0, 0, canvas.width, canvas.height)
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const found = jsQR(image.data, image.width, image.height)
  const code = found?.data ? extractCheckinCode(found.data) : ''
  if (code === '') return
  // 失敗しても読み取りは続ける。同じコードは 3 秒あけてから送り直す
  const now = Date.now()
  if (code === lastCode && now - lastAt < 3000) return
  lastCode = code
  lastAt = now
  emit('code', code)
}

function stop(): void {
  clearInterval(timer)
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
}

onMounted(async () => {
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    })
    if (!video.value) return stop()
    video.value.srcObject = stream
    await video.value.play()
    cameraState.value = 'on'
    timer = setInterval(scanFrame, 250)
  } catch {
    cameraState.value = 'unavailable'
  }
})

onBeforeUnmount(stop)

function submitManual(): void {
  const code = extractCheckinCode(manual.value)
  if (code) emit('code', code)
}
</script>

<template>
  <div class="scan" role="dialog" aria-modal="true" aria-labelledby="scan-title">
    <div class="scan__body">
      <!-- 到着を記録できたら、時刻と次にすることを出す -->
      <div v-if="arrivedAt" class="scan__done enter" role="status">
        <span class="scan__check hex hex--on" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="36" height="36">
            <path
              d="M5 12.5l4.5 4.5L19 7.5"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </span>
        <h2 id="scan-title" class="scan__title">到着を記録しました</h2>
        <p class="scan__time num">{{ formatTime(arrivedAt) }}</p>
        <p class="scan__next">
          <template v-if="startsAt && arrivedAt < startsAt">
            作業の開始は {{ formatTime(startsAt) }} です。
          </template>
          <template v-else>作業を始めてください。</template>
          終わったら「作業を終えて退勤する」を押します。
        </p>
        <PrimaryButton @click="emit('close')">ミッションに戻る</PrimaryButton>
      </div>
      <template v-else>
        <div class="scan__head">
          <h2 id="scan-title" class="scan__title">現場の QR を読み取る</h2>
          <button type="button" class="scan__close cut-line" @click="emit('close')">閉じる</button>
        </div>

        <p v-if="cameraState === 'unavailable'" class="scan__fallback">
          カメラを使えません。QR の下に書かれたコードを入力してください
        </p>
        <div v-else class="scan__view">
          <video ref="video" class="scan__video" playsinline muted />
          <div v-if="cameraState === 'on'" class="scan__frame" aria-hidden="true" />
          <p v-else class="scan__msg">カメラを起動しています</p>
        </div>

        <p v-if="demo" class="scan__demo">
          見本の案件です。コードは
          <a class="scan__link" href="/company" target="_blank" rel="noopener">企業管理画面</a>
          （別のタブで開きます）に「見本の企業で管理画面に入る」から入り、「入口に貼る QR
          コードを見る」を開くと、この案件のカードに出ます。
        </p>

        <form class="scan__manual" @submit.prevent="submitManual">
          <label class="scan__label" for="scan-code">コードを手で入力する</label>
          <input
            id="scan-code"
            v-model="manual"
            class="scan__input"
            :class="{ 'scan__input--error': error }"
            :aria-invalid="error ? 'true' : undefined"
            autocomplete="off"
            autocapitalize="characters"
            inputmode="text"
            maxlength="64"
            placeholder="A1B2C3"
          />
          <p v-if="error" class="scan__error" role="alert">{{ error }}</p>
          <PrimaryButton type="submit" :busy="busy" :disabled="manual.trim() === ''">
            到着を記録する
          </PrimaryButton>
        </form>
      </template>
    </div>
  </div>
</template>

<style scoped>
.scan {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: var(--scrim);
}

.scan__body {
  width: 100%;
  max-width: 560px;
  max-height: 100dvh;
  overflow-y: auto;
  padding: var(--space-4) var(--space-4) calc(var(--space-5) + env(safe-area-inset-bottom));
  background: var(--bg-raised);
  border-top: 2px solid var(--accent);
  animation: scan-up var(--dur-enter) var(--ease-out) both;
}

@keyframes scan-up {
  from {
    transform: translateY(24px);
    opacity: 0;
  }
}

.scan__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.scan__title {
  font-size: 19px;
  font-weight: 800;
}

.scan__close {
  min-width: var(--tap-min);
  min-height: var(--tap-min);
  padding: 0 var(--space-3);
  font-size: 14px;
  background: transparent;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
}

.scan__view {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 4 / 3;
  margin-top: var(--space-4);
  overflow: hidden;
  background: var(--bg-inset);
  border: 1px solid var(--line);
}

.scan__video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.scan__frame {
  position: relative;
  width: 56%;
  aspect-ratio: 1;
  /* カメラが動いているあいだの照準は水色（信号の色） */
  border: 3px solid var(--signal);
  box-shadow: 0 0 0 100vmax var(--scrim-soft);
}

.scan__done {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-4) 0;
  text-align: center;
}

.scan__check {
  height: 72px;
}

.scan__time {
  font-size: 40px;
  font-weight: 800;
  line-height: 1.1;
  color: var(--accent);
}

.scan__next {
  margin-bottom: var(--space-3);
  font-size: 14px;
}

.scan__msg {
  position: relative;
  padding: var(--space-4);
  font-size: 14px;
  color: var(--text-dim);
  text-align: center;
}

.scan__fallback {
  margin-top: var(--space-4);
  padding: var(--space-3);
  font-size: 14px;
  color: var(--text);
  background: var(--bg-inset);
  border: 1px solid var(--line);
  border-radius: var(--radius);
}

.scan__demo {
  margin: var(--space-3) 0 0;
  font-size: 14px;
  line-height: 1.7;
  color: var(--text-dim);
}

.scan__link {
  color: var(--accent);
  font-weight: 700;
  text-decoration: underline;
}

.scan__manual {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-top: var(--space-4);
}

.scan__label {
  font-size: 13px;
  color: var(--text-dim);
}

.scan__input {
  height: 56px;
  padding: 0 var(--space-4);
  font-size: 22px;
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  font-family: var(--font-code);
  letter-spacing: 0.12em;
}

.scan__input--error {
  border-color: var(--warn);
  border-width: 2px;
}

.scan__input::placeholder {
  color: var(--line-strong);
}

.scan__error {
  font-size: 14px;
  color: var(--warn);
}
</style>
