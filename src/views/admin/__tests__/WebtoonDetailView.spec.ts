import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  enableAutoUnmount,
  flushPromises,
  mount,
  RouterLinkStub,
  type VueWrapper,
} from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, type AxiosResponse } from 'axios'
import api from '@/services/api'
import { confirmer } from '@/services/confirmation'
import { useAuthStore } from '@/stores/auth'
import WebtoonDetailView from '@/views/admin/WebtoonDetailView.vue'
import WebtoonCoverUploader from '@/components/modal/WebtoonCoverUploader.vue'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API
vi.mock('@/services/api', () => ({
  default: {
    get: vi.fn<AppelApi>(),
    patch: vi.fn<AppelApi>(),
    post: vi.fn<AppelApi>(),
    delete: vi.fn<AppelApi>(),
  },
  COVER_BASE_URL: 'https://api.test/upload/cover/',
}))
vi.mock('@/services/confirmation', async (original) => ({
  ...(await original<typeof import('@/services/confirmation')>()),
  confirmer: vi.fn<typeof confirmer>(),
}))
// Réactive, comme celle de Vue Router : la vue réutilisée doit suivre un changement d'id
const route = await vi.hoisted(async () => {
  const { reactive } = await import('vue')
  return reactive({ params: { id: '1' } })
})
const naviguer = vi.hoisted(() => vi.fn<(chemin: string) => void>())
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push: naviguer }),
}))

const UPDATED = '2026-11-22T10:00:00+00:00'

