// L'API enregistre aussi un champ vide comme « aucune adresse » ; null le dit explicitement
export const adresseOuNull = (saisie: string | null | undefined): string | null =>
  saisie && saisie.trim() !== '' ? saisie : null
