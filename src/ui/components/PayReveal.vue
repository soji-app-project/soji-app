<script setup lang="ts">
// 確定した額の表示。その確定を初めて見たときに 1 回だけ数え上げる
// 動きを減らす設定の端末と、2 回目以降は、すぐに額を出す
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { formatYen } from '../lib/format'

const props = defineProps<{ id: string; value: number }>()

const DURATION_MS = 450
const SEEN_KEY = 'soji:seen-pay'
const shown = ref(props.value)
let frame = 0

function markSeenIfNew(): boolean {
  try {
    const seen: string[] = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')
    if (seen.includes(props.id)) return false
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, props.id].slice(-200)))
    return true
  } catch {
    return false
  }
}

onMounted(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!markSeenIfNew() || reduced || props.value <= 0) return
  const startedAt = performance.now()
  shown.value = 0
  const step = (at: number): void => {
    const t = Math.min(1, (at - startedAt) / DURATION_MS)
    // 終わりに向けてゆっくりになる
    shown.value = Math.round(props.value * (1 - (1 - t) ** 3))
    if (t < 1) frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
})

onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <span class="num">
    <span aria-hidden="true">{{ formatYen(shown) }}</span>
    <span class="sr-only">{{ formatYen(value) }}</span>
  </span>
</template>
