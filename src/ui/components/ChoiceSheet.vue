<script setup lang="ts">
// 画面の下から出る確認の枠（選択肢のボタンは呼び出し側が中に置く）
defineProps<{ code: string; title: string }>()
defineEmits<{ close: [] }>()
</script>

<template>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
    <div class="sheet__body">
      <div class="sheet__head">
        <div>
          <p class="hud sheet__code">{{ code }}</p>
          <h2 id="sheet-title" class="sheet__title">{{ title }}</h2>
        </div>
        <button type="button" class="sheet__close" @click="$emit('close')">閉じる</button>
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
  background: rgb(0 0 0 / 0.7);
}

.sheet__body {
  width: 100%;
  max-width: 560px;
  max-height: 100dvh;
  overflow-y: auto;
  padding: var(--space-4) var(--space-4) calc(var(--space-5) + env(safe-area-inset-bottom));
  background: var(--bg-raised);
  border-top: 2px solid var(--accent);
}

.sheet__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
}

.sheet__code {
  font-size: 11px;
  color: var(--accent);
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
