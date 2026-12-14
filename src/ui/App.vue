<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import BottomNav from './components/BottomNav.vue'

const route = useRoute()
const isSite = computed(() => route.meta.theme === 'site')
</script>

<template>
  <div v-if="isSite" class="theme-site site">
    <RouterView />
  </div>
  <div v-else class="theme-cockpit cockpit">
    <main class="cockpit__main">
      <RouterView />
    </main>
    <BottomNav />
  </div>
</template>

<style scoped>
.cockpit {
  min-height: 100dvh;
  color: var(--text);
  background:
    linear-gradient(var(--bg-inset) 1px, transparent 1px) 0 0 / 100% 32px,
    linear-gradient(90deg, var(--bg-inset) 1px, transparent 1px) 0 0 / 32px 100%,
    var(--bg);
}

.cockpit__main {
  max-width: 560px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4)
    calc(var(--nav-height) + var(--space-6) + env(safe-area-inset-bottom));
}

.site {
  min-height: 100dvh;
  color: var(--text);
  background: var(--bg);
}
</style>
