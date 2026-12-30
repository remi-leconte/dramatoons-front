import { AxiosHeaders, type AxiosResponse } from 'axios'
import { describe, expect, it } from 'vitest'
import {
  changementImposeRefuse,
  lienRefuse,
  profilRefuse,
  tropDeDemandes,
  tropDInscriptions,
  tropDeTentatives,
  tropDeTentativesDeConnexion,
} from '@/services/tentatives'

function refus(retryAfter?: string, data: unknown = {}): AxiosResponse {
  return {
    status: 429,
    data,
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

describe('tropDInscriptions et lienRefuse (inscription et lien redemandé, après la limite)', () => {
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
    expect(lienRefuse(refus('30'))).toBe(
      'Un lien a déjà été envoyé récemment à cette adresse. Réessayez dans une minute.',
    )
    expect(lienRefuse(refus('1200'))).toBe(
      'Un lien a déjà été envoyé récemment à cette adresse. Réessayez dans 20 minutes.',
    )
    expect(lienRefuse(refus())).toBe(
      'Un lien a déjà été envoyé récemment à cette adresse. Réessayez plus tard.',
    )
  })

  it('lienRefuse donne le message de la limite du site quand l’API répond le type « trop-de-liens »', () => {
    expect(lienRefuse(refus('720', { type: 'trop-de-liens' }))).toBe(
      'Trop de demandes en ce moment. Réessayez dans 12 minutes.',
    )
    expect(lienRefuse(refus(undefined, { type: 'trop-de-liens' }))).toBe(
      'Trop de demandes en ce moment. Réessayez plus tard.',
    )
    expect(lienRefuse(refus('60', { type: 'lien-deja-envoye' }))).toBe(
      'Un lien a déjà été envoyé récemment à cette adresse. Réessayez dans une minute.',
    )
  })
})

describe('tropDeDemandes et profilRefuse (mot de passe oublié et profil, après la limite)', () => {
  it('tropDeDemandes donne l’attente de la limite du site avec les mêmes variantes que la connexion', () => {
    expect(tropDeDemandes(refus('60'))).toBe(
      'Trop de demandes en ce moment. Réessayez dans une minute.',
    )
    expect(tropDeDemandes(refus('900'))).toBe(
      'Trop de demandes en ce moment. Réessayez dans 15 minutes.',
    )
    expect(tropDeDemandes(refus())).toBe('Trop de demandes en ce moment. Réessayez plus tard.')
  })

  it('profilRefuse donne le message des changements quand l’API répond le type « trop-de-modifications »', () => {
    expect(profilRefuse(refus('30', { type: 'trop-de-modifications' }))).toBe(
      'Trop de modifications de votre compte. Réessayez dans une minute.',
    )
    expect(profilRefuse(refus('3600', { type: 'trop-de-modifications' }))).toBe(
      'Trop de modifications de votre compte. Réessayez dans 60 minutes.',
    )
    expect(profilRefuse(refus(undefined, { type: 'trop-de-modifications' }))).toBe(
      'Trop de modifications de votre compte. Réessayez plus tard.',
    )
  })

  it('profilRefuse garde le message du mot de passe actuel pour un autre refus 429', () => {
    expect(profilRefuse(refus('60'))).toBe('Trop de tentatives. Réessayez dans une minute.')
  })
})

describe('changementImposeRefuse (nouveau mot de passe imposé à la connexion)', () => {
  it('donne le message des changements pour le type « trop-de-modifications », sinon celui des tentatives de connexion', () => {
    expect(changementImposeRefuse(refus('1800', { type: 'trop-de-modifications' }))).toBe(
      'Trop de modifications de votre compte. Réessayez dans 30 minutes.',
    )
    expect(changementImposeRefuse(refus('60'))).toBe(
      'Trop de tentatives de connexion. Réessayez dans une minute.',
    )
  })
})
