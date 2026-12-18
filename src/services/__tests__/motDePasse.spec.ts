import { describe, expect, it } from 'vitest'
import { AxiosError, type AxiosResponse } from 'axios'
import { erreurDeLongueur, messageDuChamp } from '@/services/motDePasse'

function refus(status: number, data: unknown) {
  return new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
    status,
    data,
  } as AxiosResponse)
}

describe('erreurDeLongueur (règles de longueur d’un nouveau mot de passe)', () => {
  it('refuse 14 caractères et accepte 15', () => {
    expect(erreurDeLongueur('a'.repeat(14))).toBe(
      'Le mot de passe doit contenir au moins 15 caractères.',
    )
    expect(erreurDeLongueur('a'.repeat(15))).toBe('')
  })

  it('accepte 1 000 caractères et refuse 1 001', () => {
    expect(erreurDeLongueur('a'.repeat(1000))).toBe('')
    expect(erreurDeLongueur('a'.repeat(1001))).toBe(
      'Le mot de passe doit contenir au plus 1 000 caractères.',
    )
  })

  it('compte un emoji pour un caractère, comme l’API', () => {
    expect(erreurDeLongueur('📖'.repeat(15))).toBe('')
    expect(erreurDeLongueur('📖'.repeat(1000))).toBe('')
    expect(erreurDeLongueur('📖'.repeat(8))).not.toBe('')
  })

  it('accepte une phrase de passe avec espaces et accents, sans autre règle', () => {
    expect(erreurDeLongueur(' le héros lit le soir ')).toBe('')
  })
})

describe('messageDuChamp (message de l’API pour un champ)', () => {
  it('donne le message du champ demandé dans un refus 422', () => {
    const erreur = refus(422, {
      violations: [
        { propertyPath: 'login', message: 'Ce nom d’utilisateur est déjà utilisé.' },
        { propertyPath: 'plainPassword', message: 'Ce mot de passe figure dans une fuite.' },
      ],
    })

    expect(messageDuChamp(erreur, 'plainPassword')).toBe('Ce mot de passe figure dans une fuite.')
    expect(messageDuChamp(erreur, 'password')).toBe('')
  })

  it('ne donne rien pour une autre erreur', () => {
    expect(messageDuChamp(refus(500, {}), 'plainPassword')).toBe('')
    expect(messageDuChamp(new Error('panne'), 'plainPassword')).toBe('')
  })
})
