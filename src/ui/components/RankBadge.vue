<script setup lang="ts">
// ランクの印。六角形の中にランクの文字を置く。どのランクも同じ見た目にする
defineProps<{ rank: string; size?: 'sm' | 'lg' }>()
</script>

<template>
  <span class="rank" :class="`rank--${size ?? 'sm'}`">
    <span class="rank__label">ランク</span>
    <span class="rank__hex hex hex--on">{{ rank }}</span>
  </span>
</template>

<style scoped>
.rank {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
  color: var(--accent);
  white-space: nowrap;
}

.rank__label {
  font-size: 12px;
}

.rank__hex {
  height: 28px;
  font-size: 14px;
  font-weight: 800;
  line-height: 1;
}

.rank--lg {
  flex-direction: column;
  gap: 2px;
}

.rank--lg .rank__hex {
  height: 80px;
  font-size: 36px;
}
</style>
