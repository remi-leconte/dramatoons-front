import { computed } from 'vue'
import { useRoute } from 'vue-router'

/**
 * Paramètres d'un lien reçu par mail écrits après « # », que le navigateur n'envoie pas au serveur ; `null` s'ils n'y
 * sont pas. Ils changent sans rechargement de la page quand un autre lien est collé dans le même onglet.
 */
export function useFragmentDuLien() {
  const route = useRoute()

  return computed(() => {
    if (!route.hash) return null
    // route.hash est déjà décodé : un « + » du jeton y serait relu comme une espace
    const parametres = new URLSearchParams(window.location.hash.slice(1))
    return parametres.has('token') ? parametres : null
  })
}
