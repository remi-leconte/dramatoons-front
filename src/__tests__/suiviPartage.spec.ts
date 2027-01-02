import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, reactive } from 'vue'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import { useWebtoonsStore } from '@/stores/webtoons'
import App from '@/App.vue'
import DashboardView from '@/views/DashboardView.vue'
import WebtoonCard from '@/components/dashboard/WebtoonCard.vue'
import WebtoonModal from '@/components/dashboard/WebtoonModal.vue'
import WebtoonCoverUploader from '@/components/modal/WebtoonCoverUploader.vue'
import type { Webtoon } from '@/types'
import { simulerDialog } from '@/__tests__/simulerDialog'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API
vi.mock('@/services/api', () => ({
  default: {
    get: vi.fn<AppelApi>(),
    post: vi.fn<AppelApi>(),
    patch: vi.fn<AppelApi>(),
    delete: vi.fn<AppelApi>(),
  },
  COVER_BASE_URL: 'https://api.test/upload/cover/',
}))
const page = vi.hoisted(() => ({ route: { path: '/', query: {} } }))
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => page.route,
  useRouter: () => ({ push: vi.fn<() => void>() }),
}))

const LECTEUR = 7
const scrollTo = vi.fn<(x: number, y: number) => void>()

const webtoon = (id: number, titre: string, champs: Partial<Webtoon> = {}): Webtoon => ({
  id,
  title: { id: id * 10, title: titre },
  secondaryTitles: [],
  status: 'ongoing',
  publish: true,
  canEdit: false,
  creator: { id: 99 } as Webtoon['creator'],
  userProgress: { id: id * 100, state: 'reading', rate: null, bookmark: 10 },
  ...champs,
})
const SOLO = () => webtoon(1, 'Solo')
const DUO = () => webtoon(2, 'Duo')

function repondre(liste: Webtoon[], trouves: Webtoon[], relu: () => Promise<unknown>) {
  vi.mocked(api.get).mockImplementation((url) => {
    if (url === '/webtoons') return Promise.resolve({ data: { member: trouves } })
    if (url.startsWith('/webtoons?')) return Promise.resolve({ data: { member: liste } })
    return relu()
  })
}

async function ouvrirLeSite() {
  useAuthStore().setUser({ id: LECTEUR, login: 'lecteur', roles: ['ROLE_USER'], verified: true })
  const vue = mount(App, {
    global: { stubs: { RouterLink: true, RouterView: DashboardView } },
  })
  await flushPromises()
  return vue
}
type Vue = Awaited<ReturnType<typeof ouvrirLeSite>>

async function chercher(vue: Vue) {
  await vue.get('.header-search-input').setValue('solo')
  await vi.advanceTimersByTimeAsync(300)
  await flushPromises()
}
async function ouvrirParLaRecherche(vue: Vue) {
  await chercher(vue)
  await vue.get('.result-item').trigger('click')
}
async function pause() {
  await vi.advanceTimersByTimeAsync(500)
  await flushPromises()
}
const carte = (vue: Vue, rang = 0) => vue.findAllComponents(WebtoonCard)[rang]!
const suiviDeLaCarte = (vue: Vue, rang = 0) =>
  (carte(vue, rang).props('webtoon') as Webtoon).userProgress
const titres = (vue: Vue) =>
  vue.findAllComponents(WebtoonCard).map((c) => (c.props('webtoon') as Webtoon).title.title)
const resultat = (vue: Vue) => vue.get('.result-status').text().replace(/\s+/g, ' ')
const chapitre = (vue: Vue) => vue.get<HTMLInputElement>('#progress-bookmark')
const fermer = (vue: Vue) => vue.get('.modal-close').trigger('click')
const figee = () => document.body.classList.contains('modal-open')

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  localStorage.clear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  page.route = reactive({ path: '/', query: {} })
  setActivePinia(createPinia())
  vi.stubGlobal('scrollTo', scrollTo)
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  Object.defineProperty(window, 'scrollY', { value: 1200, configurable: true })
  vi.mocked(api.patch).mockResolvedValue({ data: {} })
  vi.mocked(api.delete).mockResolvedValue({ data: '' })
  repondre([DUO(), SOLO()], [SOLO()], () =>
    Promise.resolve({ data: { ...SOLO(), userProgress: undefined, averageRating: 9 } }),
  )
})

