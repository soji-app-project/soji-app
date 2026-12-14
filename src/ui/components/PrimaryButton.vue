<script setup lang="ts">
withDefaults(
  defineProps<{ disabled?: boolean; busy?: boolean; sub?: string; type?: 'button' | 'submit' }>(),
  { type: 'button' },
)
</script>

<template>
  <button :type="type" class="primary cut" :disabled="disabled || busy" :aria-busy="busy">
    <span class="primary__label"><slot /></span>
    <span v-if="sub" class="primary__sub">{{ sub }}</span>
  </button>
</template>

<style scoped>
.primary {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 60px;
  padding: var(--space-2) var(--space-4);
  color: var(--accent-ink);
  background: var(--accent);
  border: 0;
  border-radius: var(--radius);
  transition: transform 0.08s ease;
}

.primary:active:not(:disabled) {
  transform: scale(0.98);
}

.primary:disabled {
  color: var(--text-dim);
  background: var(--bg-inset);
  cursor: not-allowed;
}

.primary__label {
  font-size: 18px;
  font-weight: 800;
}

.primary__sub {
  font-size: 12px;
  font-weight: 700;
}
</style>
