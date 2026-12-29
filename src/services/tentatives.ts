import type { AxiosResponse } from 'axios'

/** Attente d'un refus 429, d'après son en-tête Retry-After (secondes), en minutes entières arrondies au-dessus. */
function attente(reponse: AxiosResponse): string {
  const secondes = Number(reponse.headers['retry-after'])
  if (!Number.isFinite(secondes) || secondes <= 0) return 'plus tard'
  const minutes = Math.ceil(secondes / 60)
  return minutes === 1 ? 'dans une minute' : `dans ${minutes} minutes`
}

/** Message d'un refus 429 de la connexion. */
export function tropDeTentativesDeConnexion(reponse: AxiosResponse): string {
  return `Trop de tentatives de connexion. Réessayez ${attente(reponse)}.`
}

/** Message d'un refus 429 du mot de passe actuel (profil, suppression du compte). */
export function tropDeTentatives(reponse: AxiosResponse): string {
  return `Trop de tentatives. Réessayez ${attente(reponse)}.`
}

/**
 * Message de la limite des changements du compte, si l'API dit par son `type` que c'est elle qui est atteinte, et non
 * celle des essais du mot de passe actuel.
 */
function tropDeModifications(reponse: AxiosResponse): string | null {
  return (reponse.data as { type?: unknown } | undefined)?.type === 'trop-de-modifications'
    ? `Trop de modifications de votre compte. Réessayez ${attente(reponse)}.`
    : null
}

/** Message d'un refus 429 de l'enregistrement du profil. */
export function profilRefuse(reponse: AxiosResponse): string {
  return tropDeModifications(reponse) ?? tropDeTentatives(reponse)
}

/** Message d'un refus 429 du nouveau mot de passe imposé à la connexion. */
export function changementImposeRefuse(reponse: AxiosResponse): string {
  return tropDeModifications(reponse) ?? tropDeTentativesDeConnexion(reponse)
}

/** Message d'un refus 429 d'une limite de tout le site (mot de passe oublié, lien redemandé). */
export function tropDeDemandes(reponse: AxiosResponse): string {
  return `Trop de demandes en ce moment. Réessayez ${attente(reponse)}.`
}

/** Message d'un refus 429 de l'inscription. */
export function tropDInscriptions(reponse: AxiosResponse): string {
  return `Trop d'inscriptions depuis votre connexion. Réessayez ${attente(reponse)}.`
}

/**
 * Message d'un refus 429 du lien de validation redemandé depuis le profil : l'API dit par son `type` si la limite
 * atteinte est celle de l'adresse ou celle de tout le site.
 */
export function lienRefuse(reponse: AxiosResponse): string {
  if ((reponse.data as { type?: unknown } | undefined)?.type === 'trop-de-liens') {
    return tropDeDemandes(reponse)
  }
  return `Un lien a déjà été envoyé récemment à cette adresse. Réessayez ${attente(reponse)}.`
}