let ouverte: Vue | undefined
afterEach(() => {
  ouverte?.unmount()
  ouverte = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
async function site() {
  ouverte = await ouvrirLeSite()
  return ouverte
}

describe('Suivi changé dans la fenêtre ouverte depuis la recherche du bandeau', () => {
  it('la carte de la liste affiche le chapitre, l’état et la note enregistrés, sans changer de place', async () => {
    const vue = await site()
    await ouvrirParLaRecherche(vue)

    await chapitre(vue).setValue(12)
    await vue.get('#progress-rate').setValue(8)
    await vue.get('.pill-pause').trigger('click')
    await pause()

    expect(suiviDeLaCarte(vue, 1)).toMatchObject({ bookmark: 12, rate: 8, state: 'pause' })
    expect(titres(vue)).toEqual(['Duo', 'Solo'])
    // La fenêtre encore ouverte reprend ce que l'API a recalculé
    expect(vue.getComponent(WebtoonModal).props('webtoon')?.averageRating).toBe(9)
  })

  it('la carte se met à jour même si la fenêtre est fermée avant l’enregistrement', async () => {
    const vue = await site()
    await ouvrirParLaRecherche(vue)

    await chapitre(vue).setValue(12)
    await fermer(vue)
    expect(suiviDeLaCarte(vue, 1)?.bookmark).toBe(10)
    await pause()

    expect(suiviDeLaCarte(vue, 1)?.bookmark).toBe(12)
  })

  it('la carte se met à jour même si la relecture du webtoon échoue ensuite', async () => {
    repondre([SOLO()], [SOLO()], () => Promise.reject(new Error('panne')))
    const vue = await site()
    await ouvrirParLaRecherche(vue)

    await chapitre(vue).setValue(12)
    await pause()

    expect(suiviDeLaCarte(vue)?.bookmark).toBe(12)
  })

  it('la fenêtre ouverte ensuite depuis la carte part des valeurs enregistrées', async () => {
    const vue = await site()
    await ouvrirParLaRecherche(vue)
    await chapitre(vue).setValue(12)
    await pause()
    await fermer(vue)

    await carte(vue, 1).trigger('click')
    expect(chapitre(vue).element.value).toBe('12')

    await vue.get('#progress-rate').setValue(8)
    await pause()
    expect(api.patch).toHaveBeenLastCalledWith('/webtoon_users/100', {
      state: 'reading',
      rate: 8,
      bookmark: 12,
    })
  })

  it('un webtoon absent de la liste se modifie sans la changer, ni erreur', async () => {
    repondre([DUO()], [SOLO()], () => Promise.resolve({ data: SOLO() }))
    const vue = await site()
    await ouvrirParLaRecherche(vue)

    await chapitre(vue).setValue(12)
    await pause()

    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(titres(vue)).toEqual(['Duo'])
    expect(suiviDeLaCarte(vue)?.bookmark).toBe(10)
  })
})

describe('Changement refusé sur une carte', () => {
  const message = (vue: Vue, rang: number) => carte(vue, rang).find('[role="alert"]')

  async function echouer(vue: Vue) {
    vi.mocked(api.patch).mockRejectedValueOnce(new Error('réseau'))
    carte(vue, 1).vm.$emit('status-change', 'pause')
    await flushPromises()
  }

  it('le dit sur cette carte seulement, jusqu’au changement suivant', async () => {
    const vue = await site()
    await echouer(vue)
    expect(suiviDeLaCarte(vue, 1)?.state).toBe('reading')
    expect(message(vue, 1).text()).toBe('Changement non enregistré.')
    expect(message(vue, 0).exists()).toBe(false)

    let accepter: (reponse: unknown) => void = () => {}
    vi.mocked(api.patch).mockReturnValueOnce(new Promise((resolve) => (accepter = resolve)))
    carte(vue, 1).vm.$emit('bookmark-change', 11)
    await nextTick()
    expect(message(vue, 1).exists()).toBe(false)

    accepter({ data: {} })
    await flushPromises()
    expect(suiviDeLaCarte(vue, 1)?.bookmark).toBe(11)
    expect(message(vue, 1).exists()).toBe(false)
  })

  it('le message part aussi avec un changement enregistré dans la fenêtre', async () => {
    const vue = await site()
    await echouer(vue)
    await carte(vue, 1).trigger('click')
    expect(message(vue, 1).exists()).toBe(true)

    await vue.get('#progress-rate').setValue(8)
    await pause()

    expect(message(vue, 1).exists()).toBe(false)
  })

  it('reste affiché quand un second changement, fait avant l’échec du premier, est abandonné', async () => {
    let refuser: (erreur: Error) => void = () => {}
    vi.mocked(api.patch).mockReturnValueOnce(new Promise((_, reject) => (refuser = reject)))
    const vue = await site()
    carte(vue, 1).vm.$emit('status-change', 'pause')
    carte(vue, 1).vm.$emit('bookmark-change', 11)
    refuser(new Error('réseau'))
    await flushPromises()

    expect(api.patch).toHaveBeenCalledOnce()
    expect(message(vue, 1).exists()).toBe(true)
  })

  it('ne passe pas au compte suivant, même si l’échec arrive après la fin de la session', async () => {
    let refuser: (erreur: Error) => void = () => {}
    const vue = await site()
    await echouer(vue)
    vi.mocked(api.patch).mockReturnValueOnce(new Promise((_, reject) => (refuser = reject)))
    carte(vue, 0).vm.$emit('status-change', 'pause')

    useAuthStore().clear()
    refuser(new Error('réseau'))
    await flushPromises()

    const store = useWebtoonsStore()
    expect([1, 2].map((id) => store.changementRefuse(id))).toEqual([false, false])
  })
})

describe('Suivi changé depuis la liste', () => {
  it('le résultat affiché de la recherche suit le « + » de la carte', async () => {
    const vue = await site()
    await chercher(vue)

    const boutons = carte(vue, 1).findAll('.quick-actions-container button')
    await boutons[boutons.length - 1]!.trigger('click')
    await pause()

    expect(resultat(vue)).toContain('Ch. 11')
    expect(suiviDeLaCarte(vue, 1)?.bookmark).toBe(11)
  })

  it('si l’enregistrement échoue, la carte et le résultat reviennent à la valeur enregistrée', async () => {
    let refuser: (erreur: Error) => void = () => {}
    vi.mocked(api.patch).mockReturnValue(new Promise((_, reject) => (refuser = reject)))
    const vue = await site()
    await chercher(vue)

    carte(vue, 1).vm.$emit('status-change', 'pause')
    await nextTick()
    expect(resultat(vue)).toContain('En pause')
    refuser(new Error('réseau'))
    await flushPromises()

    expect(resultat(vue)).toContain('En cours')
    expect(suiviDeLaCarte(vue, 1)?.state).toBe('reading')
  })

  it('le résultat suit un changement fait dans la fenêtre de la carte, au retour dans la recherche', async () => {
    const vue = await site()
    await chercher(vue)
    await carte(vue, 1).trigger('click')
    await vue.get('#progress-rate').setValue(8)
    await pause()
    await fermer(vue)

    await vue.get('.header-search-input').trigger('focus')

    expect(resultat(vue)).toContain('8/10')
  })
})

describe('Fenêtre ouverte depuis la recherche après un changement sur la carte', () => {
  it('part des valeurs enregistrées, et n’enregistre pas les anciennes', async () => {
    const vue = await site()
    await chercher(vue)
    const boutons = carte(vue, 1).findAll('.quick-actions-container button')
    await boutons[boutons.length - 1]!.trigger('click')
    await pause()

    await vue.get('.result-item').trigger('click')
    expect(chapitre(vue).element.value).toBe('11')

    await vue.get('#progress-rate').setValue(8)
    await pause()
    expect(api.patch).toHaveBeenLastCalledWith('/webtoon_users/100', {
      state: 'reading',
      rate: 8,
      bookmark: 11,
    })
  })

  it('un suivi vidé dans la fenêtre est vide sur la carte, dont le choix suivant crée un nouveau suivi', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { id: 101 } })
    const vue = await site()
    await ouvrirParLaRecherche(vue)

    await vue.get('.pill-reading').trigger('click')
    await chapitre(vue).setValue(0)
    await pause()
    await fermer(vue)

    expect(api.delete).toHaveBeenCalledExactlyOnceWith('/webtoon_users/100', expect.anything())
    expect(titres(vue)).toEqual(['Duo', 'Solo'])
    expect(suiviDeLaCarte(vue, 1)?.id).toBeUndefined()

    carte(vue, 1).vm.$emit('bookmark-change', 1)
    await flushPromises()
    expect(api.post).toHaveBeenCalledExactlyOnceWith(
      '/webtoon_users',
      expect.objectContaining({ webtoon: '/webtoons/1', bookmark: 1 }),
    )
    expect(api.patch).not.toHaveBeenCalled()
    expect(suiviDeLaCarte(vue, 1)).toMatchObject({ id: 101, bookmark: 1 })
  })
})

