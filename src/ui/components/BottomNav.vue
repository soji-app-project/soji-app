<script setup lang="ts">
const items = [
  {
    to: '/',
    label: '探す',
    icon: 'M11 4a7 7 0 1 0 4.2 12.6l4.1 4.1 1.4-1.4-4.1-4.1A7 7 0 0 0 11 4Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z',
  },
  {
    to: '/sorties',
    label: 'ミッション',
    icon: 'M12 2 4 20l8-4 8 4L12 2Zm0 5.2 4.3 9.6-4.3-2.1-4.3 2.1L12 7.2Z',
  },
  {
    to: '/profile',
    label: 'プロフ',
    icon: 'M12 3a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 11c4.4 0 8 2.2 8 5v2H4v-2c0-2.8 3.6-5 8-5Z',
  },
]
</script>

<template>
  <nav class="nav" aria-label="メインメニュー">
    <RouterLink v-for="item in items" :key="item.to" :to="item.to" class="nav__item">
      <svg class="nav__icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="item.icon" /></svg>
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
  fill: currentColor;
}

/* 探す（/）は完全一致のときだけ、ほかは配下のページでも光らせる */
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
  height: 3px;
  background: var(--accent);
}
</style>
