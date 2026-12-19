import { isAxiosError } from 'axios'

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

/**
 * Vrai si une réponse 422 de l'API refuse aussi autre chose que ces champs : sans champ où l'afficher, ce refus
 * passe par le message général.
 */
export function refusHorsDesChamps(erreur: unknown, champs: string[]): boolean {
  if (!isAxiosError<ReponseDeValidation>(erreur) || erreur.response?.status !== 422) return false
  return (erreur.response.data?.violations ?? []).some(
    (violation) => !champs.includes(violation.propertyPath ?? ''),
  )
}
