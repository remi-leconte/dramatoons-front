import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import api from '../services/api'

export interface SessionUser {
  id: number
  login: string
  roles: string[]
}

interface MeResponse {
  id: number
  username: string
  roles: string[]
}

// Laissées par l'ancienne session, qui gardait ses jetons dans le navigateur : un jeton oublié resterait lisible par un script
const ANCIENNES_CLES = ['token', 'refreshToken', 'userId', 'login', 'roles']

export const useAuthStore = defineStore('auth', () => {
  const user = ref<SessionUser | null>(null)
  let chargement: Promise<void> | null = null

  const isAuthenticated = computed(() => user.value !== null)
  const userId = computed(() => user.value?.id ?? null)
  const login = computed(() => user.value?.login ?? null)
  const roles = computed(() => user.value?.roles ?? [])
  const isAdmin = computed(() => roles.value.includes('ROLE_ADMIN'))
  const isModo = computed(() => isAdmin.value || roles.value.includes('ROLE_MODO'))

  function setUser(newUser: SessionUser) {
    user.value = newUser
  }

  function clear() {
    user.value = null
  }

  function loadSession(): Promise<void> {
    for (const cle of ANCIENNES_CLES) localStorage.removeItem(cle)

    chargement ??= api
      .get<MeResponse>('/me', { headers: { Accept: 'application/json' } })
      .then(({ data }) => {
        user.value = { id: data.id, login: data.username, roles: data.roles }
      })
      .catch(() => {
        user.value = null
      })

    return chargement
  }

  // Seule l'API efface le cookie : sans réponse, l'utilisateur est encore connecté
  async function logout() {
    await api.post('/session/logout')
    clear()
  }

  return {
    user,
    userId,
    login,
    roles,
    isAuthenticated,
    isAdmin,
    isModo,
    setUser,
    clear,
    loadSession,
    logout,
  }
})
