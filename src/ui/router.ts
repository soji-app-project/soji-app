import { createRouter, createWebHistory } from 'vue-router'

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: '/', name: 'search', component: () => import('./pages/SearchPage.vue') },
    {
      path: '/missions/:id',
      name: 'mission',
      component: () => import('./pages/MissionDetailPage.vue'),
      props: true,
    },
    { path: '/sorties', name: 'sorties', component: () => import('./pages/SortiesPage.vue') },
    { path: '/profile', name: 'profile', component: () => import('./pages/ProfilePage.vue') },
    {
      path: '/site',
      name: 'site',
      component: () => import('./pages/SiteMissionsPage.vue'),
      meta: { theme: 'site' },
    },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})
