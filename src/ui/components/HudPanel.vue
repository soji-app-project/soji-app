<script setup lang="ts">
// 内容をひとまとまりに囲む面（形と枠は base.css の .plate）
// - default: ふつうのまとまり
// - accent: いま操作する対象（濃い紺の枠）
// - dim: 終わった・取り消したもの（灰色の面）
defineProps<{ tone?: 'default' | 'accent' | 'dim' }>()
</script>

<template>
  <section class="panel plate" :class="`plate--${tone ?? 'default'}`">
    <slot />
  </section>
</template>

<style scoped>
.panel {
  padding: var(--space-4);
}
</style>
