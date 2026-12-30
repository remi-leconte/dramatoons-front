import { defineStore } from 'pinia'
import { markRaw, ref, watch } from 'vue'
import type { Progress, Webtoon } from '@/types'
import { createDefaultProgress } from '@/types/progress'
import { useAuthStore } from './auth'

// Enregistrements d'un suivi lancés depuis la vignette ; `enregistre` est le dernier état accepté par l'API
export interface FileDEnregistrement {
  enCours: Promise<void>
  enregistre: Progress
}

export const useWebtoonsStore = defineStore('webtoons', () => {
  const authStore = useAuthStore()

  const exemplaires = ref(new Map<number, Webtoon>())
  const files = markRaw(new Map<number, FileDEnregistrement>())
  // Ids des webtoons dont le dernier changement fait sur la vignette a échoué
  const changementsRefuses = ref(new Set<number>())
  const derniersEnregistrements = new Map<number, number>()
  let nombreDEnregistrements = 0
  let session = 0

  const lire = (id: number): Webtoon | undefined => exemplaires.value.get(id)

  const lireListe = (ids: number[]): Webtoon[] =>
    ids.map(lire).filter((webtoon) => webtoon !== undefined)

  const changementRefuse = (id?: number): boolean =>
    id !== undefined && changementsRefuses.value.has(id)

  const ranger = (webtoon: Webtoon) => {
    if (webtoon.id !== undefined) exemplaires.value.set(webtoon.id, webtoon)
  }

  // L'API omet les champs `null` : absents, ils garderaient la valeur refusée quand un échec rend le suivi précédent
  const ajouter = (webtoon: Webtoon) => {
    const suivi = webtoon.userProgress
    ranger({ ...webtoon, userProgress: suivi && { ...createDefaultProgress(), ...suivi } })
  }

  const noterEnregistrement = (id: number) => {
    nombreDEnregistrements += 1
    derniersEnregistrements.set(id, nombreDEnregistrements)
  }

  /**
   * À appeler au début d'un échange avec l'API, dont le résultat s'écrit avec les fonctions rendues : elles ne font plus
   * rien une fois finie la session où l'échange a commencé, sinon il laisserait ses données au compte suivant.
   */
  function commencerEchange() {
    const sessionDeDepart = session
    const enregistrementsAuDepart = nombreDEnregistrements
    const siSessionEnCours =
      <Arguments extends unknown[]>(ecrire: (...args: Arguments) => void) =>
      (...args: Arguments) => {
        if (session === sessionDeDepart) ecrire(...args)
      }

    return {
      /** Renvoie les ids reçus, dans l'ordre */
      recevoirListe(recus: Webtoon[]): number[] {
        if (session !== sessionDeDepart) return []
        return recus.flatMap((recu) => {
          const { id } = recu
          if (id === undefined) return []
          // La réponse peut avoir été préparée avant cet enregistrement
          const suiviPlusRecent =
            files.has(id) || (derniersEnregistrements.get(id) ?? 0) > enregistrementsAuDepart
          if (suiviPlusRecent) ranger({ ...recu, userProgress: lire(id)?.userProgress })
          else ajouter(recu)
          return [id]
        })
      },

      accepterSuivi: siSessionEnCours((id: number, suivi: Progress) => {
        noterEnregistrement(id)
        changementsRefuses.value.delete(id)
        const webtoon = lire(id)
        if (!webtoon) return

        webtoon.userProgress ||= createDefaultProgress()
        const file = files.get(id)
        if (file) {
          // Les valeurs affichées sont des choix du lecteur que la file n'a pas fini d'enregistrer
          file.enregistre = { ...suivi }
          webtoon.userProgress.id = suivi.id
        } else {
          Object.assign(webtoon.userProgress, suivi)
        }
      }),

      noterEnregistrement: siSessionEnCours(noterEnregistrement),

      noterRefus: siSessionEnCours((id: number) => {
        changementsRefuses.value.add(id)
      }),

      oublierRefus: siSessionEnCours((id: number) => {
        changementsRefuses.value.delete(id)
      }),

      /** Webtoon relu en entier, sauf le suivi, que seul accepterSuivi() change */
      remplacer: siSessionEnCours((recu: Webtoon) => {
        const actuel = recu.id === undefined ? undefined : lire(recu.id)
        if (actuel) ranger({ ...recu, userProgress: actuel.userProgress })
      }),

      /** Seulement les champs que l'API vient d'accepter */
      modifier: siSessionEnCours(
        (id: number, champs: Omit<Partial<Webtoon>, 'id' | 'userProgress'>) => {
          const actuel = lire(id)
          if (actuel) ranger({ ...actuel, ...champs })
        },
      ),

      retirer: siSessionEnCours((id: number) => {
        exemplaires.value.delete(id)
      }),
    }
  }

  watch(
    () => authStore.userId,
    () => {
      session += 1
      exemplaires.value.clear()
      files.clear()
      changementsRefuses.value.clear()
      derniersEnregistrements.clear()
    },
    { flush: 'sync' },
  )

  return { exemplaires, files, lire, lireListe, changementRefuse, ajouter, commencerEchange }
})
