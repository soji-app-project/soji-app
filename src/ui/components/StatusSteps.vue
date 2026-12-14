<script setup lang="ts">
import { computed } from 'vue'
import type { AssignmentDto } from '@/contract/api'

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
      <span class="steps__dot" aria-hidden="true" />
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
  gap: 6px;
  font-size: 13px;
  color: var(--text-dim);
}

/* 点と点をつなぐ線 */
.steps__item + .steps__item::before {
  content: '';
  position: absolute;
  top: 5px;
  right: 50%;
  width: 100%;
  height: 2px;
  background: var(--line);
}

.steps__item--done + .steps__item--done::before {
  background: var(--accent);
}

.steps__dot {
  position: relative;
  z-index: 1;
  width: 12px;
  height: 12px;
  background: var(--bg-raised);
  border: 2px solid var(--line-strong);
  transform: rotate(45deg);
}

.steps__item--done .steps__dot {
  background: var(--accent);
  border-color: var(--accent);
}

.steps__item--now .steps__dot {
  /* 現在地は一回り大きくし、外側に輪を付ける */
  width: 16px;
  height: 16px;
  margin-top: -2px;
  box-shadow:
    0 0 0 3px var(--bg-raised),
    0 0 0 5px var(--accent);
}

.steps__item--now {
  color: var(--text);
  font-weight: 700;
}
</style>
