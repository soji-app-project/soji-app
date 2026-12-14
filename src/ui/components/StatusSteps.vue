<script setup lang="ts">
import { computed } from 'vue'
import type { AssignmentDto } from '@/contract/api'

// どこまで進んだかを 4 つの点で示す（済んだ点は塗り＋チェック、いまの点は大きく、先の点は白抜き）
const props = defineProps<{ status: AssignmentDto['status'] }>()

const STEPS = [
  { key: 'applied', label: '出撃登録' },
  { key: 'working', label: '到着' },
  { key: 'completed', label: '退勤' },
  { key: 'approved', label: '確定' },
] as const

const current = computed(() => STEPS.findIndex((s) => s.key === props.status))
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
        <span class="steps__dot">
          <svg v-if="i < current" viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.6l4.6-5" /></svg>
        </span>
      </span>
      <span class="steps__label">{{ step.label }}</span>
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
  gap: 4px;
  font-size: 13px;
  color: var(--text-dim);
}

/* 点の大きさが変わっても、線と文字の位置が動かないよう、点は決まった高さの枠に入れる */
.steps__mark {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  height: 24px;
}

/* 点と点をつなぐ線 */
.steps__item + .steps__item::before {
  content: '';
  position: absolute;
  top: 11px;
  right: 50%;
  width: 100%;
  height: 2px;
  background: var(--line);
}

.steps__item--done + .steps__item--done::before {
  background: var(--accent);
}

.steps__dot {
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  background: var(--bg-raised);
  border: 2px solid var(--line-strong);
  border-radius: 50%;
}

.steps__dot svg {
  width: 10px;
  height: 10px;
  fill: none;
  stroke: var(--accent-ink);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.steps__item--done .steps__dot {
  background: var(--accent);
  border-color: var(--accent);
}

.steps__item--now .steps__dot {
  width: 22px;
  height: 22px;
  box-shadow:
    inset 0 0 0 3px var(--bg-raised),
    0 0 0 0 transparent;
}

.steps__item--now {
  color: var(--text);
  font-weight: 700;
}
</style>
