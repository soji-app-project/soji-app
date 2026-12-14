<script setup lang="ts">
defineProps<{ rank: string; size?: 'sm' | 'lg' }>()
</script>

<template>
  <span class="rank" :class="[`rank--${rank}`, `rank--${size ?? 'sm'}`]">
    <span class="sr-only">ランク</span>{{ rank }}
  </span>
</template>

<style scoped>
.rank {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  font-family: var(--font-hud);
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  border: 1.5px solid currentColor;
  transform: skewX(-8deg);
}

.rank--lg {
  width: 72px;
  height: 72px;
  font-size: 40px;
  border-width: 2px;
}

.rank--C {
  color: var(--text-dim);
}
.rank--B {
  color: var(--ok);
}
.rank--A {
  color: var(--accent);
}
.rank--S {
  color: var(--reward);
}
</style>
