// L'API enregistre aussi un champ vide comme « aucune adresse » ; null le dit explicitement
export const adresseOuNull = (saisie: string | null | undefined): string | null =>
  saisie && saisie.trim() !== '' ? saisie : null

export const AVERTISSEMENT_EMAIL =
  'Facultatif. Sans adresse validée, vous ne recevrez aucun email, pas même pour récupérer votre mot de passe, et vous ne pourrez ni créer ni modifier de webtoon.'
