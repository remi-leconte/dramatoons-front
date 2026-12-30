import { expect, it, vi } from 'vitest'
import { chargerPage } from '@/services/reloadOnUpdate'
import {
  demarrerSuiviErreurs,
  ignorerErreursAvantRechargement,
  ignorerFichierIntrouvable,
  suivreCompte,
} from '@/services/suiviErreurs'
import { useAuthStore } from '@/stores/auth'

vi.mock('@/App.vue', () => ({ default: { render: () => null } }))
vi.mock('@/services/api', () => ({
  default: { get: vi.fn<() => Promise<unknown>>(() => Promise.resolve({ data: {} })) },
  COVER_BASE_URL: '',
}))
vi.mock('@/services/reloadOnUpdate', async (original) => ({
  ...(await original<typeof import('@/services/reloadOnUpdate')>()),
  chargerPage: vi.fn<(chemin: string) => void>(),
}))
vi.mock('@/services/suiviErreurs', () => ({
  demarrerSuiviErreurs: vi.fn<() => void>(),
  ignorerErreursAvantRechargement: vi.fn<() => void>(),
  ignorerFichierIntrouvable: vi.fn<(erreur: unknown) => void>(),
  signalerErreur: vi.fn<(erreur: unknown) => void>(),
  suivreCompte: vi.fn<typeof import('@/services/suiviErreurs').suivreCompte>(),
}))

it('branche le suivi des erreurs : démarrage, compte connecté, fichier introuvable et rechargement', async () => {
  document.body.innerHTML = '<div id="app"></div>'
  vi.stubGlobal('scrollTo', vi.fn<() => void>())

  await import('@/main')

  expect(demarrerSuiviErreurs).toHaveBeenCalledOnce()
  const compte = { id: 7, login: 'lecteur', roles: ['ROLE_USER'], verified: true }
  useAuthStore().setUser(compte)
  const [compteSuivi] = vi.mocked(suivreCompte).mock.calls[0]!
  expect(compteSuivi()).toEqual(compte)

  const payload = new TypeError('Failed to fetch dynamically imported module')
  window.dispatchEvent(
    Object.assign(new Event('vite:preloadError', { cancelable: true }), { payload }),
  )

  expect(ignorerFichierIntrouvable).toHaveBeenCalledExactlyOnceWith(payload)
  expect(chargerPage).toHaveBeenCalledOnce()
  expect(vi.mocked(ignorerErreursAvantRechargement).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(chargerPage).mock.invocationCallOrder[0]!,
  )
})