describe('Page derrière la fenêtre ouverte depuis la recherche', () => {
  it('est figée, puis retrouve sa position à la fermeture', async () => {
    const vue = await site()
    await ouvrirParLaRecherche(vue)
    expect(figee()).toBe(true)

    await fermer(vue)

    expect(figee()).toBe(false)
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 1200)
  })

  it('au changement de page, la fenêtre se ferme et la position n’est pas rendue', async () => {
    const vue = await site()
    await ouvrirParLaRecherche(vue)

    page.route.path = '/profile'
    await flushPromises()

    expect(figee()).toBe(false)
    expect(vue.findComponent(WebtoonModal).exists()).toBe(false)
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('à la fin de la session, la fenêtre se ferme et ne se rouvre pas à la connexion suivante', async () => {
    const vue = await site()
    await ouvrirParLaRecherche(vue)

    useAuthStore().clear()
    await flushPromises()
    expect(vue.findComponent(WebtoonModal).exists()).toBe(false)
    expect(figee()).toBe(false)
    expect(scrollTo).not.toHaveBeenCalled()

    useAuthStore().setUser({ id: 8, login: 'autre', roles: ['ROLE_USER'], verified: true })
    await flushPromises()
    await chercher(vue)
    expect(vue.findComponent(WebtoonModal).exists()).toBe(false)
  })
})

describe('Arrêt du suivi d’un webtoon dépublié par un autre', () => {
  const DEPUBLIE = () =>
    webtoon(1, 'Solo', {
      publish: false,
      userProgress: { id: 100, state: 'reading', rate: null, bookmark: null },
    })
  const question = (vue: Vue) => vue.find('dialog p')
  const repondreParLe = async (vue: Vue, bouton: string) => {
    await vue.get(`dialog ${bouton}`).trigger('click')
    await flushPromises()
  }

  beforeEach(() => {
    simulerDialog()
    repondre([DEPUBLIE()], [], () => Promise.resolve({ data: DEPUBLIE() }))
  })

  async function retirerSurLaCarte(vue: Vue) {
    await carte(vue).get('.status-pill-btn').trigger('click')
    await carte(vue).get('.pill-option.active').trigger('click')
    await flushPromises()
  }
  async function retirerDansLaFenetreFermeeAussitot(vue: Vue) {
    await carte(vue).trigger('click')
    await vue.get('.pill-reading').trigger('click')
    await fermer(vue)
    await pause()
    expect(vue.findComponent(WebtoonModal).exists()).toBe(false)
  }

  it.each([
    ['sur la carte', retirerSurLaCarte],
    ['dans la fenêtre, fermée avant l’enregistrement', retirerDansLaFenetreFermeeAussitot],
  ])(
    'demandé %s : y renoncer garde l’état affiché, confirmer retire la carte',
    async (_, retirer) => {
      const vue = await site()
      await retirer(vue)
      expect(question(vue).text()).toContain('arrêter de suivre ce webtoon')

      await repondreParLe(vue, '.btn-secondary')
      expect(question(vue).exists()).toBe(false)
      expect(carte(vue).get('.status-pill-btn').text()).toBe('En cours')
      expect(api.delete).not.toHaveBeenCalled()
      expect(api.patch).not.toHaveBeenCalled()

      await retirer(vue)
      await repondreParLe(vue, '.btn-primary')
      expect(api.delete).toHaveBeenCalledExactlyOnceWith('/webtoon_users/100', expect.anything())
      expect(vue.findAllComponents(WebtoonCard)).toHaveLength(0)
    },
  )
})

describe('Fenêtre ouverte depuis une carte par le créateur d’un webtoon dépublié', () => {
  const MIEN = () =>
    webtoon(1, 'Solo', {
      publish: false,
      canEdit: true,
      creator: { id: LECTEUR } as Webtoon['creator'],
    })
  const affiche = (vue: Vue) => carte(vue).props('webtoon') as Webtoon

  beforeEach(() => {
    repondre([MIEN()], [], () => Promise.resolve({ data: MIEN() }))
  })

  it('la carte affiche la nouvelle couverture et le titre alternatif ajouté, sans suivi pas encore enregistré', async () => {
    vi.mocked(api.post).mockImplementation((url) =>
      Promise.resolve({
        data: url === '/webtoon_titles' ? { id: 20, title: 'Na honja' } : { image: 'b.jpg' },
      }),
    )
    const vue = await site()
    await carte(vue).trigger('click')

    await chapitre(vue).setValue(12)
    vue
      .getComponent(WebtoonCoverUploader)
      .vm.$emit('file-selected', new File(['x'], 'b.jpg', { type: 'image/jpeg' }))
    await vue.get('.clickable-placeholder').trigger('click')
    await vue.get('.chip-input').setValue('Na honja')
    await vue.get('.chip-input').trigger('keyup.enter')
    await flushPromises()

    expect(affiche(vue).image).toBe('b.jpg')
    expect(affiche(vue).secondaryTitles).toMatchObject([{ title: 'Na honja' }])
    expect(affiche(vue).userProgress?.bookmark).toBe(10)
  })

  it('la carte affiche un titre alternatif corrigé, puis ne l’affiche plus une fois supprimé', async () => {
    const avecTitre = () => ({ ...MIEN(), secondaryTitles: [{ id: 20, title: 'Na honja' }] })
    repondre([avecTitre()], [], () => Promise.resolve({ data: avecTitre() }))
    vi.mocked(api.patch).mockResolvedValue({ data: { id: 20, title: 'Na Honjaman' } })
    const vue = await site()
    await carte(vue).trigger('click')

    await vue.get('.secondary-title-chip .btn-chip-action').trigger('click')
    await vue.get('.chip-input').setValue('Na Honjaman')
    await vue.get('.secondary-title-chip .btn-chip-action').trigger('click')
    await flushPromises()
    expect(affiche(vue).secondaryTitles).toMatchObject([{ id: 20, title: 'Na Honjaman' }])

    await vue.get('.btn-delete-chip').trigger('click')
    await flushPromises()
    expect(affiche(vue).secondaryTitles).toEqual([])
  })

  it('une couverture acceptée après la fermeture ne ramène pas l’ancien titre, corrigé entre-temps', async () => {
    let accepter: (reponse: unknown) => void = () => {}
    vi.mocked(api.post).mockReturnValue(new Promise((resolve) => (accepter = resolve)))
    repondre([MIEN()], [], () =>
      Promise.resolve({ data: { ...MIEN(), title: { id: 10, title: 'Solo Leveling' } } }),
    )
    const vue = await site()
    await carte(vue).trigger('click')
    vue
      .getComponent(WebtoonCoverUploader)
      .vm.$emit('file-selected', new File(['x'], 'b.jpg', { type: 'image/jpeg' }))
    await fermer(vue)

    await carte(vue).trigger('click')
    await vue.get('.btn-edit-title').trigger('click')
    await vue.get('#webtoon-title').setValue('Solo Leveling')
    await pause()
    accepter({ data: { image: 'b.jpg' } })
    await flushPromises()

    expect(affiche(vue)).toMatchObject({ image: 'b.jpg', title: { title: 'Solo Leveling' } })
  })

  it('un webtoon supprimé quitte la liste et sa fenêtre se ferme', async () => {
    simulerDialog()
    const vue = await site()
    await carte(vue).trigger('click')

    await vue.get('.btn-delete').trigger('click')
    await vue.get('dialog .btn-secondary').trigger('click')
    await flushPromises()
    expect(vue.find('dialog').exists()).toBe(false)
    expect(vue.findComponent(WebtoonModal).exists()).toBe(true)
    expect(api.delete).not.toHaveBeenCalled()

    await vue.get('.btn-delete').trigger('click')
    await vue.get('dialog .btn-primary').trigger('click')
    await flushPromises()

    expect(vue.findAllComponents(WebtoonCard)).toHaveLength(0)
    expect(vue.findComponent(WebtoonModal).exists()).toBe(false)
    expect(figee()).toBe(false)
  })

  it('un webtoon créé arrive en tête de la liste, sa fenêtre reste ouverte', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: webtoon(3, 'Neuf', { publish: false, canEdit: true, userProgress: undefined }),
    })
    const vue = await site()
    await vue.get('.btn-create').trigger('click')
    await vue.get('#webtoon-title').setValue('Neuf')
    await pause()

    expect(titres(vue)).toEqual(['Neuf', 'Solo'])
    expect(vue.getComponent(WebtoonModal).props('webtoon')?.id).toBe(3)
  })

  it('une fenêtre de création fermée avant la réponse laisse la liste telle quelle, sans se rouvrir', async () => {
    let creer: (reponse: unknown) => void = () => {}
    vi.mocked(api.post).mockReturnValue(new Promise((resolve) => (creer = resolve)))
    const vue = await site()
    await vue.get('.btn-create').trigger('click')
    await vue.get('#webtoon-title').setValue('Neuf')
    await pause()
    await fermer(vue)

    creer({ data: webtoon(3, 'Neuf', { publish: false, canEdit: true, userProgress: undefined }) })
    await flushPromises()

    expect(titres(vue)).toEqual(['Solo'])
    expect(vue.findComponent(WebtoonModal).exists()).toBe(false)
  })
})
