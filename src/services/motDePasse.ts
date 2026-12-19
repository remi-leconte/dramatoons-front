import { isAxiosError } from 'axios'

// Les mêmes règles que l'API, qui les applique de toute façon : ici, seulement pour répondre avant l'envoi
const LONGUEUR_MIN = 15
const LONGUEUR_MAX = 1000

/**
 * Message d'un mot de passe choisi de longueur refusée, ou chaîne vide. Le refus d'un mot de passe fuité ne vient
 * que de l'API : messageDuChamp().
 */
export function erreurDeLongueur(motDePasse: string): string {
  // Compte en points de code, comme l'API, et non en unités UTF-16 comme .length
  const longueur = [...motDePasse].length
  if (longueur < LONGUEUR_MIN) return 'Le mot de passe doit contenir au moins 15 caractères.'
  if (longueur > LONGUEUR_MAX) return 'Le mot de passe doit contenir au plus 1 000 caractères.'
  return ''
}

/** Refus 429 du mot de passe actuel : ses essais comptent avec ceux de la connexion. */
export const TROP_DE_TENTATIVES = 'Trop de tentatives. Réessayez dans une minute.'

interface ReponseDeValidation {
  violations?: { propertyPath?: string; message?: string }[]
}

/**
 * Messages d'une réponse 422 de l'API pour un champ, réunis, ou chaîne vide.
 */
export function messageDuChamp(erreur: unknown, champ: string): string {
  if (!isAxiosError<ReponseDeValidation>(erreur) || erreur.response?.status !== 422) return ''
  return (erreur.response.data?.violations ?? [])
    .filter((violation) => violation.propertyPath === champ && violation.message)
    .map((violation) => violation.message)
    .join(' ')
}
