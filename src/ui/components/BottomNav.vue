<script setup lang="ts">
import AppIcon from './AppIcon.vue'

const items = [
  { to: '/', label: '探す', icon: 'search' },
  { to: '/sorties', label: 'ミッション', icon: 'list' },
  { to: '/profile', label: 'プロフ', icon: 'person' },
] as const
</script>

<template>
  <nav class="nav" aria-label="メインメニュー">
    <RouterLink v-for="item in items" :key="item.to" :to="item.to" class="nav__item">
      <AppIcon :name="item.icon" class="nav__icon" />
      <span class="nav__label">{{ item.label }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.nav {
  position: fixed;
  inset: auto 0 0 0;
  z-index: 10;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  max-width: 560px;
  margin: 0 auto;
  padding-bottom: env(safe-area-inset-bottom);
  background: var(--bg-raised);
  border-top: 1px solid var(--line-strong);
}

.nav__item {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  height: var(--nav-height);
  color: var(--text-dim);
  font-size: 12px;
  font-weight: 600;
}

.nav__icon {
  width: 24px;
  height: 24px;
}

/* 探す（/）は完全一致のときだけ、ほかは配下のページでも現在地として示す */
.nav__item.router-link-exact-active,
.nav__item.router-link-active:not([href='/']) {
  color: var(--accent);
}

.nav__item.router-link-exact-active::before,
.nav__item.router-link-active:not([href='/'])::before {
  content: '';
  position: absolute;
  top: -1px;
  left: 20%;
  right: 20%;
  height: 4px;
  /* いまいる画面の印は水色（信号の色） */
  background: var(--signal);
  clip-path: polygon(0 0, 100% 0, calc(100% - 4px) 100%, 4px 100%);
}
</style>