function simulerApi(image?: string, suivis: unknown[] = [], publish = true) {
  vi.mocked(api.get).mockImplementation(async (url: unknown) =>
    /^\/webtoons\/\d+$/.test(String(url))
      ? {
          data: {
            id: 1,
            title: { title: 'Solo' },
            image,
            updated: UPDATED,
            status: 'ongoing',
            publish,
          },
        }
      : String(url).endsWith('/homonymes')
        ? { data: { member: [] } }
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

  it('affiche les suivis des lecteurs, avec leur état en français et un tiret sans état', async () => {
    simulerApi(undefined, [
      { id: 30, state: 'reading', rate: 4, bookmark: 12, reader: { id: 4, login: 'lecteur' } },
      { id: 31, state: 'pause' },
      { id: 32, state: 'break' },
      { id: 33, state: 'completed' },
      { id: 34, state: null, bookmark: 3 },
    ])

    const vue = await ouvrir()

    expect(vue.text()).toContain('Lecteurs associés (5)')
    expect(vue.findAll('tbody tr').map((ligne) => ligne.findAll('td')[1]!.text())).toEqual([
      'En cours',
      'En pause',
      'Pas intéressé',
      'Terminé',
      '-',
    ])
  })

  it.each([
    ['mène à la fiche de chaque lecteur pour un administrateur', 'ROLE_ADMIN', true],
    ['donne le nom des lecteurs sans lien à un modérateur', 'ROLE_MODO', false],
  ])('%s', async (_cas, role, avecLien) => {
    useAuthStore().setUser({ id: 7, login: 'moi', roles: [role], verified: true })
    simulerApi(undefined, [
      { id: 30, state: 'reading', reader: { id: 4, login: 'lecteur' } },
      { id: 31, state: 'pause', reader: { id: 5, login: 'lectrice' } },
    ])

    const vue = mount(WebtoonDetailView, { global: { stubs: { RouterLink: RouterLinkStub } } })
    await flushPromises()

    const lignes = vue.findAll('tbody tr')
    expect(lignes[0]!.text()).toContain('lecteur')
    expect(lignes[1]!.text()).toContain('lectrice')
    const liens = vue
      .findAllComponents(RouterLinkStub)
      .map((lien) => [lien.text(), lien.props('to')])
      .filter(([, adresse]) => String(adresse).startsWith('/admin/users'))
    expect(liens).toEqual(
      avecLien
        ? [
            ['lecteur →', '/admin/users/4'],
            ['lectrice →', '/admin/users/5'],
          ]
        : [],
    )
  })

  it.each([
    ['dépublie un webtoon publié', true],
    ['publie un webtoon dépublié', false],
  ])('%s à l’enregistrement', async (_cas, publish) => {
    vi.stubGlobal('alert', vi.fn<() => void>())
    simulerApi(undefined, [], publish)
    const vue = await ouvrir()

    const interrupteur = vue
      .findAll('.toggle-row')
      .find((ligne) => ligne.text().startsWith('Publié'))!
      .get<HTMLInputElement>('input')
    expect(interrupteur.element.checked).toBe(publish)
    await interrupteur.setValue(!publish)
    expect(api.patch).not.toHaveBeenCalled()
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/webtoons/1', {
      title: { title: 'Solo' },
      status: 'ongoing',
      publish: !publish,
    })
  })

  it.each([
    ['la date et l’heure', '2026-11-22T10:05:09', '22/11/2026 10:05:09'],
    ['un tiret sans date', undefined, '-'],
  ])('affiche %s de la dernière modification', async (_cas, updated, attendu) => {
    vi.mocked(api.get).mockImplementation(async (url: unknown) =>
      String(url) === '/webtoons/1'
        ? { data: { id: 1, title: { title: 'Solo' }, status: 'ongoing', updated } }
        : { data: { member: [], totalItems: 0 } },
    )

    const vue = await ouvrir()

    const champ = vue.findAll('.field').find((f) => f.text().startsWith('Dernière modification'))!
    expect(champ.get('input').element.value).toBe(attendu)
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

  describe('échec d’une action', () => {
    const alerte = vi.fn<(message: string) => void>()
    const echecAffiche = (vue: VueWrapper) => vue.get('form [role="alert"]').text()
    const titre = (vue: VueWrapper) =>
      (vue.get('input.app-input-field').element as HTMLInputElement).value
    const choisirCouverture = (vue: VueWrapper) =>
      vue.getComponent(WebtoonCoverUploader).vm.$emit('file-selected', new File(['x'], 'c.jpg'))
    const refus = (champ: string, message: string) =>
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 422,
        data: { violations: [{ propertyPath: champ, message }] },
      } as AxiosResponse)

    async function enregistrer(vue: VueWrapper) {
      await vue.get('input.app-input-field').setValue('Titre saisi')
      await vue.get('form').trigger('submit')
      await flushPromises()
    }

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.stubGlobal('alert', alerte)
      vi.mocked(confirmer).mockResolvedValue(true)
      simulerApi()
    })

    it('dit ce que la suppression efface, et ne fait rien si on y renonce', async () => {
      vi.mocked(confirmer).mockResolvedValue(false)
      const vue = await ouvrir()

      await vue.get('button.danger').trigger('click')
      await flushPromises()

      expect(confirmer).toHaveBeenCalledExactlyOnceWith({
        question:
          'Voulez-vous vraiment supprimer ce webtoon ? Il sera effacé définitivement, avec sa couverture et les suivis de tous ses lecteurs.',
        bouton: 'Supprimer le webtoon',
      })
      expect(api.delete).not.toHaveBeenCalled()
      expect(naviguer).not.toHaveBeenCalled()
    })

    it('dit que rien n’est enregistré, et garde la saisie', async () => {
      vi.mocked(api.patch).mockRejectedValue(new Error('réseau coupé'))
      const vue = await ouvrir()
      await enregistrer(vue)

      expect(echecAffiche(vue)).toBe("Les modifications n'ont pas été enregistrées.")
      expect(titre(vue)).toBe('Titre saisi')
      expect(alerte).not.toHaveBeenCalled()
    })

    it('dit que rien n’est enregistré quand la couverture échoue, avec la raison de l’API', async () => {
      vi.mocked(api.post).mockRejectedValue(refus('file', "L'image doit être au format JPEG."))
      const vue = await ouvrir()
      choisirCouverture(vue)
      await enregistrer(vue)

      expect(echecAffiche(vue)).toBe(
        "Les modifications n'ont pas été enregistrées. L'image doit être au format JPEG.",
      )
      expect(api.patch).not.toHaveBeenCalled()
    })

    it('dit que seule la couverture est enregistrée, avec la raison de l’API', async () => {
      vi.mocked(api.patch).mockRejectedValue(refus('title.title', 'Le titre est obligatoire.'))
      const vue = await ouvrir()
      choisirCouverture(vue)
      await enregistrer(vue)

      expect(echecAffiche(vue)).toBe(
        'La couverture a été enregistrée, mais pas les autres modifications. Le titre est obligatoire.',
      )
      expect(titre(vue)).toBe('Titre saisi')
    })

    it('dit que le webtoon n’est pas supprimé, et reste sur la fiche', async () => {
      vi.mocked(api.delete).mockRejectedValue(new Error('réseau coupé'))
      const vue = await ouvrir()
      await vue.get('button.danger').trigger('click')
      await flushPromises()

      expect(echecAffiche(vue)).toBe("Le webtoon n'a pas été supprimé.")
      expect(titre(vue)).toBe('Solo')
      expect(naviguer).not.toHaveBeenCalled()
    })

    it('revient à la liste après une suppression réussie', async () => {
      const vue = await ouvrir()
      await vue.get('button.danger').trigger('click')
      await flushPromises()

      expect(api.delete).toHaveBeenCalledExactlyOnceWith('/webtoons/1')
      expect(naviguer).toHaveBeenCalledExactlyOnceWith('/admin/webtoons')
    })

    it('annonce un enregistrement réussi comme avant, et efface l’ancien échec', async () => {
      vi.mocked(api.patch).mockRejectedValueOnce(new Error('réseau coupé'))
      const vue = await ouvrir()
      await enregistrer(vue)
      await enregistrer(vue)

      expect(alerte).toHaveBeenCalledExactlyOnceWith('Modifications enregistrées.')
      expect(vue.find('[role="alert"]').exists()).toBe(false)
    })

    it.each([
      ['un enregistrement', 'patch' as const, 'form', 'submit'],
      ['une suppression', 'delete' as const, 'button.danger', 'click'],
    ])(
      'grise « Enregistrer » et « Supprimer » pendant %s, efface l’ancien message, et les rend après l’échec',
      async (_, methode, selecteur, evenement) => {
        const vue = await ouvrir()
        const grises = () =>
          vue.findAll('.form-actions button').map((b) => b.attributes('disabled') !== undefined)
        vi.mocked(api[methode]).mockRejectedValueOnce(new Error('réseau coupé'))
        await vue.get(selecteur).trigger(evenement)
        await flushPromises()
        expect(echecAffiche(vue)).not.toBe('')

        let echouer: (raison: Error) => void = () => {}
        vi.mocked(api[methode]).mockReturnValue(new Promise((_, reject) => (echouer = reject)))
        await vue.get(selecteur).trigger(evenement)
        expect(grises()).toEqual([true, true])
        expect(vue.find('[role="alert"]').exists()).toBe(false)

        echouer(new Error('réseau coupé'))
        await flushPromises()
        expect(grises()).toEqual([false, false])
        expect(echecAffiche(vue)).not.toBe('')
      },
    )

    it.each([
      ['enregistrement', 'patch' as const, 'form', 'submit'],
      ['suppression', 'delete' as const, 'button.danger', 'click'],
    ])(
      'n’affiche pas l’échec reçu après être passé à un autre webtoon (%s)',
      async (_, methode, selecteur, evenement) => {
        let echouer: (raison: Error) => void = () => {}
        vi.mocked(api[methode]).mockReturnValue(new Promise((_, reject) => (echouer = reject)))
        const vue = await ouvrir()
        await vue.get(selecteur).trigger(evenement)

        route.params.id = '2'
        await flushPromises()
        echouer(new Error('réseau coupé'))
        await flushPromises()
        expect(vue.find('form').exists()).toBe(true)
        expect(vue.find('[role="alert"]').exists()).toBe(false)
      },
    )

    it('efface l’échec d’un webtoon en passant à un autre', async () => {
      vi.mocked(api.patch).mockRejectedValue(new Error('réseau coupé'))
      const vue = await ouvrir()
      await enregistrer(vue)
      expect(echecAffiche(vue)).not.toBe('')

      route.params.id = '2'
      await flushPromises()
      expect(vue.find('[role="alert"]').exists()).toBe(false)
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
        if (String(url).endsWith('/homonymes')) return { data: { member: [] } }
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

    it('grise les boutons pendant une suppression, et les rend après son échec', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(confirmer).mockResolvedValue(true)
      let echouer: (raison: Error) => void = () => {}
      vi.mocked(api.delete).mockReturnValue(new Promise((_, reject) => (echouer = reject)))
      const vue = await ouvrir()
      await bouton(vue, 'Suivant').trigger('click')
      await flushPromises()

      await vue.get('button.danger').trigger('click')
      await flushPromises()
      expect(grises(vue)).toEqual([true, true])

      echouer(new Error('réseau coupé'))
      await flushPromises()
      expect(grises(vue)).toEqual([false, false])
    })

    it('n’affiche pas l’échec d’une page demandée pour un webtoon quitté', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      let echouer: (raison: Error) => void = () => {}
      repondrePage2 = () => new Promise((_, reject) => (echouer = reject))
      const vue = await ouvrir()
      await bouton(vue, 'Suivant').trigger('click')

      route.params.id = '2'
      await flushPromises()
      echouer(new Error('réseau coupé'))
      await flushPromises()
      expect(vue.find('[role="alert"]').exists()).toBe(false)
    })

    it('n’affiche aucun bouton de page quand tout tient sur une page', async () => {
      simulerApi(undefined, [suivi(1)])
      const vue = await ouvrir()

      expect(vue.find('.pagination').exists()).toBe(false)
    })

    it('grise les boutons pendant le chargement, et garde la page affichée après un échec, avec un message', async () => {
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
      expect(vue.get('.admin-table + [role="alert"]').text()).toBe(
        "La page demandée n'a pas pu être chargée.",
      )
      expect(erreur).toHaveBeenCalled()

      await bouton(vue, 'Précédent').trigger('click')
      expect(vue.find('[role="alert"]').exists()).toBe(false)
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
        if (String(url).endsWith('/homonymes')) return { data: { member: [] } }
        return { data: { id: 1, title: { title: 'Solo' } } }
      })
      const vue = await ouvrir()

      expect(vue.text()).toContain('Impossible de charger ce webtoon.')
      expect(vue.text()).not.toContain('Lecteurs associés')
      erreur.mockRestore()
    })
  })
})
