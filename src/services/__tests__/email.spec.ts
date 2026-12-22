import { describe, expect, it } from 'vitest'
import { AVERTISSEMENT_EMAIL, adresseOuNull } from '@/services/email'

describe('AVERTISSEMENT_EMAIL (sous le champ de l’email)', () => {
  it('reprend le texte de la règle', () => {
    expect(AVERTISSEMENT_EMAIL).toBe(
      'Facultatif. Sans adresse validée, vous ne recevrez aucun email, pas même pour récupérer votre mot de passe, et vous ne pourrez ni créer ni modifier de webtoon.',
    )
  })
})

describe('adresseOuNull (champ email envoyé à l’API)', () => {
  it.each([
    ['vide', ''],
    ['fait d’espaces', '   '],
    ['null', null],
    ['absent', undefined],
  ])('envoie null pour un champ %s', (_cas, saisie) => {
    expect(adresseOuNull(saisie)).toBeNull()
  })

  it('envoie l’adresse telle quelle', () => {
    expect(adresseOuNull('lecteur@dramatoons.test')).toBe('lecteur@dramatoons.test')
  })
})
