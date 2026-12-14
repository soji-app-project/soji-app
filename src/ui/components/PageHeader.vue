<script setup lang="ts">
defineProps<{ title: string; back?: boolean }>()
</script>

<template>
  <header class="head">
    <RouterLink v-if="back" to="/" class="head__back cut-line" aria-label="探すに戻る">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M15 4 7 12l8 8 1.4-1.4L9.8 12l6.6-6.6z" />
      </svg>
    </RouterLink>
    <h1 class="head__title">{{ title }}</h1>
    <div class="head__side"><slot /></div>
  </header>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  position: relative;
  min-height: var(--tap-min);
  margin-bottom: var(--space-4);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--line);
}

/* 見出しと本文の区切り。左端を太くして、画面の題名の側を示す */
.head::after {
  position: absolute;
  bottom: -1px;
  left: 0;
  width: 64px;
  height: 4px;
  content: '';
  background: var(--accent);
  clip-path: polygon(0 0, 100% 0, calc(100% - 4px) 100%, 0 100%);
}

.head__back {
  display: grid;
  place-items: center;
  width: var(--tap-min);
  height: var(--tap-min);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
}

.head__back svg {
  width: 24px;
  height: 24px;
  fill: var(--accent);
}

.head__title {
  font-size: 22px;
  font-weight: 800;
  line-height: 1.3;
}

.head__side {
  margin-left: auto;
}
</style>
