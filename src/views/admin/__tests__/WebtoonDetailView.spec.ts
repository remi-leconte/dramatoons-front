import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import api from '@/services/api'
import WebtoonDetailView from '@/views/admin/WebtoonDetailView.vue'
import WebtoonCoverUploader from '@/components/modal/WebtoonCoverUploader.vue'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API
vi.mock('@/services/api', () => ({
  default: { get: vi.fn<AppelApi>(), patch: vi.fn<AppelApi>(), post: vi.fn<AppelApi>() },
  COVER_BASE_URL: 'https://api.test/upload/cover/',
}))
// Réactive, comme celle de Vue Router : la vue réutilisée doit suivre un changement d'id
const route = await vi.hoisted(async () => {
  const { reactive } = await import('vue')
  return reactive({ params: { id: '1' } })
})
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push: vi.fn<() => void>() }),
}))

const UPDATED = '2026-11-22T10:00:00+00:00'

function simulerApi(image?: string, suivis: unknown[] = []) {
  vi.mocked(api.get).mockImplementation(async (url: unknown) =>
    String(url).startsWith('/webtoons/')
      ? {
          data: {
            id: 1,
            title: { title: 'Solo' },
            image,
            updated: UPDATED,
            status: 'ongoing',
            publish: true,
          },
        }
      : { data: { member: suivis } },
  )
}

async function ouvrir() {
  const vue = mount(WebtoonDetailView, { global: { stubs: { RouterLink: true } } })
  await flushPromises()
  return vue
}

async function afficher(image?: string) {
  simulerApi(image)
  return (await ouvrir()).getComponent(WebtoonCoverUploader)
}

// Une fiche restée affichée suivrait aussi la route partagée des tests suivants
enableAutoUnmount(afterEach)

beforeEach(() => {
  vi.resetAllMocks()
  route.params.id = '1'
  setActivePinia(createPinia())
})

describe("WebtoonDetailView (fiche d'un webtoon dans l'administration)", () => {
  it('ne demande aucune image pour un webtoon sans couverture', async () => {
    const couverture = await afficher(undefined)

    expect(couverture.props('imageUrl')).toBeNull()
    expect(couverture.find('img').exists()).toBe(false)
  })

  it("affiche la couverture d'un webtoon qui en a une", async () => {
    const couverture = await afficher('abc.jpg')

    expect(couverture.props('imageUrl')).toBe(
      `https://api.test/upload/cover/abc.jpg?t=${new Date(UPDATED).getTime()}`,
    )
  })

  it('affiche les suivis des lecteurs reçus de l’API', async () => {
    simulerApi(undefined, [
      { id: 30, state: 'reading', rate: 4, bookmark: 12, reader: { id: 4, login: 'lecteur' } },
    ])

    const vue = await ouvrir()

    expect(vue.text()).toContain('Lecteurs associés (1)')
    expect(vue.text()).toContain('reading')
  })

  it('passe au webtoon demandé quand seul l’id de la page change, et enregistre celui-là', async () => {
    vi.mocked(api.get).mockImplementation(async (url: unknown) => {
      const id = /^\/webtoons\/(\d+)$/.exec(String(url))?.[1]
      return id
        ? { data: { id: Number(id), title: { title: `Webtoon ${id}` }, status: 'ongoing' } }
        : { data: { member: [] } }
    })
    vi.stubGlobal('alert', vi.fn<() => void>())
    const vue = await ouvrir()
    expect(vue.text()).toContain('Détail Webtoon #1')

    route.params.id = '2'
    await flushPromises()

    expect(vue.text()).toContain('Détail Webtoon #2')
    expect((vue.find('input.app-input-field').element as HTMLInputElement).value).toBe('Webtoon 2')
    expect(api.get).toHaveBeenCalledWith('/webtoon_users?webtoon=/webtoons/2')

    await vue.find('form').trigger('submit')
    await flushPromises()
    expect(api.patch).toHaveBeenCalledWith('/webtoons/2', expect.anything())
    expect(api.patch).not.toHaveBeenCalledWith('/webtoons/1', expect.anything())
  })

  it('n’affiche plus le webtoon précédent si le nouveau ne se charge pas', async () => {
    simulerApi()
    const vue = await ouvrir()
    expect(vue.find('form').exists()).toBe(true)

    vi.mocked(api.get).mockRejectedValue(new Error('réseau coupé'))
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    route.params.id = '2'
    await flushPromises()

    expect(vue.find('form').exists()).toBe(false)
    expect(vue.text()).toContain('Impossible de charger ce webtoon.')
    expect(vue.text()).not.toContain('Solo')
    expect(erreur).toHaveBeenCalled()
    erreur.mockRestore()
  })

  it('ignore la réponse d’un webtoon quitté qui arrive après celle du nouveau', async () => {
    simulerApi()
    const vue = await ouvrir()

    // Chargement du webtoon 2 retenu, celui du webtoon 3 immédiat
    let repondreDeux: (valeur: unknown) => void = () => {}
    vi.mocked(api.get).mockImplementation((url: unknown) => {
      const id = /^\/webtoons\/(\d+)$/.exec(String(url))?.[1]
      if (!id) return Promise.resolve({ data: { member: [] } })
      const reponse = {
        data: { id: Number(id), title: { title: `Webtoon ${id}` }, status: 'ongoing' },
      }
      return id === '2'
        ? new Promise((resolve) => (repondreDeux = () => resolve(reponse)))
        : Promise.resolve(reponse)
    })
    route.params.id = '2'
    await flushPromises()
    route.params.id = '3'
    await flushPromises()
    repondreDeux(undefined)
    await flushPromises()

    expect(vue.text()).toContain('Détail Webtoon #3')
    expect((vue.find('input.app-input-field').element as HTMLInputElement).value).toBe('Webtoon 3')
  })

  it('enregistre le webtoon de départ quand on change de fiche pendant l’envoi de sa couverture', async () => {
    simulerApi()
    vi.stubGlobal('alert', vi.fn<() => void>())
    let finirEnvoi: (valeur: unknown) => void = () => {}
    vi.mocked(api.post).mockReturnValue(new Promise((resolve) => (finirEnvoi = resolve)))
    const vue = await ouvrir()

    vue.getComponent(WebtoonCoverUploader).vm.$emit('file-selected', new File(['x'], 'c.jpg'))
    await vue.find('form').trigger('submit')
    route.params.id = '2'
    await flushPromises()
    finirEnvoi({ data: {} })
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/webtoons/1/cover', expect.anything(), expect.anything())
    expect(api.patch).toHaveBeenCalledTimes(1)
    expect(api.patch).toHaveBeenCalledWith('/webtoons/1', {
      title: { title: 'Solo' },
      status: 'ongoing',
      publish: true,
    })
  })
})
