<script setup lang="ts">
defineProps<{ tone?: 'default' | 'accent' | 'dim' }>()
</script>

<template>
  <section class="panel" :class="`panel--${tone ?? 'default'}`">
    <slot />
  </section>
</template>

<style scoped>
.panel {
  position: relative;
  padding: var(--space-4);
  background: var(--bg-raised);
  border: 1px solid var(--line);
  border-radius: var(--radius);
}

/* 左上と右下の角に照準の印を付ける */
.panel::before,
.panel::after {
  content: '';
  position: absolute;
  width: 12px;
  height: 12px;
  border: 2px solid var(--line-strong);
  pointer-events: none;
}

.panel::before {
  top: -1px;
  left: -1px;
  border-right: 0;
  border-bottom: 0;
}

.panel::after {
  right: -1px;
  bottom: -1px;
  border-left: 0;
  border-top: 0;
}

.panel--accent {
  border-color: var(--line-strong);
}

.panel--accent::before,
.panel--accent::after {
  border-color: var(--accent);
}

.panel--dim {
  background: var(--bg-inset);
}
</style>
