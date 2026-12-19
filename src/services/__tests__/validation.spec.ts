import { describe, expect, it } from 'vitest'
import { AxiosError, type AxiosResponse } from 'axios'
import { messageDuChamp, refusHorsDesChamps } from '@/services/validation'

function refus(status: number, data: unknown) {
  return new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
    status,
    data,
  } as AxiosResponse)
}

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

describe('refusHorsDesChamps (refus de l’API sans champ où l’afficher)', () => {
  it('est vrai si un refus 422 porte sur un autre champ que ceux donnés', () => {
    const erreur = refus(422, {
      violations: [
        { propertyPath: 'login', message: 'Ce nom d’utilisateur est déjà utilisé.' },
        { propertyPath: '', message: 'Refus sans champ.' },
      ],
    })

    expect(refusHorsDesChamps(erreur, ['login', 'email'])).toBe(true)
  })

  it('est faux si chaque refus porte sur un des champs donnés, ou pour une autre erreur', () => {
    const erreur = refus(422, {
      violations: [{ propertyPath: 'login', message: 'Ce nom d’utilisateur est déjà utilisé.' }],
    })

    expect(refusHorsDesChamps(erreur, ['login', 'email'])).toBe(false)
    expect(refusHorsDesChamps(refus(500, {}), ['login'])).toBe(false)
  })
})
