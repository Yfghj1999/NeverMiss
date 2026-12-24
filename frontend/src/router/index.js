import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import { useAuthStore } from '@/stores/auth'


const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
    },
    {
      path: '/search',
      name: 'search',
      component: () => import('../views/SearchView.vue'),
    },
    {
      path: '/auth',
      name: 'auth',
      component: () => import('../views/AuthView.vue'),
    },
    {
      path: '/en-cours',
      name: 'watching',
      component: () => import('../views/WatchingView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/a-suivre',
      name: 'waiting',
      component: () => import('../views/WaitingView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/a-voir',
      name: 'wishlist',
      component: () => import('../views/WishlistView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/deja-vu',
      name: 'watched',
      component: () => import('../views/WatchedView.vue'),
      meta: { requiresAuth: true }, // c'est une page protégée
    },
    {
      path: '/reglages',
      name: 'settings',
      component: () => import('../views/SettingsView.vue'),
      meta: { requiresAuth: true },
    },
    // lien des mails : publique, le jeton du lien remplace la connexion
    {
      path: '/desinscription',
      name: 'unsubscribe',
      component: () => import('../views/UnsubscribeView.vue'),
    },
    // ancienne adresse de la page des favoris
    { path: '/favorites', redirect: '/deja-vu' },
  ],
})

// vérifie la balise meta 
router.beforeEach((to) => {
  const auth = useAuthStore()
  if (to.meta.requiresAuth && !auth.isLoggedIn) {
    return { name: 'auth', query: { redirect: to.fullPath } }
  }
})

export default router
