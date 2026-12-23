import { AxiosHeaders, type AxiosResponse } from 'axios'
import { describe, expect, it } from 'vitest'
import {
  lienDejaEnvoye,
  tropDInscriptions,
  tropDeTentatives,
  tropDeTentativesDeConnexion,
} from '@/services/tentatives'

function refus(retryAfter?: string): AxiosResponse {
  return {
    status: 429,
    data: {},
    headers: new AxiosHeaders(retryAfter === undefined ? {} : { 'retry-after': retryAfter }),
  } as AxiosResponse
}

describe('tropDeTentativesDeConnexion (refus de la connexion après trop d’essais)', () => {
  it('annonce une minute pour une attente d’une minute ou moins', () => {
    expect(tropDeTentativesDeConnexion(refus('60'))).toBe(
      'Trop de tentatives de connexion. Réessayez dans une minute.',
    )
    expect(tropDeTentativesDeConnexion(refus('1'))).toBe(
      'Trop de tentatives de connexion. Réessayez dans une minute.',
    )
  })

  it('annonce les minutes entières, arrondies au-dessus, pour une attente plus longue', () => {
    expect(tropDeTentativesDeConnexion(refus('61'))).toBe(
      'Trop de tentatives de connexion. Réessayez dans 2 minutes.',
    )
    expect(tropDeTentativesDeConnexion(refus('3720'))).toBe(
      'Trop de tentatives de connexion. Réessayez dans 62 minutes.',
    )
  })

  it('dit « plus tard » sans attente lisible', () => {
    expect(tropDeTentativesDeConnexion(refus())).toBe(
      'Trop de tentatives de connexion. Réessayez plus tard.',
    )
    expect(tropDeTentativesDeConnexion(refus('Wed, 21 Oct 2026 07:28:00 GMT'))).toBe(
      'Trop de tentatives de connexion. Réessayez plus tard.',
    )
  })
})

describe('tropDeTentatives (refus du mot de passe actuel après trop d’essais)', () => {
  it('annonce l’attente comme à la connexion', () => {
    expect(tropDeTentatives(refus('45'))).toBe('Trop de tentatives. Réessayez dans une minute.')
    expect(tropDeTentatives(refus('3601'))).toBe('Trop de tentatives. Réessayez dans 61 minutes.')
    expect(tropDeTentatives(refus())).toBe('Trop de tentatives. Réessayez plus tard.')
  })
})

describe('tropDInscriptions et lienDejaEnvoye (inscription et lien redemandé, après la limite)', () => {
  it('donnent l’attente avec les mêmes variantes que la connexion', () => {
    expect(tropDInscriptions(refus('60'))).toBe(
      "Trop d'inscriptions depuis votre connexion. Réessayez dans une minute.",
    )
    expect(tropDInscriptions(refus('3601'))).toBe(
      "Trop d'inscriptions depuis votre connexion. Réessayez dans 61 minutes.",
    )
    expect(tropDInscriptions(refus())).toBe(
      "Trop d'inscriptions depuis votre connexion. Réessayez plus tard.",
    )
    expect(lienDejaEnvoye(refus('30'))).toBe(
      'Un lien a déjà été envoyé récemment à cette adresse. Réessayez dans une minute.',
    )
    expect(lienDejaEnvoye(refus('1200'))).toBe(
      'Un lien a déjà été envoyé récemment à cette adresse. Réessayez dans 20 minutes.',
    )
    expect(lienDejaEnvoye(refus())).toBe(
      'Un lien a déjà été envoyé récemment à cette adresse. Réessayez plus tard.',
    )
  })
})
