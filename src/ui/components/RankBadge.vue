<script setup lang="ts">
// ランクの印。必要なランクが高い（A・S）ものは紺の塗りにして、一覧で見分けやすくする
defineProps<{ rank: string; size?: 'sm' | 'lg' }>()
</script>

<template>
  <span class="rank" :class="[`rank--${rank}`, `rank--${size ?? 'sm'}`]">
    <span class="rank__label">ランク</span>
    <span class="rank__letter">{{ rank }}</span>
  </span>
</template>

<style scoped>
.rank {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  padding: 2px 10px;
  font-weight: 700;
  line-height: 1.5;
  color: var(--accent);
  white-space: nowrap;
  border: 1.5px solid var(--accent);
  border-radius: 999px;
}

.rank__label {
  font-size: 12px;
}

.rank__letter {
  font-size: 15px;
}

.rank--lg {
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0;
  width: 76px;
  height: 76px;
  padding: 0;
  border-width: 2px;
  border-radius: 50%;
}

.rank--lg .rank__letter {
  font-size: 34px;
  line-height: 1.1;
}

.rank--C {
  color: var(--text-dim);
  border-color: var(--line-strong);
}

.rank--A,
.rank--S {
  color: var(--accent-ink);
  background: var(--accent);
}
</style>
