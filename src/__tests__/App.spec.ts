import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { AxiosError, type AxiosResponse } from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import { useWebtoonsStore } from '@/stores/webtoons'
import { compterWebtoon } from '@/services/mesure'
import HeaderSearch from '@/components/HeaderSearch.vue'
import App from '@/App.vue'
import type { Webtoon } from '@/types'

const router = vi.hoisted(() => ({ push: vi.fn<(destination: unknown) => void>() }))

vi.mock('vue-router', () => ({ useRouter: () => router, useRoute: () => ({ path: '/' }) }))
vi.mock('@/services/api', () => ({
  default: { post: vi.fn<(...args: unknown[]) => Promise<unknown>>() },
  COVER_BASE_URL: '',
}))
vi.mock('@/services/mesure', () => ({ compterWebtoon: vi.fn<typeof compterWebtoon>() }))

beforeEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  setActivePinia(createPinia())
})

function afficherConnecte() {
  useAuthStore().setUser({ id: 7, login: 'lecteur', roles: ['ROLE_USER'], verified: true })
  return mount(App, {
    global: {
      stubs: { RouterLink: true, RouterView: true, HeaderSearch: true, WebtoonModal: true },
    },
  })
}

describe('App (déconnexion)', () => {
  it("déconnecte par l'API et mène à l'accueil", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    const vue = afficherConnecte()

    await vue.get('.nav-actions .btn-primary').trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/session/logout')
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/')
  })

  it("prévient que l'utilisateur reste connecté si l'API ne répond pas", async () => {
    vi.mocked(api.post).mockRejectedValue(new AxiosError('Network Error', AxiosError.ERR_NETWORK))
    const alerte = vi.fn<(message?: string) => void>()
    vi.stubGlobal('alert', alerte)
    const vue = afficherConnecte()

    await vue.get('.nav-actions .btn-primary').trigger('click')
    await flushPromises()

    expect(alerte).toHaveBeenCalledExactlyOnceWith(
      'Impossible de joindre le serveur : vous êtes toujours connecté.',
    )
    expect(useAuthStore().isAuthenticated).toBe(true)
    expect(router.push).not.toHaveBeenCalled()
  })

  it("dit qu'une erreur est survenue si l'API répond en erreur, toujours connecté", async () => {
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Erreur', AxiosError.ERR_BAD_RESPONSE, undefined, null, {
        status: 500,
      } as AxiosResponse),
    )
    const alerte = vi.fn<(message?: string) => void>()
    vi.stubGlobal('alert', alerte)
    const vue = afficherConnecte()

    await vue.get('.nav-actions .btn-primary').trigger('click')
    await flushPromises()

    expect(alerte).toHaveBeenCalledExactlyOnceWith(
      'Une erreur est survenue : vous êtes toujours connecté.',
    )
    expect(useAuthStore().isAuthenticated).toBe(true)
  })
})

describe('App (pied de page)', () => {
  it('affiche la version du site, inscrite à la construction (dev hors image publiée)', () => {
    const vue = mount(App, {
      global: {
        stubs: { RouterLink: true, RouterView: true, HeaderSearch: true, WebtoonModal: true },
      },
    })

    expect(vue.get('.app-footer').text()).toContain(`Dramatoons.ovh · ${__APP_VERSION__}`)
    expect(__APP_VERSION__).toBe('dev')
  })

  it('mène aux mentions légales, à côté de la politique de confidentialité', () => {
    const vue = mount(App, {
      global: {
        stubs: {
          RouterLink: RouterLinkStub,
          RouterView: true,
          HeaderSearch: true,
          WebtoonModal: true,
        },
      },
    })
    const liens = vue
      .findAllComponents(RouterLinkStub)
      .filter((lien) => lien.element.closest('.footer-links'))
      .map((lien) => [lien.props('to'), lien.text()])

    expect(liens).toContainEqual(['/privacy', 'Politique de confidentialité'])
    expect(liens).toContainEqual(['/mentions-legales', 'Mentions légales'])
    const separateurs = vue.findAll('.footer-links .footer-separator')
    expect(separateurs).toHaveLength(2)
    expect(separateurs.every((point) => point.attributes('aria-hidden') === 'true')).toBe(true)
  })
})

describe('App (mesure de la fréquentation)', () => {
  it('compte le webtoon ouvert depuis la recherche rapide', async () => {
    const vue = afficherConnecte()
    const webtoon = { id: 5, title: { title: 'Solo' }, publish: true } as Webtoon
    useWebtoonsStore().ajouter(webtoon)

    vue.getComponent(HeaderSearch).vm.$emit('selectWebtoon', 5)
    await flushPromises()

    expect(compterWebtoon).toHaveBeenCalledExactlyOnceWith(webtoon)
  })
})
