import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import DashboardView from '@/views/DashboardView.vue'
import WebtoonCard from '@/components/dashboard/WebtoonCard.vue'
import DashboardFilterBar from '@/components/dashboard/DashboardFilterBar.vue'
import DashboardHeader from '@/components/dashboard/DashboardHeader.vue'
import WebtoonModal from '@/components/dashboard/WebtoonModal.vue'
import { demandesEnAttente } from '@/__tests__/demandesEnAttente'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API
vi.mock('@/services/api', () => ({
  default: { get: vi.fn<AppelApi>() },
  COVER_BASE_URL: 'https://api.test/upload/cover/',
}))
const push = vi.hoisted(() => vi.fn<(destination: unknown) => void>())
const adresse = vi.hoisted(() => ({ query: {} as Record<string, string> }))
vi.mock('vue-router', () => ({
  useRoute: () => adresse,
  useRouter: () => ({ push }),
}))

const scrollTo = vi.fn<(x: number, y: number) => void>()

function defiler(position: number) {
  Object.defineProperty(window, 'scrollY', { value: position, configurable: true })
}

// Adresses demandées pour la liste des webtoons, sans la lecture du profil
function appelsWebtoons() {
  const appels = vi.mocked(api.get).mock.calls
  return appels.map(([url]) => String(url)).filter((url) => url.startsWith('/webtoons'))
}

async function afficher(verified = true) {
  useAuthStore().setUser({ id: 1, login: 'lecteur', roles: ['ROLE_USER'], verified })
  const vue = mount(DashboardView, {
    global: { stubs: { RouterLink: true, WebtoonModal: true } },
  })
  await flushPromises()
  return vue
}

