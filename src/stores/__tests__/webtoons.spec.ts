import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import { useWebtoonsStore } from '@/stores/webtoons'
import { useWebtoonProgress } from '@/composables/dashboard/useWebtoonProgress'
import type { Webtoon } from '@/types'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API
vi.mock('@/services/api', () => ({
  default: { post: vi.fn<AppelApi>(), patch: vi.fn<AppelApi>(), delete: vi.fn<AppelApi>() },
}))

const recu = (champs: Partial<Webtoon> = {}): Webtoon => ({
  id: 1,
  title: { title: 'Solo' },
  status: 'ongoing',
  publish: true,
  userProgress: { id: 3, state: 'reading', rate: null, bookmark: 10 },
  ...champs,
})
const suivi = (bookmark: number, rate: number | null = null) => ({
  id: 3,
  state: 'reading' as const,
  rate,
  bookmark,
})

function connecter(id: number) {
  useAuthStore().setUser({ id, login: 'lecteur', roles: ['ROLE_USER'], verified: true })
}

// Réponses de l'API à chaque PATCH, données par le test
function retenirLesEnvois() {
  const envois: { corps: unknown; accepter: () => void; refuser: () => void }[] = []
  vi.mocked(api.patch).mockImplementation(
    (_, corps) =>
      new Promise((resolve, reject) => {
        envois.push({
          corps,
          accepter: () => resolve({ data: {} }),
          refuser: () => reject(new Error('réseau')),
        })
      }),
  )
  return envois
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  setActivePinia(createPinia())
  connecter(7)
})

describe('store des webtoons (réponse d’une liste ou d’une recherche)', () => {
  it('garde l’ordre reçu et remplace l’exemplaire : un suivi absent de la réponse est effacé', () => {
    const store = useWebtoonsStore()
    store.commencerEchange().recevoirListe([recu()])

    const ids = store
      .commencerEchange()
      .recevoirListe([recu({ id: 2 }), recu({ userProgress: undefined })])

    expect(ids).toEqual([2, 1])
    expect(store.lireListe(ids).map((webtoon) => webtoon.id)).toEqual([2, 1])
    expect(store.lire(1)?.userProgress).toBeUndefined()
  })

  it('arrivée pendant un enregistrement de la vignette, elle garde le suivi choisi, dans le même objet', async () => {
    const envois = retenirLesEnvois()
    const store = useWebtoonsStore()
    store.commencerEchange().recevoirListe([recu()])
    const changement = useWebtoonProgress().changeBookmark(store.lire(1)!, 11)
    const affiche = store.lire(1)!.userProgress

    store.commencerEchange().recevoirListe([recu({ readersCount: 4 })])

    expect(store.lire(1)).toMatchObject({ readersCount: 4, userProgress: { bookmark: 11 } })
    expect(store.lire(1)!.userProgress).toBe(affiche)

    envois[0]!.refuser()
    await changement
    expect(store.lire(1)?.userProgress?.bookmark).toBe(10)
  })

  it.each([
    [
      'de la vignette',
      () => {
        vi.mocked(api.patch).mockResolvedValue({ data: {} })
        return useWebtoonProgress().changeBookmark(useWebtoonsStore().lire(1)!, 11)
      },
    ],
    [
      'de la fenêtre',
      async () => useWebtoonsStore().commencerEchange().accepterSuivi(1, suivi(11)),
    ],
  ])(
    'demandée avant la fin d’un enregistrement %s, elle garde le suivi enregistré ; demandée après, elle le remplace',
    async (_, enregistrer) => {
      const store = useWebtoonsStore()
      store.commencerEchange().recevoirListe([recu()])
      const demandeAvant = store.commencerEchange()
      await enregistrer()

      demandeAvant.recevoirListe([recu()])
      expect(store.lire(1)?.userProgress?.bookmark).toBe(11)

      store.commencerEchange().recevoirListe([recu({ userProgress: suivi(20) })])
      expect(store.lire(1)?.userProgress?.bookmark).toBe(20)
    },
  )
})

