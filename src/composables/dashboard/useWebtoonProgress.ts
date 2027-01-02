import api from '../../services/api'
import { useAuthStore } from '../../stores/auth'
import { useWebtoonsStore, type FileDEnregistrement } from '@/stores/webtoons'
import { createDefaultProgress, isEmptyProgress } from '@/types/progress'
import type { Webtoon, Progress, ProgressState } from '@/types'
import { confirmer } from '@/services/confirmation'
import { signalerErreur } from '@/services/suiviErreurs'

export function losesAccessWithoutProgress(webtoon: Webtoon): boolean {
  return !webtoon.publish && webtoon.creator?.id !== useAuthStore().userId
}

export function leavesUnpublished(webtoon: Webtoon, progress: Progress): boolean {
  return !!progress.id && isEmptyProgress(progress) && losesAccessWithoutProgress(webtoon)
}

export function confirmLeaving(): Promise<boolean> {
  return confirmer({
    question:
      "Voulez-vous vraiment arrêter de suivre ce webtoon ? Il n'est plus au catalogue : vous n'y aurez plus accès.",
    bouton: 'Arrêter de suivre',
  })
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

// Arrêts de suivi demandés depuis la vignette, qui attendent la réponse du lecteur
const arretsDemandes = new Map<number, Promise<boolean>>()

const memeSuivi = (a: Progress, b: Progress) =>
  a.id === b.id && a.state === b.state && a.rate === b.rate && a.bookmark === b.bookmark

// Un enregistrement à la fois par webtoon : sinon un double clic sur un webtoon pas encore suivi envoie deux créations,
// et l'API refuse la seconde. À la fin de la file, la vignette prend le dernier état accepté par l'API. Limite acceptée :
// la fenêtre d'un webtoon enregistre sans attendre cette file ; l'enregistrer avant la réponse d'une création lancée
// depuis la vignette est refusé
export function useWebtoonProgress() {
  const webtoons = useWebtoonsStore()
  const { files } = webtoons

  const changeProgress = async (affiche: Webtoon, change: Partial<Progress>): Promise<void> => {
    const echange = webtoons.commencerEchange()
    const { id } = affiche
    // Relu après chaque attente : une liste rechargée pendant la question remplace l'exemplaire que montre la vignette
    let webtoon = affiche

    // Un chapitre choisi juste avant part pendant la question : envoyé tout de suite, il enregistrerait un suivi que le
    // lecteur n'a pas encore décidé de garder
    while (id !== undefined && arretsDemandes.has(id)) {
      if (await arretsDemandes.get(id)) return
      webtoon = webtoons.lire(id) ?? webtoon
    }
    const choisi = { ...(webtoon.userProgress ?? createDefaultProgress()), ...change }
    if (id !== undefined && leavesUnpublished(webtoon, choisi)) {
      const reponse = confirmLeaving()
      arretsDemandes.set(id, reponse)
      const accepte = await reponse
      arretsDemandes.delete(id)
      if (!accepte) return
      webtoon = webtoons.lire(id) ?? webtoon
    }

    webtoon.userProgress ||= createDefaultProgress()
    // Relu après l'affectation : dans une liste réactive, c'est le proxy de Vue qui met la vignette à jour
    const progress = webtoon.userProgress
    const previous = { ...progress }
    Object.assign(progress, change)
    if (webtoon.id !== undefined) echange.oublierRefus(webtoon.id)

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
      if (webtoon.id !== undefined) echange.noterEnregistrement(webtoon.id)
    }
    const enregistrement = enAttente
      ? enAttente.enCours.catch(() => {}).then(enregistrer)
      : enregistrer()
    file.enCours = enregistrement
    if (webtoon.id !== undefined) files.set(webtoon.id, file)

    try {
      await enregistrement
      if (webtoon.id !== undefined && !progress.id && losesAccessWithoutProgress(webtoon))
        echange.retirer(webtoon.id)
    } catch (error) {
      signalerErreur(error)
      Object.assign(progress, file.enregistre)
      if (webtoon.id !== undefined) echange.noterRefus(webtoon.id)
    } finally {
      if (webtoon.id !== undefined && files.get(webtoon.id)?.enCours === enregistrement) {
        files.delete(webtoon.id)
        Object.assign(progress, file.enregistre)
      }
    }
  }

  const changeStatus = (webtoon: Webtoon, newState: ProgressState) =>
    changeProgress(webtoon, { state: newState })
  const changeBookmark = (webtoon: Webtoon, newBookmark: number) =>
    changeProgress(webtoon, { bookmark: newBookmark })

  return { changeStatus, changeBookmark }
}
