import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, reactive } from 'vue'
import api from '@/services/api'
import { confirmer } from '@/services/confirmation'
import { useAuthStore } from '@/stores/auth'
import { useWebtoonsStore } from '@/stores/webtoons'
import { createDefaultUser } from '@/types/user'
import { createDefaultWebtoon, type Webtoon } from '@/types/webtoon'
import {
  leavesUnpublished,
  losesAccessWithoutProgress,
  saveProgress,
  useWebtoonProgress,
} from '@/composables/dashboard/useWebtoonProgress'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API : chaque appel est simulé et vérifié
vi.mock('@/services/api', () => ({
  default: { post: vi.fn<AppelApi>(), patch: vi.fn<AppelApi>(), delete: vi.fn<AppelApi>() },
}))
vi.mock('@/services/confirmation', async (original) => ({
  ...(await original<typeof import('@/services/confirmation')>()),
  confirmer: vi.fn<typeof confirmer>(),
}))

const UTILISATEUR = 7
const AUTRE = 8

function webtoon(publie: boolean, createur: number): Webtoon {
  return {
    ...createDefaultWebtoon(),
    id: 5,
    publish: publie,
    creator: { ...createDefaultUser(), id: createur },
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  setActivePinia(createPinia())
  useAuthStore().setUser({
    id: UTILISATEUR,
    login: 'lecteur',
    roles: ['ROLE_USER'],
    verified: true,
  })
})

describe('saveProgress', () => {
  it('un nouveau suivi est créé par POST, avec l’IRI du webtoon', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { id: 42 } })
    const suivi = { state: 'reading' as const, rate: null, bookmark: 3 }

    await saveProgress(5, suivi)

    expect(api.post).toHaveBeenCalledWith('/webtoon_users', {
      webtoon: '/webtoons/5',
      state: 'reading',
      rate: null,
      bookmark: 3,
    })
    expect(suivi).toMatchObject({ id: 42 })
  })

  it('un suivi existant est modifié par PATCH', async () => {
    await saveProgress(5, { id: 12, state: 'pause', rate: 4, bookmark: 8 })

    expect(api.patch).toHaveBeenCalledWith('/webtoon_users/12', {
      state: 'pause',
      rate: 4,
      bookmark: 8,
    })
    expect(api.post).not.toHaveBeenCalled()
  })

  it('les champs vidés dans le formulaire sont envoyés à null, que l’API accepte', async () => {
    await saveProgress(5, { id: 12, state: '', rate: 0, bookmark: null })

    expect(api.patch).toHaveBeenLastCalledWith('/webtoon_users/12', {
      state: null,
      rate: 0,
      bookmark: null,
    })
  })

  it('un suivi existant devenu vide est supprimé, et perd son id', async () => {
    const suivi = { id: 12, state: null, rate: null, bookmark: 0 }

    await saveProgress(5, suivi)

    expect(api.delete).toHaveBeenCalledWith('/webtoon_users/12', expect.anything())
    expect(api.patch).not.toHaveBeenCalled()
    expect(suivi.id).toBeUndefined()
  })

  it('un nouveau suivi vide n’envoie rien', async () => {
    await saveProgress(5, { state: null, rate: null, bookmark: null })

    expect(api.post).not.toHaveBeenCalled()
    expect(api.delete).not.toHaveBeenCalled()
  })

  it('un nouveau suivi sans webtoon enregistré est refusé', async () => {
    await expect(saveProgress(undefined, { state: 'reading' })).rejects.toThrow('Webtoon sans id')
    expect(api.post).not.toHaveBeenCalled()
  })
})

describe('losesAccessWithoutProgress', () => {
  it('sans suivi, on perd l’accès à un webtoon dépublié créé par un autre', () => {
    expect(losesAccessWithoutProgress(webtoon(false, AUTRE))).toBe(true)
  })

  it('on garde l’accès à un webtoon publié, ou à un webtoon dépublié qu’on a créé', () => {
    expect(losesAccessWithoutProgress(webtoon(true, AUTRE))).toBe(false)
    expect(losesAccessWithoutProgress(webtoon(false, UTILISATEUR))).toBe(false)
  })
})

