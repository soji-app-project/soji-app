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
      component: () => import('./pages/SitePage.vue'),
      meta: { theme: 'site' },
    },
    {
      path: '/company',
      name: 'company',
      component: () => import('./pages/SitePage.vue'),
      meta: { theme: 'site' },
    },
    {
      path: '/company/login',
      name: 'company-login',
      component: () => import('./pages/CompanyAuthPage.vue'),
      meta: { theme: 'site' },
    },
    {
      path: '/company/register',
      name: 'company-register',
      component: () => import('./pages/CompanyAuthPage.vue'),
      meta: { theme: 'site' },
    },
    {
      path: '/company/venues/new',
      name: 'company-venue-new',
      component: () => import('./pages/CompanyVenuePage.vue'),
      meta: { theme: 'site' },
    },
    {
      path: '/company/missions/new',
      name: 'company-mission-new',
      component: () => import('./pages/CompanyMissionPage.vue'),
      meta: { theme: 'site' },
    },
    {
      path: '/company/missions/:id/edit',
      name: 'company-mission-edit',
      component: () => import('./pages/CompanyMissionPage.vue'),
      props: true,
      meta: { theme: 'site' },
    },
    {
      path: '/company/statement',
      name: 'company-statement',
      component: () => import('./pages/CompanyStatementPage.vue'),
      meta: { theme: 'site' },
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('./pages/AdminPage.vue'),
      meta: { theme: 'site' },
    },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})
