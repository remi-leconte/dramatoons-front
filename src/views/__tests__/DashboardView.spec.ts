import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import DashboardView from '@/views/DashboardView.vue'
import WebtoonCard from '@/components/dashboard/WebtoonCard.vue'
import WebtoonModal from '@/components/dashboard/WebtoonModal.vue'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API
vi.mock('@/services/api', () => ({
  default: { get: vi.fn<AppelApi>() },
  COVER_BASE_URL: 'https://api.test/upload/cover/',
}))
const push = vi.hoisted(() => vi.fn<(destination: unknown) => void>())
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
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