describe('store des webtoons (échec sur un champ que l’API avait omis, car vide)', () => {
  it.each([
    ['un chapitre', { id: 3, state: 'reading' as const }, { bookmark: 1 }],
    ['un état', { id: 3, bookmark: 10 }, { state: 'pause' as const }],
  ])('%s refusé ne reste pas affiché', async (_, userProgress, change) => {
    const envois = retenirLesEnvois()
    const store = useWebtoonsStore()
    store.commencerEchange().recevoirListe([recu({ userProgress })])
    const { changeStatus, changeBookmark } = useWebtoonProgress()

    const changement =
      'bookmark' in change
        ? changeBookmark(store.lire(1)!, change.bookmark)
        : changeStatus(store.lire(1)!, change.state)
    expect(store.lire(1)?.userProgress).toMatchObject(change)
    envois[0]!.refuser()
    await changement

    expect(store.lire(1)?.userProgress).toMatchObject({
      state: null,
      rate: null,
      bookmark: null,
      ...userProgress,
    })
  })
})

describe('store des webtoons (fenêtre et vignette en même temps)', () => {
  it('le suivi accepté depuis la fenêtre ne remplace pas un choix en cours sur la vignette', async () => {
    const envois = retenirLesEnvois()
    const store = useWebtoonsStore()
    store.commencerEchange().recevoirListe([recu()])
    const changement = useWebtoonProgress().changeStatus(store.lire(1)!, 'pause')

    store.commencerEchange().accepterSuivi(1, suivi(12))
    expect(store.lire(1)?.userProgress?.state).toBe('pause')

    envois[0]!.accepter()
    await changement
    expect(store.lire(1)?.userProgress).toMatchObject({ state: 'pause', bookmark: 10 })
  })

  it('un second choix de la vignette, en attente à ce moment, est quand même envoyé', async () => {
    const envois = retenirLesEnvois()
    const store = useWebtoonsStore()
    store.commencerEchange().recevoirListe([recu()])
    const { changeStatus, changeBookmark } = useWebtoonProgress()
    const premier = changeStatus(store.lire(1)!, 'pause')
    const second = changeBookmark(store.lire(1)!, 11)

    store.commencerEchange().accepterSuivi(1, suivi(12))
    envois[0]!.accepter()
    await premier
    await vi.waitFor(() => expect(envois).toHaveLength(2))
    envois[1]!.accepter()
    await second

    expect(envois[1]!.corps).toEqual({ state: 'pause', rate: null, bookmark: 11 })
    expect(store.lire(1)?.userProgress).toMatchObject({ state: 'pause', bookmark: 11 })
  })

  it('après l’échec de la vignette, c’est le suivi accepté depuis la fenêtre qui s’affiche', async () => {
    const envois = retenirLesEnvois()
    const store = useWebtoonsStore()
    store.commencerEchange().recevoirListe([recu()])
    const changement = useWebtoonProgress().changeStatus(store.lire(1)!, 'pause')

    store.commencerEchange().accepterSuivi(1, suivi(12, 8))
    envois[0]!.refuser()
    await changement

    expect(store.lire(1)?.userProgress).toMatchObject({ state: 'reading', bookmark: 12, rate: 8 })
  })
})

describe('store des webtoons (fin de la session)', () => {
  it('est vidé, et un échange commencé avant n’y écrit plus rien, même pour le compte suivant', () => {
    const store = useWebtoonsStore()
    const ancien = store.commencerEchange()
    ancien.recevoirListe([recu()])

    useAuthStore().clear()
    expect(store.lire(1)).toBeUndefined()
    expect(ancien.recevoirListe([recu()])).toEqual([])
    expect(store.lire(1)).toBeUndefined()

    connecter(8)
    store.commencerEchange().recevoirListe([recu({ userProgress: suivi(1) })])
    ancien.accepterSuivi(1, suivi(99))
    ancien.remplacer(recu({ title: { title: 'Ancien' } }))
    ancien.modifier(1, { image: 'ancienne.jpg' })
    ancien.retirer(1)
    expect(store.lire(1)).toMatchObject({ title: { title: 'Solo' }, userProgress: { bookmark: 1 } })
    expect(store.lire(1)?.image).toBeUndefined()
  })
})
