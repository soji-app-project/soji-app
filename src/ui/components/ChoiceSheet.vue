<script setup lang="ts">
// 画面の下から出る確認の枠（選択肢のボタンは呼び出し側が中に置く）
defineProps<{ title: string }>()
defineEmits<{ close: [] }>()
</script>

<template>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
    <div class="sheet__body">
      <div class="sheet__head">
        <h2 id="sheet-title" class="sheet__title">{{ title }}</h2>
        <button type="button" class="sheet__close cut-line cut-line--quiet" @click="$emit('close')">
          閉じる
        </button>
      </div>
      <div class="sheet__content"><slot /></div>
    </div>
  </div>
</template>

<style scoped>
.sheet {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: var(--scrim);
}

.sheet__body {
  width: 100%;
  max-width: 560px;
  max-height: 100dvh;
  overflow-y: auto;
  padding: var(--space-4) var(--space-4) calc(var(--space-5) + env(safe-area-inset-bottom));
  background: var(--bg-raised);
  border-top: 2px solid var(--accent);
  animation: sheet-up var(--dur-enter) var(--ease-out) both;
}

@keyframes sheet-up {
  from {
    transform: translateY(24px);
    opacity: 0;
  }
}

.sheet__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.sheet__title {
  font-size: 19px;
  font-weight: 800;
}

.sheet__close {
  flex-shrink: 0;
  min-width: var(--tap-min);
  min-height: var(--tap-min);
  padding: 0 var(--space-3);
  font-size: 14px;
  background: transparent;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
}

.sheet__content {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-4);
}
</style>
