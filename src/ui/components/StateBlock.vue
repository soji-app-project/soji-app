<script setup lang="ts">
defineProps<{ loading?: boolean; error?: string | null; empty?: string | null }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <div v-if="loading" class="state" role="status">
    <span class="state__pulse" aria-hidden="true" />
    <span class="hud">Loading</span>
    <span class="sr-only">読み込み中</span>
  </div>
  <div v-else-if="error" class="state state--error" role="alert">
    <p>{{ error }}</p>
    <button type="button" class="state__retry" @click="$emit('retry')">もう一度読み込む</button>
  </div>
  <div v-else-if="empty" class="state">
    <p>{{ empty }}</p>
    <slot />
  </div>
</template>

<style scoped>
.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-6) var(--space-4);
  color: var(--text);
  text-align: center;
  font-size: 15px;
}

.state--error {
  color: var(--warn);
}

.state__pulse {
  width: 40px;
  height: 2px;
  background: var(--accent);
  animation: pulse 1s ease-in-out infinite alternate;
}

.state__retry {
  min-height: var(--tap-min);
  padding: 0 var(--space-5);
  color: var(--text);
  background: transparent;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
}

@keyframes pulse {
  from {
    transform: scaleX(0.3);
    opacity: 0.4;
  }
  to {
    transform: scaleX(1);
    opacity: 1;
  }
}
</style>
