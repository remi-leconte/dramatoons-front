import api from '../../services/api'
import { useAuthStore } from '../../stores/auth'
import { createDefaultProgress, isEmptyProgress } from '@/types/progress'
import type { Webtoon, Progress, ProgressState } from '@/types'
import { signalerErreur } from '@/services/suiviErreurs'

const LEAVE_UNPUBLISHED_MESSAGE =
  "Ce Webtoon n'est plus disponible, vous n'y aurez plus accès si vous arrêtez de le suivre. Continuer ?"

export function losesAccessWithoutProgress(webtoon: Webtoon): boolean {
  return !webtoon.publish && webtoon.creator?.id !== useAuthStore().userId
}

export function confirmLeavingUnpublished(webtoon: Webtoon, progress: Progress): boolean {
  const leaving = !!progress.id && isEmptyProgress(progress) && losesAccessWithoutProgress(webtoon)

  return !leaving || confirm(LEAVE_UNPUBLISHED_MESSAGE)
}

// L'API refuse un suivi vide : il est supprimé au lieu d'être enregistré
export async function saveProgress(
  webtoonId: number | undefined,
  progress: Progress,
): Promise<void> {
  if (isEmptyProgress(progress)) {
    if (progress.id) {
      await api.delete(`/webtoon_users/${progress.id}`, { responseType: 'text' })
      progress.id = undefined
    }
    return
  }

  // Un champ numérique vidé dans le formulaire vaut '' (v-model.number), que l'API refuse
  const payload = {
    state: progress.state || null,
    rate: typeof progress.rate === 'number' ? progress.rate : null,
    bookmark: progress.bookmark || null,
  }

  if (progress.id) {
    await api.patch(`/webtoon_users/${progress.id}`, payload)
  } else {
    if (!webtoonId) throw new Error('Webtoon sans id : impossible de créer son suivi.')
    const response = await api.post<Progress>('/webtoon_users', {
      webtoon: `/webtoons/${webtoonId}`,
      ...payload,
    })
    progress.id = response.data.id
  }
}

// Un enregistrement à la fois par webtoon : sinon un double clic sur un webtoon pas encore suivi envoie deux créations,
// et l'API refuse la seconde. `enregistre` est le dernier état accepté par l'API, auquel revient la vignette après un
// échec. Limite acceptée : la fenêtre d'un webtoon enregistre sans attendre cette file ; l'enregistrer avant la réponse
// d'une création lancée depuis la vignette est refusé
interface FileDEnregistrement {
  enCours: Promise<void>
  enregistre: Progress
}
const files = new Map<number, FileDEnregistrement>()

const memeSuivi = (a: Progress, b: Progress) =>
  a.id === b.id && a.state === b.state && a.rate === b.rate && a.bookmark === b.bookmark

export function useWebtoonProgress() {
  // Renvoie vrai si le webtoon doit disparaître de la bibliothèque (dépublié, plus suivi)
  const changeProgress = async (webtoon: Webtoon, change: Partial<Progress>): Promise<boolean> => {
    webtoon.userProgress ||= createDefaultProgress()
    // Relu après l'affectation : dans une liste réactive, c'est le proxy de Vue qui met la vignette à jour
    const progress = webtoon.userProgress
    const previous = { ...progress }
    Object.assign(progress, change)

    if (!confirmLeavingUnpublished(webtoon, progress)) {
      Object.assign(progress, previous)
      return false
    }

    const enAttente = webtoon.id === undefined ? undefined : files.get(webtoon.id)
    const file: FileDEnregistrement = enAttente ?? {
      enCours: Promise.resolve(),
      enregistre: previous,
    }
    const enregistrer = async () => {
      // Après un échec, le suivi est revenu à l'état accepté : il n'y a plus rien à envoyer
      if (memeSuivi(progress, file.enregistre)) return
      const envoye = { ...progress }
      await saveProgress(webtoon.id, progress)
      file.enregistre = { ...envoye, id: progress.id }
    }
    const enregistrement = enAttente
      ? enAttente.enCours.catch(() => {}).then(enregistrer)
      : enregistrer()
    file.enCours = enregistrement
    if (webtoon.id !== undefined) files.set(webtoon.id, file)

    try {
      await enregistrement
      return !progress.id && losesAccessWithoutProgress(webtoon)
    } catch (error) {
      signalerErreur(error)
      Object.assign(progress, file.enregistre)
      return false
    } finally {
      if (webtoon.id !== undefined && files.get(webtoon.id)?.enCours === enregistrement)
        files.delete(webtoon.id)
    }
  }

  const changeStatus = (webtoon: Webtoon, newState: ProgressState) =>
    changeProgress(webtoon, { state: newState })
  const changeBookmark = (webtoon: Webtoon, newBookmark: number) =>
    changeProgress(webtoon, { bookmark: newBookmark })

  return { changeStatus, changeBookmark }
}
