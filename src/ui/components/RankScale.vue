<script setup lang="ts">
// ランクの目盛り。自分のランクと必要なランクを同じ目盛りの上に並べて、届いているかを見せる
import { computed } from 'vue'
import { RANKS } from '@/domain/rank'

const props = defineProps<{ own: string; required?: string }>()

const ownIndex = computed(() => RANKS.findIndex((r) => r === props.own))
const summary = computed(() =>
  props.required
    ? `必要なランクは ${props.required}、あなたのランクは ${props.own}`
    : `あなたのランクは ${props.own}`,
)
</script>

<template>
  <ol class="scale" role="img" :aria-label="summary">
    <li
      v-for="(rank, index) in RANKS"
      :key="rank"
      class="scale__cell"
      :class="{ 'scale__cell--reached': index <= ownIndex }"
      aria-hidden="true"
    >
      <span class="scale__mark">{{ rank === required ? '必要' : '' }}</span>
      <span class="scale__node">{{ rank }}</span>
      <span class="scale__mark scale__mark--own">{{ rank === own ? 'あなた' : '' }}</span>
    </li>
  </ol>
</template>

<style scoped>
.scale {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  max-width: 260px;
  /* 左端の丸を、ほかの行の値の左端にそろえる */
  margin-left: -16px;
}

.scale__cell {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

/* 目盛りをつなぐ線。自分のランクまでは紺、その先は灰色 */
.scale__cell + .scale__cell::before {
  position: absolute;
  top: calc(18px + 2px + 16px - 1px);
  right: 50%;
  width: 100%;
  height: 2px;
  content: '';
  background: var(--line);
}

.scale__cell--reached + .scale__cell--reached::before {
  background: var(--accent);
}

.scale__mark {
  height: 18px;
  font-size: 12px;
  font-weight: 700;
  line-height: 18px;
  color: var(--text);
}

.scale__mark--own {
  color: var(--accent);
}

.scale__node {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  font-size: 15px;
  font-weight: 800;
  color: var(--text-dim);
  background: var(--bg);
  border: 2px solid var(--line-strong);
  border-radius: 50%;
}

.scale__cell--reached .scale__node {
  color: var(--accent-ink);
  background: var(--accent);
  border-color: var(--accent);
}
</style>
