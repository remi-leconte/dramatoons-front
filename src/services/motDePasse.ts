// Les mêmes règles que l'API, qui les applique de toute façon : ici, seulement pour répondre avant l'envoi
const LONGUEUR_MIN = 15
const LONGUEUR_MAX = 1000

/**
 * Message d'un mot de passe choisi de longueur refusée, ou chaîne vide. Le refus d'un mot de passe fuité ne vient
 * que de l'API : messageDuChamp() de validation.ts.
 */
export function erreurDeLongueur(motDePasse: string): string {
  // Compte comme l'API : en points de code, et non en unités UTF-16 comme .length, accents mis en NFC
  const longueur = [...motDePasse.normalize('NFC')].length
  if (longueur < LONGUEUR_MIN) return 'Le mot de passe doit contenir au moins 15 caractères.'
  if (longueur > LONGUEUR_MAX) return 'Le mot de passe doit contenir au plus 1 000 caractères.'
  return ''
}

/** Message d'un refus 429 du mot de passe actuel. */
export const TROP_DE_TENTATIVES = 'Trop de tentatives. Réessayez dans une minute.'
