import { describe, expect, it } from 'vitest'
import { adresseOuNull } from '@/services/email'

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
