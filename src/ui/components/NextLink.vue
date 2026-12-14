<script setup lang="ts">
defineProps<{ to: string }>()
</script>

<template>
  <RouterLink :to="to" class="next cut"><slot /></RouterLink>
</template>

<style scoped>
.next {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--tap-min);
  padding: 0 var(--space-5);
  font-weight: 800;
  color: var(--accent-ink);
  background: var(--accent);
  border-radius: var(--radius);
}
</style>
