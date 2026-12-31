import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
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
      : { data: { member: suivis, totalItems: suivis.length } },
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
        : { data: { member: [], totalItems: 0 } }
    })
    vi.stubGlobal('alert', vi.fn<() => void>())
    const vue = await ouvrir()
    expect(vue.text()).toContain('Détail Webtoon #1')

    route.params.id = '2'
    await flushPromises()

    expect(vue.text()).toContain('Détail Webtoon #2')
    expect((vue.find('input.app-input-field').element as HTMLInputElement).value).toBe('Webtoon 2')
    expect(api.get).toHaveBeenCalledWith('/webtoon_users?webtoon=/webtoons/2&page=1')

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
      if (!id) return Promise.resolve({ data: { member: [], totalItems: 0 } })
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

  describe('pages du tableau des suivis', () => {
    const suivi = (id: number) => ({ id, state: 'reading', bookmark: id })
    const page1 = { member: [suivi(1)], totalItems: 201, view: { next: '/suite' } }
    // Page du milieu : les deux boutons y sont actifs
    const page2 = {
      member: [suivi(202)],
      totalItems: 201,
      view: { previous: '/debut', next: '/fin' },
    }
    const page3 = { member: [suivi(303)], totalItems: 201, view: { previous: '/milieu' } }
    const bouton = (vue: VueWrapper, texte: string) =>
      vue.findAll('.pagination button').find((b) => b.text() === texte)!

    const grises = (vue: VueWrapper) =>
      ['Précédent', 'Suivant'].map(
        (texte) => bouton(vue, texte).attributes('disabled') !== undefined,
      )

    let repondrePage2: () => Promise<unknown>
    let repondrePage3: () => Promise<unknown>

    beforeEach(() => {
      repondrePage2 = async () => ({ data: page2 })
      repondrePage3 = async () => ({ data: page3 })
      vi.mocked(api.get).mockImplementation(async (url: unknown) => {
        const id = /^\/webtoons\/(\d+)$/.exec(String(url))?.[1]
        if (id) return { data: { id: Number(id), title: { title: `Webtoon ${id}` } } }
        if (String(url).endsWith('&page=3')) return repondrePage3()
        return String(url).endsWith('&page=2') ? repondrePage2() : { data: page1 }
      })
    })

    it('donne le nombre total, et la page suivante sans perdre la saisie en cours', async () => {
      const vue = await ouvrir()
      expect(vue.text()).toContain('Lecteurs associés (201)')
      expect(vue.text()).toContain('Page 1')
      expect(grises(vue)).toEqual([true, false])

      await vue.get('input.app-input-field').setValue('Titre saisi')
      await bouton(vue, 'Suivant').trigger('click')
      await flushPromises()

      expect(api.get).toHaveBeenLastCalledWith('/webtoon_users?webtoon=/webtoons/1&page=2')
      expect(vue.get('tbody').text()).toContain('202')
      expect(vue.text()).toContain('Lecteurs associés (201)')
      expect(vue.text()).toContain('Page 2')
      expect(grises(vue)).toEqual([false, false])
      expect((vue.get('input.app-input-field').element as HTMLInputElement).value).toBe(
        'Titre saisi',
      )

      await bouton(vue, 'Suivant').trigger('click')
      await flushPromises()
      expect(vue.get('tbody').text()).toContain('303')
      expect(vue.text()).toContain('Page 3')
      expect(grises(vue)).toEqual([false, true])

      await bouton(vue, 'Précédent').trigger('click')
      await flushPromises()
      expect(api.get).toHaveBeenLastCalledWith('/webtoon_users?webtoon=/webtoons/1&page=2')
      await bouton(vue, 'Précédent').trigger('click')
      await flushPromises()
      expect(api.get).toHaveBeenLastCalledWith('/webtoon_users?webtoon=/webtoons/1&page=1')
      expect(vue.text()).toContain('Page 1')
    })

    it('n’affiche aucun bouton de page quand tout tient sur une page', async () => {
      simulerApi(undefined, [suivi(1)])
      const vue = await ouvrir()

      expect(vue.find('.pagination').exists()).toBe(false)
    })

    it('grise les boutons pendant le chargement, et garde la page affichée après un échec', async () => {
      const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
      let echouer: (raison: Error) => void = () => {}
      repondrePage3 = () => new Promise((_, reject) => (echouer = reject))
      const vue = await ouvrir()
      await bouton(vue, 'Suivant').trigger('click')
      await flushPromises()
      expect(grises(vue)).toEqual([false, false])

      await bouton(vue, 'Suivant').trigger('click')
      expect(grises(vue)).toEqual([true, true])

      echouer(new Error('réseau coupé'))
      await flushPromises()
      expect(grises(vue)).toEqual([false, false])
      expect(vue.text()).toContain('Page 2')
      expect(vue.get('tbody').text()).toContain('202')
      expect(erreur).toHaveBeenCalled()
      erreur.mockRestore()
    })

    it('rend les boutons et garde la page après un enregistrement en échec', async () => {
      const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(api.patch).mockRejectedValue(new Error('réseau coupé'))
      const vue = await ouvrir()
      await bouton(vue, 'Suivant').trigger('click')
      await flushPromises()

      await vue.get('form').trigger('submit')
      await flushPromises()
      expect(grises(vue)).toEqual([false, false])
      expect(vue.text()).toContain('Page 2')
      expect(vue.get('tbody').text()).toContain('202')
      erreur.mockRestore()
    })

    it('grise les boutons pendant un enregistrement, puis revient à la première page', async () => {
      vi.stubGlobal('alert', vi.fn<() => void>())
      let finir: (valeur: unknown) => void = () => {}
      vi.mocked(api.patch).mockReturnValue(new Promise((resolve) => (finir = resolve)))
      const vue = await ouvrir()
      await bouton(vue, 'Suivant').trigger('click')
      await flushPromises()

      await vue.get('form').trigger('submit')
      expect(grises(vue)).toEqual([true, true])

      finir({ data: {} })
      await flushPromises()
      expect(vue.text()).toContain('Page 1')
      expect(vue.get('tbody').text()).not.toContain('202')
      expect(bouton(vue, 'Suivant').attributes('disabled')).toBeUndefined()
    })

    it('ignore la page d’un webtoon quitté, et rend les boutons au nouveau', async () => {
      let repondre: (valeur: unknown) => void = () => {}
      repondrePage2 = () => new Promise((resolve) => (repondre = resolve))
      const vue = await ouvrir()
      await bouton(vue, 'Suivant').trigger('click')

      route.params.id = '2'
      await flushPromises()
      expect(bouton(vue, 'Suivant').attributes('disabled')).toBeUndefined()

      repondre({ data: page2 })
      await flushPromises()
      expect(vue.text()).toContain('Page 1')
      expect(vue.get('tbody').text()).not.toContain('202')
    })

    it('montre l’erreur, et pas « 0 lecteur », si les lecteurs ne se chargent pas à l’ouverture', async () => {
      const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(api.get).mockImplementation(async (url: unknown) => {
        if (String(url).startsWith('/webtoon_users')) throw new Error('réseau coupé')
        return { data: { id: 1, title: { title: 'Solo' } } }
      })
      const vue = await ouvrir()

      expect(vue.text()).toContain('Impossible de charger ce webtoon.')
      expect(vue.text()).not.toContain('Lecteurs associés')
      erreur.mockRestore()
    })
  })
})
