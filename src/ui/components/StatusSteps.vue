<script setup lang="ts">
import { computed } from 'vue'
import type { AssignmentDto } from '@/contract/api'
import { formatTime } from '../lib/format'

// 出撃登録から確定までの進み具合の計器
// 済んだ段は紺の六角形とチェック、いまの段は水色の輪、先の段は白抜きと切れた線で示す
// 到着・退勤・確定は、記録された時刻を下に出す
const props = defineProps<{
  status: AssignmentDto['status']
  times?: { working?: number | null; completed?: number | null; approved?: number | null }
}>()

const STEPS = [
  { key: 'applied', label: '出撃登録' },
  { key: 'working', label: '到着' },
  { key: 'completed', label: '退勤' },
  { key: 'approved', label: '確定' },
] as const

const current = computed(() => STEPS.findIndex((s) => s.key === props.status))

function timeOf(key: (typeof STEPS)[number]['key'], index: number): string {
  if (key === 'applied' || index > current.value) return ''
  const at = props.times?.[key]
  return at ? formatTime(at) : ''
}
</script>

<template>
  <ol class="steps">
    <li
      v-for="(step, i) in STEPS"
      :key="step.key"
      class="steps__item"
      :class="{ 'steps__item--done': i <= current, 'steps__item--now': i === current }"
      :aria-current="i === current ? 'step' : undefined"
    >
      <span class="steps__mark" aria-hidden="true">
        <span
          class="steps__node hex"
          :class="i === current ? 'hex--now' : i < current ? 'hex--on' : ''"
        >
          <svg v-if="i < current" viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.6l4.6-5" /></svg>
        </span>
      </span>
      <span class="steps__label">{{ step.label }}</span>
      <span class="steps__time num">{{ timeOf(step.key, i) }}</span>
    </li>
  </ol>
</template>

<style scoped>
.steps {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  margin: 0;
  padding: 0;
  list-style: none;
}

.steps__item {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  font-size: 13px;
  color: var(--text-dim);
}

/* 印の大きさが変わっても、線と文字の位置が動かないよう、印は決まった高さの枠に入れる */
.steps__mark {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  height: 36px;
  margin-bottom: 2px;
}

/* 印と印をつなぐ線。まだ進んでいない区間は切れた線にする */
.steps__item + .steps__item::before {
  content: '';
  position: absolute;
  top: 16px;
  right: calc(50% + 20px);
  width: calc(100% - 40px);
  height: 4px;
  background: repeating-linear-gradient(90deg, var(--line-strong) 0 6px, transparent 6px 10px);
}

.steps__item--done + .steps__item--done::before {
  right: 50%;
  width: 100%;
  background: var(--accent);
}

.steps__node {
  height: 24px;
}

.steps__node svg {
  width: 11px;
  height: 11px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.steps__item--now .steps__node {
  height: 36px;
}

.steps__item--done {
  color: var(--text);
}

.steps__item--now .steps__label {
  font-weight: 800;
  color: var(--accent);
}

.steps__time {
  min-height: 18px;
  font-size: 12px;
  line-height: 18px;
  color: var(--text-dim);
}
</style>
