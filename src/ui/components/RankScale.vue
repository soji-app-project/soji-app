<script setup lang="ts">
// ランクの目盛り（六角形の印）。届いている所までを紺で塗り、必要なランクを水色の輪で囲んで、届いているかを見せる
// 必要なランクを渡さないとき（プロフィール）は、自分のランクを水色の輪で囲む
import { computed } from 'vue'
import { RANKS } from '@/domain/rank'

const props = defineProps<{ own: string; required?: string }>()

const ownIndex = computed(() => RANKS.findIndex((r) => r === props.own))
// 水色の輪で囲むランク
const ringed = computed(() => props.required ?? props.own)

function nodeClass(rank: string, index: number): string {
  const reached = index <= ownIndex.value
  if (rank === ringed.value) return reached ? 'hex--now' : 'scale__node--target'
  return reached ? 'hex--on' : ''
}
const summary = computed(() =>
  props.required
    ? `必要なランクは ${props.required}、あなたのランクは ${props.own}`
    : `あなたのランクは ${props.own}`,
)
</script>

<template>
  <ol class="scale" :class="{ 'scale--plain': !required }" role="img" :aria-label="summary">
    <li
      v-for="(rank, index) in RANKS"
      :key="rank"
      class="scale__cell"
      :class="{ 'scale__cell--reached': index <= ownIndex }"
      aria-hidden="true"
    >
      <span v-if="required" class="scale__mark">{{ rank === required ? '必要' : '' }}</span>
      <span class="scale__slot">
        <span class="scale__node hex" :class="nodeClass(rank, index)">{{ rank }}</span>
      </span>
      <span class="scale__mark scale__mark--own">{{ rank === own ? 'あなた' : '' }}</span>
    </li>
  </ol>
</template>

<style scoped>
.scale {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  max-width: 260px;
  /* 左端の印を、ほかの行の値の左端にそろえる */
  margin-left: -14px;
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
  top: calc(var(--scale-top, 20px) + 20px - 2px);
  right: calc(50% + 20px);
  width: calc(100% - 40px);
  height: 4px;
  content: '';
  background: repeating-linear-gradient(90deg, var(--line-strong) 0 6px, transparent 6px 10px);
}

.scale__cell--reached + .scale__cell--reached::before {
  right: 50%;
  width: 100%;
  background: var(--accent);
}

.scale--plain {
  --scale-top: 0px;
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

.scale__slot {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  height: 40px;
}

.scale__node {
  height: 30px;
  font-size: 14px;
  font-weight: 800;
  color: var(--text-dim);
}

.scale__node.hex--on,
.scale__node.hex--now {
  color: var(--accent-ink);
}

/* まだ届いていない必要なランク。輪だけ水色で、中は白いまま */
.scale__node--target {
  --hex-color: var(--signal);
  --hex-w: 3px;

  color: var(--text);
}

.scale__node.hex--now,
.scale__node--target {
  height: 40px;
  font-size: 16px;
}
</style>