describe('leavesUnpublished', () => {
  it('vrai quand vider le suivi ferait perdre l’accès au webtoon', () => {
    expect(leavesUnpublished(webtoon(false, AUTRE), { id: 12, state: null })).toBe(true)
  })

  it('faux sans perte d’accès, ou pour un suivi pas encore enregistré', () => {
    expect(leavesUnpublished(webtoon(true, AUTRE), { id: 12, state: null })).toBe(false)
    expect(leavesUnpublished(webtoon(false, AUTRE), { state: null })).toBe(false)
    expect(leavesUnpublished(webtoon(false, AUTRE), { id: 12, state: 'pause' })).toBe(false)
  })
})

describe('useWebtoonProgress', () => {
  it('un changement d’état est enregistré ; le webtoon reste dans la bibliothèque', async () => {
    const w = webtoon(true, AUTRE)
    w.userProgress = { id: 12, state: 'reading', rate: null, bookmark: 3 }
    useWebtoonsStore().ajouter(w)

    await useWebtoonProgress().changeStatus(w, 'pause')

    expect(api.patch).toHaveBeenCalledWith('/webtoon_users/12', {
      state: 'pause',
      rate: null,
      bookmark: 3,
    })
    expect(w.userProgress.state).toBe('pause')
    expect(useWebtoonsStore().lire(5)).toBeDefined()
  })

  it('si l’API échoue, le suivi revient à son état précédent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(api.patch).mockRejectedValue(new Error('réseau'))
    const w = webtoon(true, AUTRE)
    w.userProgress = { id: 12, state: 'reading', rate: null, bookmark: 3 }

    await useWebtoonProgress().changeBookmark(w, 9)

    expect(w.userProgress.bookmark).toBe(3)
  })

  it('si l’utilisateur refuse de quitter un webtoon dépublié, rien n’est envoyé et le suivi est rétabli', async () => {
    vi.mocked(confirmer).mockResolvedValue(false)
    const w = webtoon(false, AUTRE)
    w.userProgress = { id: 12, state: 'reading', rate: null, bookmark: null }

    await useWebtoonProgress().changeStatus(w, '')

    expect(api.delete).not.toHaveBeenCalled()
    expect(w.userProgress.state).toBe('reading')
  })

  it('un webtoon dépublié d’un autre, quitté après confirmation, est supprimé du suivi et retiré de la bibliothèque', async () => {
    vi.mocked(confirmer).mockResolvedValue(true)
    const w = webtoon(false, AUTRE)
    w.userProgress = { id: 12, state: 'reading', rate: null, bookmark: null }
    useWebtoonsStore().ajouter(w)

    await useWebtoonProgress().changeStatus(w, '')

    expect(api.delete).toHaveBeenCalledWith('/webtoon_users/12', expect.anything())
    expect(useWebtoonsStore().lire(5)).toBeUndefined()
  })

  describe('un chapitre choisi juste avant arrive pendant la question', () => {
    function demanderLArret() {
      let repondre!: (accepte: boolean) => void
      vi.mocked(confirmer).mockReturnValue(new Promise((resolve) => (repondre = resolve)))
      vi.mocked(api.patch).mockResolvedValue({ data: {} })
      useWebtoonsStore().ajouter({
        ...webtoon(false, AUTRE),
        userProgress: { id: 12, state: 'reading', rate: null, bookmark: null },
      })
      const w = useWebtoonsStore().lire(5)!
      const { changeStatus, changeBookmark } = useWebtoonProgress()
      const fini = Promise.all([changeStatus(w, ''), changeBookmark(w, 4)])
      return { w, repondre, fini }
    }

    it('rien n’est envoyé ni affiché avant la réponse', async () => {
      const { w, repondre, fini } = demanderLArret()
      await nextTick()

      expect(confirmer).toHaveBeenCalledExactlyOnceWith({
        question:
          "Voulez-vous vraiment arrêter de suivre ce webtoon ? Il n'est plus au catalogue : vous n'y aurez plus accès.",
        bouton: 'Arrêter de suivre',
      })
      expect(w.userProgress).toMatchObject({ state: 'reading', bookmark: null })
      expect(api.patch).not.toHaveBeenCalled()
      expect(api.delete).not.toHaveBeenCalled()

      repondre(false)
      await fini
    })

    it('si le lecteur renonce, le chapitre est enregistré avec l’état gardé', async () => {
      const { w, repondre, fini } = demanderLArret()
      repondre(false)
      await fini

      expect(api.delete).not.toHaveBeenCalled()
      expect(api.patch).toHaveBeenCalledExactlyOnceWith('/webtoon_users/12', {
        state: 'reading',
        rate: null,
        bookmark: 4,
      })
      expect(w.userProgress).toMatchObject({ state: 'reading', bookmark: 4 })
    })

    it('si le lecteur confirme, le suivi est supprimé et le chapitre oublié', async () => {
      const { repondre, fini } = demanderLArret()
      repondre(true)
      await fini

      expect(api.delete).toHaveBeenCalledExactlyOnceWith('/webtoon_users/12', expect.anything())
      expect(api.patch).not.toHaveBeenCalled()
      expect(api.post).not.toHaveBeenCalled()
      expect(useWebtoonsStore().lire(5)).toBeUndefined()
    })

    it('une liste rechargée pendant la question affiche le chapitre enregistré ensuite', async () => {
      const webtoons = useWebtoonsStore()
      const { w, repondre, fini } = demanderLArret()
      webtoons
        .commencerEchange()
        .recevoirListe([
          { ...w, userProgress: { id: 12, state: 'reading', rate: null, bookmark: null } },
        ])
      repondre(false)
      await fini

      expect(api.patch).toHaveBeenCalledExactlyOnceWith(
        '/webtoon_users/12',
        expect.objectContaining({ state: 'reading', bookmark: 4 }),
      )
      expect(webtoons.lire(5)?.userProgress).toMatchObject({ state: 'reading', bookmark: 4 })
    })
  })

  describe('un enregistrement en cours se termine pendant la question', () => {
    async function mettreEnPausePuisArreter(reussi: boolean, accepte: boolean) {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      let repondre!: (reponse: boolean) => void
      vi.mocked(confirmer).mockReturnValue(new Promise((resolve) => (repondre = resolve)))
      let terminer!: () => void
      vi.mocked(api.patch).mockReturnValue(
        new Promise((resolve, reject) => {
          terminer = () => (reussi ? resolve({ data: {} }) : reject(new Error('réseau')))
        }),
      )
      useWebtoonsStore().ajouter({
        ...webtoon(false, AUTRE),
        userProgress: { id: 12, state: 'reading', rate: null, bookmark: null },
      })
      const w = useWebtoonsStore().lire(5)!
      const { changeStatus } = useWebtoonProgress()

      const enPause = changeStatus(w, 'pause')
      const arret = changeStatus(w, '')
      terminer()
      await enPause
      expect(api.delete).not.toHaveBeenCalled()
      repondre(accepte)
      await arret
      return useWebtoonsStore().lire(5)
    }

    it('si le lecteur confirme, le suivi est supprimé', async () => {
      expect(await mettreEnPausePuisArreter(true, true)).toBeUndefined()
      expect(api.delete).toHaveBeenCalledExactlyOnceWith('/webtoon_users/12', expect.anything())
    })

    it.each([
      ['enregistré', true, 'pause'],
      ['refusé', false, 'reading'],
    ])(
      'si le lecteur renonce, un état %s laisse le dernier état accepté',
      async (_, reussi, etat) => {
        expect((await mettreEnPausePuisArreter(reussi, false))?.userProgress?.state).toBe(etat)
        expect(api.delete).not.toHaveBeenCalled()
      },
    )
  })

  it('deux choix rapprochés sur un webtoon pas encore suivi : une création, puis une modification avec l’id reçu, dans l’ordre', async () => {
    let creer: (reponse: { data: { id: number } }) => void = () => {}
    vi.mocked(api.post).mockReturnValue(new Promise((resolve) => (creer = resolve)))
    vi.mocked(api.patch).mockResolvedValue({ data: {} })
    const w = webtoon(true, AUTRE)
    const { changeStatus, changeBookmark } = useWebtoonProgress()

    const premier = changeStatus(w, 'reading')
    const second = changeBookmark(w, 4)
    await vi.waitFor(() => expect(api.post).toHaveBeenCalledOnce())
    expect(api.patch).not.toHaveBeenCalled()

    creer({ data: { id: 42 } })
    await Promise.all([premier, second])

    expect(api.post).toHaveBeenCalledWith('/webtoon_users', {
      webtoon: '/webtoons/5',
      state: 'reading',
      rate: null,
      bookmark: null,
    })
    expect(api.patch).toHaveBeenCalledWith('/webtoon_users/42', {
      state: 'reading',
      rate: null,
      bookmark: 4,
    })
    expect(w.userProgress).toMatchObject({ id: 42, state: 'reading', bookmark: 4 })

    await changeStatus(w, 'pause')
    expect(api.patch).toHaveBeenLastCalledWith('/webtoon_users/42', {
      state: 'pause',
      rate: null,
      bookmark: 4,
    })
  })

  it('l’échec d’un enregistrement qui suit une création revient au choix précédent sans perdre l’id du suivi créé', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let creer: (reponse: { data: { id: number } }) => void = () => {}
    vi.mocked(api.post).mockReturnValue(new Promise((resolve) => (creer = resolve)))
    vi.mocked(api.patch).mockRejectedValueOnce(new Error('réseau')).mockResolvedValue({ data: {} })
    const w = webtoon(true, AUTRE)
    const { changeStatus, changeBookmark } = useWebtoonProgress()

    const premier = changeStatus(w, 'reading')
    const second = changeBookmark(w, 4)
    creer({ data: { id: 42 } })
    await second
    await premier

    expect(w.userProgress).toMatchObject({ id: 42, state: 'reading' })
    expect(w.userProgress?.bookmark).toBeNull()

    await changeBookmark(w, 6)
    expect(api.post).toHaveBeenCalledOnce()
    expect(api.patch).toHaveBeenLastCalledWith('/webtoon_users/42', {
      state: 'reading',
      rate: null,
      bookmark: 6,
    })
  })

  it('une création refusée (suivi déjà créé depuis un autre onglet) ramène la vignette au choix précédent, sans id, et le choix suivant repart en création', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(api.post)
      .mockRejectedValueOnce(new Error('409'))
      .mockResolvedValue({ data: { id: 42 } })
    const w = webtoon(true, AUTRE)
    const { changeStatus } = useWebtoonProgress()

    await changeStatus(w, 'reading')
    expect(w.userProgress?.state).toBeFalsy()
    expect(w.userProgress?.id).toBeUndefined()

    await changeStatus(w, 'pause')
    expect(api.post).toHaveBeenCalledTimes(2)
    expect(w.userProgress?.id).toBe(42)
  })

  it('une création qui échoue pendant qu’un second choix attend annule les deux choix : rien d’autre n’est envoyé, la vignette revient à vide', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let refuser: (erreur: Error) => void = () => {}
    vi.mocked(api.post).mockReturnValue(new Promise((_, reject) => (refuser = reject)))
    const w = webtoon(true, AUTRE)
    const { changeStatus, changeBookmark } = useWebtoonProgress()

    const premier = changeStatus(w, 'reading')
    const second = changeBookmark(w, 4)
    refuser(new Error('réseau'))

    await premier
    await second
    expect(api.post).toHaveBeenCalledOnce()
    expect(api.patch).not.toHaveBeenCalled()
    expect(w.userProgress).toMatchObject({ state: null, bookmark: null })
    expect(w.userProgress?.id).toBeUndefined()
  })

  it('dans une liste réactive, deux choix rapprochés sur un webtoon arrivé sans suivi : une seule création, puis une modification', async () => {
    let creer: (reponse: { data: { id: number } }) => void = () => {}
    vi.mocked(api.post).mockReturnValue(new Promise((resolve) => (creer = resolve)))
    vi.mocked(api.patch).mockResolvedValue({ data: {} })
    const liste = reactive([{ ...webtoon(true, AUTRE), userProgress: undefined }])
    const w = liste[0]!
    const { changeStatus, changeBookmark } = useWebtoonProgress()

    const premier = changeStatus(w, 'reading')
    const second = changeBookmark(w, 4)
    creer({ data: { id: 42 } })
    await Promise.all([premier, second])

    expect(api.post).toHaveBeenCalledOnce()
    expect(api.patch).toHaveBeenCalledWith('/webtoon_users/42', {
      state: 'reading',
      rate: null,
      bookmark: 4,
    })
    expect(w.userProgress).toMatchObject({ id: 42, state: 'reading', bookmark: 4 })
  })

  it('deux modifications rapprochées qui échouent toutes les deux : la vignette revient au dernier état enregistré, et rien d’inutile n’est renvoyé', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let refuser: (erreur: Error) => void = () => {}
    vi.mocked(api.patch).mockReturnValueOnce(new Promise((_, reject) => (refuser = reject)))
    const w = webtoon(true, AUTRE)
    w.userProgress = { id: 12, state: 'reading', rate: null, bookmark: 3 }
    const { changeStatus, changeBookmark } = useWebtoonProgress()

    const premier = changeStatus(w, 'pause')
    const second = changeBookmark(w, 9)
    refuser(new Error('réseau'))

    await premier
    await second
    expect(api.patch).toHaveBeenCalledOnce()
    expect(w.userProgress).toMatchObject({ id: 12, state: 'reading', rate: null, bookmark: 3 })
  })
})
