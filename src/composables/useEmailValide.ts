import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

// Le profil affiche alors pourquoi l'action n'a pas eu lieu, et permet de redemander le lien de validation
export const PROFIL_EMAIL_A_VALIDER = { name: 'profile', query: { raison: 'email-a-valider' } }

export function useEmailValide() {
  const authStore = useAuthStore()
  const router = useRouter()

  // Vrai si l'action peut continuer ; sinon le lecteur part vers son profil
  function exigerEmailValide(): boolean {
    if (authStore.emailValide) return true
    router.push(PROFIL_EMAIL_A_VALIDER)
    return false
  }

  return { exigerEmailValide }
}
