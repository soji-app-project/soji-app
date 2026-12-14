<script setup lang="ts">
defineProps<{ code: string; title: string; back?: boolean }>()
</script>

<template>
  <header class="head">
    <RouterLink v-if="back" to="/" class="head__back" aria-label="探すに戻る">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M15 4 7 12l8 8 1.4-1.4L9.8 12l6.6-6.6z" />
      </svg>
    </RouterLink>
    <div>
      <p class="head__code hud">{{ code }}</p>
      <h1 class="head__title">{{ title }}</h1>
    </div>
    <div class="head__side"><slot /></div>
  </header>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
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
  fill: var(--text);
}

.head__code {
  font-size: 11px;
  color: var(--accent);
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
