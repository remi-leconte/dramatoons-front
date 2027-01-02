import type { ProgressState } from '@/types'

export type EtatLecture = Exclude<ProgressState, ''>

// L'ordre est celui des choix proposés à l'écran
export const LIBELLES_ETAT: Record<EtatLecture, string> = {
  reading: 'En cours',
  pause: 'En pause',
  break: 'Pas intéressé',
  completed: 'Terminé',
}

export const libelleEtat = (etat?: ProgressState | null): string =>
  etat ? LIBELLES_ETAT[etat] : ''
