// L'API enregistre aussi un champ vide comme « aucune adresse » ; null le dit explicitement
// Affiché sous le champ à l'inscription, et dans le profil dès que le champ change
export const AVERTISSEMENT_EMAIL =
  "Facultatif. Sans adresse email, ou avec une adresse erronée, vous ne pourrez pas récupérer votre mot de passe si vous l'oubliez. Tant que votre adresse n'est pas validée, vous ne pourrez ni créer ni modifier de webtoon."

export const adresseOuNull = (saisie: string | null | undefined): string | null =>
  saisie && saisie.trim() !== '' ? saisie : null
