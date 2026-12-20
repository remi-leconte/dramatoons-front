import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { isAxiosError } from 'axios'
import api from '../services/api'
import type { SessionUser } from '@/types'

interface MeResponse {
  id: number
  username: string
  roles: string[]
  verified: boolean
}

// Laissées par l'ancienne session, qui gardait ses jetons dans le navigateur : un jeton oublié resterait lisible par un script.
// Temporaire, à retirer avec remi-leconte/dramatoons-workspace#13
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
  const emailValide = computed(() => user.value?.verified === true)

  function setUser(newUser: SessionUser) {
    user.value = newUser
  }

  function clear() {
    user.value = null
  }

  function loadSession(): Promise<void> {
    if (chargement) return chargement

    for (const cle of ANCIENNES_CLES) localStorage.removeItem(cle)
    chargement = api
      .get<MeResponse>('/me', { headers: { Accept: 'application/json' } })
      .then(({ data }) => {
        user.value = {
          id: data.id,
          login: data.username,
          roles: data.roles,
          verified: data.verified,
        }
      })
      .catch((error: unknown) => {
        // Une panne ne dit pas si la session est finie : la prochaine navigation redemandera
        if (!isAxiosError(error) || error.response?.status !== 401) {
          chargement = null
          throw error
        }
        user.value = null
      })

    return chargement
  }

  // Après une validation de l'email, que le compte gardé en mémoire ignore
  function reloadSession(): Promise<void> {
    chargement = null
    return loadSession()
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
    emailValide,
    setUser,
    clear,
    loadSession,
    reloadSession,
    logout,
  }
})
