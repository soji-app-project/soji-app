<script setup lang="ts">
// 文の意味を一目で補う小さな絵（飾りには使わない。必ず言葉と一緒に置く）
const PATHS = {
  clock:
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 2a7 7 0 1 1 0 14 7 7 0 0 1 0-14Zm-1 2v5.4l3.8 2.3 1-1.7-2.8-1.7V7h-2Z',
  pin: 'M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Zm0 4.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z',
  people:
    'M9 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Zm7 1a3 3 0 1 1 0 6 3 3 0 0 1 0-6ZM9 13c3.3 0 6 1.6 6 4v2H3v-2c0-2.4 2.7-4 6-4Zm7 0c2.8 0 5 1.4 5 3.5V19h-4v-2c0-1.5-.7-2.8-1.9-3.8.3 0 .6-.1.9-.1Z',
  filter: 'M3 5h18v2l-7 7v5l-4 2v-7L3 7V5Z',
  map: 'M9 3 3 5v16l6-2 6 2 6-2V3l-6 2-6-2Zm0 2.2 6 2v11.6l-6-2V5.2Z',
  search:
    'M11 4a7 7 0 1 0 4.2 12.6l4.1 4.1 1.4-1.4-4.1-4.1A7 7 0 0 0 11 4Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z',
  list: 'M4 4h16v16H4V4Zm2 2v12h12V6H6Zm2 2.5h2v2H8v-2Zm4 0h4v2h-4v-2Zm-4 5h2v2H8v-2Zm4 0h4v2h-4v-2Z',
  person: 'M12 3a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 11c4.4 0 8 2.2 8 5v2H4v-2c0-2.8 3.6-5 8-5Z',
} as const

defineProps<{ name: keyof typeof PATHS }>()
</script>

<template>
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="PATHS[name]" /></svg>
</template>

<style scoped>
.icon {
  flex-shrink: 0;
  width: 1.2em;
  height: 1.2em;
  fill: currentColor;
}
</style>
