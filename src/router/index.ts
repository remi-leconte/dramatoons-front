import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { PROFIL_EMAIL_A_VALIDER } from '../composables/useEmailValide'
import { signalerErreur } from '@/services/suiviErreurs'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  // Toute page s'ouvre en haut, même avec Précédent, sauf un lien vers une section (#retrait)
  // Après « # », un lien reçu par mail porte ses paramètres, pas une section
  scrollBehavior(to) {
    if (to.hash && !to.meta.lienDeMail) return { el: to.hash, top: 20 }
    return { top: 0 }
  },
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('../views/HomeView.vue'),
    },
    {
      path: '/privacy',
      name: 'privacy-policy',
      component: () => import('../views/PrivacyPolicyView.vue'),
    },
    {
      path: '/mentions-legales',
      name: 'legal-notice',
      component: () => import('../views/LegalNoticeView.vue'),
    },
    {
      path: '/install-tutorial',
      name: 'install-tutorial',
      component: () => import('../views/InstallExtensionTutorialView.vue'),
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/auth/LoginView.vue'),
      meta: { guestOnly: true },
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('../views/auth/RegisterView.vue'),
      meta: { guestOnly: true },
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('../views/auth/ProfileView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/verify',
      name: 'verify',
      component: () => import('../views/auth/VerifyView.vue'),
      meta: { lienDeMail: true },
    },
    {
      path: '/forgot-password',
      name: 'forgot-password',
      component: () => import('../views/auth/ForgotPasswordView.vue'),
      meta: { guestOnly: true },
    },
    {
      path: '/reset-password',
      name: 'reset-password',
      component: () => import('../views/auth/ResetPasswordView.vue'),
      meta: { guestOnly: true, lienDeMail: true },
    },
    {
      path: '/admin',
      component: () => import('../views/admin/AdministrationView.vue'),
      redirect: { name: 'admin-webtoons' },
      meta: { sansMesure: true },
      children: [
        {
          path: 'users',
          name: 'admin-users',
          component: () => import('../views/admin/UserListView.vue'),
          meta: { requiresAuth: true, roles: ['ROLE_ADMIN'] },
        },
        {
          path: 'users/:id',
          name: 'admin-user-detail',
          component: () => import('../views/admin/UserDetailView.vue'),
          meta: { requiresAuth: true, roles: ['ROLE_ADMIN'] },
        },
        {
          path: 'webtoons',
          name: 'admin-webtoons',
          component: () => import('../views/admin/WebtoonListView.vue'),
          meta: { requiresAuth: true, roles: ['ROLE_MODO', 'ROLE_ADMIN'] },
        },
        {
          path: 'webtoons/:id',
          name: 'admin-webtoon-detail',
          component: () => import('../views/admin/WebtoonDetailView.vue'),
          meta: { requiresAuth: true, roles: ['ROLE_MODO', 'ROLE_ADMIN'] },
        },
      ],
    },
  ],
})

router.beforeEach(async (to) => {
  const authStore = useAuthStore()

  try {
    await authStore.loadSession()
  } catch (error) {
    signalerErreur(error)
    window.alert('Impossible de joindre le serveur. Veuillez réessayer.')
    // Sans savoir si l'utilisateur est connecté, une page réservée ne s'ouvre pas
    if (to.matched.some((record) => record.meta.requiresAuth)) return false
  }

  const requiresAuth = to.matched.some((record) => record.meta.requiresAuth)
  const guestOnly = to.matched.some((record) => record.meta.guestOnly)
  const requiredRoles = to.meta.roles as string[] | undefined

  if (requiresAuth && !authStore.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  if (guestOnly && authStore.isAuthenticated) {
    return { name: 'home' }
  }

  if (requiredRoles && requiredRoles.length > 0) {
    const hasRole = authStore.roles.some((role) => requiredRoles.includes(role))

    if (!hasRole) {
      return { name: 'home' }
    }

    if (!authStore.emailValide) {
      return PROFIL_EMAIL_A_VALIDER
    }
  }
})

router.onError((error) => signalerErreur(error))

export default router