beforeEach(() => {
  vi.resetAllMocks()
  adresse.query = {}
  setActivePinia(createPinia())
  vi.stubGlobal('scrollTo', scrollTo)
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.mocked(api.get).mockResolvedValue({
    data: { member: [{ id: 5, title: { title: 'Solo' }, status: 'ongoing', publish: true }] },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('DashboardView (position de défilement derrière la fenêtre d’un webtoon)', () => {
  it('fige la page à sa position à l’ouverture, et la rend à la fermeture', async () => {
    const vue = await afficher()
    defiler(1200)

    await vue.getComponent(WebtoonCard).trigger('click')
    expect(document.body.classList.contains('modal-open')).toBe(true)
    expect(document.body.style.top).toBe('-1200px')

    defiler(0)
    vue.getComponent(WebtoonModal).vm.$emit('close')
    await flushPromises()

    expect(document.body.classList.contains('modal-open')).toBe(false)
    expect(document.body.style.top).toBe('')
    expect(scrollTo).toHaveBeenCalledWith(0, 1200)
  })

  it('libère la page sans la faire défiler quand on la quitte avec la fenêtre ouverte', async () => {
    const vue = await afficher()
    defiler(700)
    await vue.getComponent(WebtoonCard).trigger('click')

    vue.unmount()

    expect(document.body.classList.contains('modal-open')).toBe(false)
    expect(document.body.style.top).toBe('')
    expect(scrollTo).not.toHaveBeenCalled()
  })
})

describe('DashboardView (chargement des pages suivantes)', () => {
  const PAGE_2 = '/webtoons?mode=bibliotheque&page=2'

  it('demande la page suivante à l’adresse donnée par view.next, et ajoute ses webtoons', async () => {
    vi.mocked(api.get).mockImplementation(async (url: unknown) => {
      if (url === PAGE_2) {
        return {
          data: { member: [{ id: 6, title: { title: 'Duo' }, status: 'ongoing', publish: true }] },
        }
      }
      return {
        data: {
          member: [{ id: 5, title: { title: 'Solo' }, status: 'ongoing', publish: true }],
          view: { next: PAGE_2 },
        },
      }
    })

    const vue = await afficher()

    expect(appelsWebtoons()).toHaveLength(2)
    expect(appelsWebtoons()[1]).toBe(PAGE_2)
    expect(vue.findAllComponents(WebtoonCard)).toHaveLength(2)
  })

  it('ne demande rien de plus quand la réponse n’annonce pas de page suivante', async () => {
    const vue = await afficher()

    expect(appelsWebtoons()).toHaveLength(1)
    expect(vue.findAllComponents(WebtoonCard)).toHaveLength(1)
  })
})

describe('DashboardView (bouton de création et email validé)', () => {
  it('avec un email validé, ouvre la fenêtre de création', async () => {
    const vue = await afficher()

    await vue.get('.btn-create').trigger('click')

    expect(vue.findComponent(WebtoonModal).exists()).toBe(true)
    expect(push).not.toHaveBeenCalled()
  })

  it('sans email validé, mène au profil avec la raison, sans ouvrir la fenêtre', async () => {
    const vue = await afficher(false)

    await vue.get('.btn-create').trigger('click')

    expect(push).toHaveBeenCalledExactlyOnceWith({
      name: 'profile',
      query: { raison: 'email-a-valider' },
    })
    expect(vue.findComponent(WebtoonModal).exists()).toBe(false)
  })
})

describe('DashboardView (choix changé pendant un chargement)', () => {
  const webtoon = (id: number, title: string) => ({
    id,
    title: { title },
    status: 'ongoing',
    publish: true,
  })
  const page = (id: number, titre: string, next?: string) => ({
    member: [webtoon(id, titre)],
    ...(next && { view: { next } }),
  })

  function demander() {
    const { demandes, get } = demandesEnAttente()
    vi.mocked(api.get).mockImplementation(get)
    return demandes
  }
  const titres = (vue: Awaited<ReturnType<typeof afficher>>) =>
    vue.findAllComponents(WebtoonCard).map((carte) => carte.props('webtoon').title.title)
  const barre = (vue: Awaited<ReturnType<typeof afficher>>) =>
    vue.getComponent(DashboardFilterBar).vm

  type Vue = Awaited<ReturnType<typeof afficher>>
  const CHOIX: [string, (vue: Vue) => void, string, string][] = [
    [
      'd’onglet',
      (vue) => vue.getComponent(DashboardHeader).vm.$emit('selectTab', 'catalogue'),
      'mode',
      'catalogue',
    ],
    ['de filtre d’état', (vue) => barre(vue).$emit('cycleStatus', 'pause'), 'status[]', 'pause'],
    ['de tri', (vue) => barre(vue).$emit('toggleSort', 'title', 'asc'), 'sortBy', 'title'],
    ['de texte', (vue) => barre(vue).$emit('update:title', 'solo'), 'title', 'solo'],
  ]

  beforeEach(() => {
    localStorage.clear()
  })

  it.each(CHOIX)(
    'un changement %s annule la première page et n’affiche que le nouveau choix',
    async (_, changer, cle, valeur) => {
      const demandes = demander()
      const vue = await afficher()

      changer(vue)
      await flushPromises()

      expect(demandes).toHaveLength(2)
      expect(demandes[0]!.signal?.aborted).toBe(true)
      expect(demandes[1]!.params.get(cle)).toBe(valeur)
      expect(vue.find('.loader-infinite').exists()).toBe(true)

      demandes[1]!.repondre(page(2, 'Nouveau'))
      demandes[0]!.repondre(page(1, 'Ancien'))
      await flushPromises()

      expect(titres(vue)).toEqual(['Nouveau'])
      expect(vue.find('.loader-infinite').exists()).toBe(false)
    },
  )

  it.each(CHOIX)(
    'un changement %s pendant le chargement de la suite l’abandonne, puis charge la suite du nouveau choix',
    async (_, changer) => {
      const demandes = demander()
      const vue = await afficher()
      demandes[0]!.repondre(page(1, 'Ancien', '/webtoons?ancien&page=2'))
      await flushPromises()
      expect(demandes[1]!.url).toBe('/webtoons?ancien&page=2')

      changer(vue)
      await flushPromises()
      expect(demandes[1]!.signal?.aborted).toBe(true)
      demandes[1]!.repondre(page(2, 'Suite ancienne', '/webtoons?ancien&page=3'))
      demandes[2]!.repondre(page(3, 'Nouveau', '/webtoons?nouveau&page=2'))
      await flushPromises()

      expect(demandes).toHaveLength(4)
      expect(demandes[3]!.url).toBe('/webtoons?nouveau&page=2')
      demandes[3]!.repondre(page(4, 'Suite nouvelle'))
      await flushPromises()

      expect(titres(vue)).toEqual(['Nouveau', 'Suite nouvelle'])
    },
  )

  it('sans changement, ne demande pas deux fois la suite pendant son chargement', async () => {
    let defilement: (entrees: { isIntersecting: boolean }[]) => void = () => {}
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(rappel: typeof defilement) {
          defilement = rappel
        }
        observe() {}
        disconnect() {}
      },
    )
    const demandes = demander()
    await afficher()
    demandes[0]!.repondre(page(1, 'Solo', '/webtoons?page=2'))
    await flushPromises()

    defilement([{ isIntersecting: true }])
    await flushPromises()

    expect(demandes).toHaveLength(2)
    expect(demandes[1]!.signal?.aborted).toBe(false)
  })

  it('un vrai échec de la suite garde les webtoons affichés et arrête le défilement, jusqu’au choix suivant', async () => {
    const demandes = demander()
    const vue = await afficher()
    demandes[0]!.repondre(page(1, 'Solo', '/webtoons?page=2'))
    await flushPromises()

    demandes[1]!.echouer(new Error('panne'))
    await flushPromises()

    expect(titres(vue)).toEqual(['Solo'])
    expect(vue.find('.loader-infinite').exists()).toBe(false)
    expect(demandes).toHaveLength(2)

    barre(vue).$emit('cycleStatus', 'pause')
    await flushPromises()
    expect(demandes).toHaveLength(3)
  })

  it('quitter la page annule la demande en cours', async () => {
    const demandes = demander()
    const vue = await afficher()

    vue.unmount()

    expect(demandes[0]!.signal?.aborted).toBe(true)
  })

  it('ne fait qu’une demande à l’ouverture, avec le titre de l’adresse', async () => {
    adresse.query = { title: 'solo' }
    const demandes = demander()
    await afficher()

    expect(demandes).toHaveLength(1)
    expect(demandes[0]!.params.get('title')).toBe('solo')
  })

  it('ne fait qu’une demande à l’ouverture, avec les préférences enregistrées', async () => {
    localStorage.setItem(
      'dramatoons_search_prefs',
      JSON.stringify({
        includedStatuses: ['reading'],
        excludedStatuses: ['break'],
        sortBy: 'title',
        sortOrder: 'asc',
      }),
    )
    const demandes = demander()
    await afficher()

    expect(demandes).toHaveLength(1)
    expect(demandes[0]!.params.getAll('status[]')).toEqual(['reading'])
    expect(demandes[0]!.params.getAll('exclude_status[]')).toEqual(['break'])
    expect(demandes[0]!.params.get('sortBy')).toBe('title')
    expect(demandes[0]!.params.get('sortOrder')).toBe('asc')
  })
})
