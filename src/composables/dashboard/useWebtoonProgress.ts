import api from '../../services/api'
import { useAuthStore } from '../../stores/auth'
import { createDefaultProgress, isEmptyProgress } from '@/types/progress'
import type { Webtoon, Progress, ProgressState } from '@/types'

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

// Un enregistrement à la fois par suivi : sinon un double clic sur un webtoon pas encore suivi envoie deux créations, et
// l'API refuse la seconde
const enregistrementsEnCours = new WeakMap<Progress, Promise<void>>()

export function useWebtoonProgress() {
  // Renvoie vrai si le webtoon doit disparaître de la bibliothèque (dépublié, plus suivi)
  const changeProgress = async (webtoon: Webtoon, change: Partial<Progress>): Promise<boolean> => {
    const progress = (webtoon.userProgress ||= createDefaultProgress())
    const previous = { ...progress }
    Object.assign(progress, change)

    if (!confirmLeavingUnpublished(webtoon, progress)) {
      Object.assign(progress, previous)
      return false
    }

    // Après un échec, l'enregistrement en attente part du suivi rétabli : une création refusée annule aussi les choix
    // faits entre-temps
    const precedent = enregistrementsEnCours.get(progress)
    const enregistrement = precedent
      ? precedent.catch(() => {}).then(() => saveProgress(webtoon.id, progress))
      : saveProgress(webtoon.id, progress)
    enregistrementsEnCours.set(progress, enregistrement)

    try {
      await enregistrement
      return !progress.id && losesAccessWithoutProgress(webtoon)
    } catch (error) {
      console.error(error)
      // L'id d'un suivi créé par un enregistrement précédent reste valable
      Object.assign(progress, previous, { id: progress.id })
      return false
    } finally {
      if (enregistrementsEnCours.get(progress) === enregistrement)
        enregistrementsEnCours.delete(progress)
    }
  }

  const changeStatus = (webtoon: Webtoon, newState: ProgressState) =>
    changeProgress(webtoon, { state: newState })
  const changeBookmark = (webtoon: Webtoon, newBookmark: number) =>
    changeProgress(webtoon, { bookmark: newBookmark })

  return { changeStatus, changeBookmark }
}
