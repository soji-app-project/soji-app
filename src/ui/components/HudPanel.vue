<script setup lang="ts">
// 内容をひとまとまりに囲む面
// - default: ふつうのまとまり
// - accent: いま操作する対象（濃い紺の枠）
// - dim: 終わった・取り消したもの（灰色の面）
defineProps<{ tone?: 'default' | 'accent' | 'dim' }>()
</script>

<template>
  <section class="panel" :class="`panel--${tone ?? 'default'}`">
    <slot />
  </section>
</template>

<style scoped>
.panel {
  padding: var(--space-4);
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: var(--radius);
}

.panel--accent {
  border: 2px solid var(--accent);
}

.panel--dim {
  background: var(--bg-inset);
}
</style>
