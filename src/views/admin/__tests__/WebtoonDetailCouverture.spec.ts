import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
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
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push: vi.fn<(chemin: string) => void>() }),
}))

const BLOQUEE = '2026-12-01T10:00:00+00:00'
const RETIRER = 'Retirer et bloquer la couverture'
const AUTORISER = 'Autoriser de nouveau une couverture'

let homonymes: (url: string) => Promise<unknown>

async function ouvrir(champs: Record<string, unknown> = {}, role = 'ROLE_MODO') {
  useAuthStore().setUser({ id: 7, login: 'modo', roles: [role], verified: true })
  vi.mocked(api.get).mockImplementation(async (url: unknown) => {
    if (String(url).endsWith('/homonymes')) return homonymes(String(url))
    if (String(url).startsWith('/webtoon_users')) return { data: { member: [], totalItems: 0 } }
    return { data: { id: 1, title: { title: 'Solo' }, status: 'ongoing', ...champs } }
  })
  const vue = mount(WebtoonDetailView, {
    global: {
      stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } },
    },
  })
  await flushPromises()
  return vue
}

const bouton = (vue: VueWrapper, texte: string) =>
  vue.findAll('button').find((b) => b.text() === texte)
const titre = (vue: VueWrapper) => vue.get('input.app-input-field')
const apercu = (vue: VueWrapper) => vue.find('img[src="blob:apercu"]')
async function choisirCouverture(vue: VueWrapper) {
  const champ = vue.get('input[type="file"]')
  Object.defineProperty(champ.element, 'files', {
    value: [new File(['x'], 'c.jpg', { type: 'image/jpeg' })],
  })
  await champ.trigger('change')
  expect(apercu(vue).exists()).toBe(true)
}
const lecturesDesHomonymes = () =>
  vi.mocked(api.get).mock.calls.filter(([url]) => url === '/webtoons/1/homonymes').length

async function cliquer(vue: VueWrapper, texte: string) {
  await bouton(vue, texte)!.trigger('click')
  await flushPromises()
}

enableAutoUnmount(afterEach)

beforeEach(() => {
  vi.resetAllMocks()
  route.params.id = '1'
  setActivePinia(createPinia())
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('alert', vi.fn<() => void>())
  vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:apercu' })
  vi.mocked(confirmer).mockResolvedValue(true)
  homonymes = async () => ({ data: { member: [] } })
  vi.mocked(api.post).mockResolvedValue({ data: { coverBlockedAt: BLOQUEE } })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("WebtoonDetailView (couverture retirée à la demande d'un ayant droit)", () => {
  it('retire et bloque la couverture, en gardant la saisie en cours mais pas l’image choisie', async () => {
    const vue = await ouvrir({ image: 'a.jpg' })
    await titre(vue).setValue('Titre saisi')
    await choisirCouverture(vue)

    await cliquer(vue, RETIRER)

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/webtoons/1/cover/blocage')
    expect(vue.find('img').exists()).toBe(false)
    expect(vue.text()).toContain('Couverture retirée le 01/12/2026')
    expect((titre(vue).element as HTMLInputElement).value).toBe('Titre saisi')
    expect(lecturesDesHomonymes()).toBe(2)

    await vue.get('form').trigger('submit')
    await flushPromises()
    expect(api.post).toHaveBeenCalledOnce()
    expect(api.patch).toHaveBeenCalledOnce()
  })

  it('propose aussi le blocage d’un webtoon sans couverture', async () => {
    expect(bouton(await ouvrir(), RETIRER)).toBeDefined()
  })

  it.each([
    [
      RETIRER,
      {
        question:
          "Voulez-vous vraiment retirer la couverture à la demande d'un ayant droit ? L'image sera effacée définitivement, et aucune autre ne pourra être envoyée tant qu'un administrateur ne l'aura pas autorisé.",
        bouton: 'Retirer et bloquer la couverture',
      },
    ],
    [
      AUTORISER,
      {
        question:
          "Voulez-vous vraiment autoriser de nouveau une couverture pour ce webtoon ? L'ancienne image ne reviendra pas.",
        bouton: 'Autoriser une couverture',
      },
    ],
  ])('« %s » dit ce qui va se passer, et ne fait rien si on y renonce', async (action, attendu) => {
    vi.mocked(confirmer).mockResolvedValue(false)
    const vue = await ouvrir(action === AUTORISER ? { coverBlockedAt: BLOQUEE } : {}, 'ROLE_ADMIN')

    await cliquer(vue, action)

    expect(confirmer).toHaveBeenCalledExactlyOnceWith(attendu)
    expect(api.post).not.toHaveBeenCalled()
    expect(api.delete).not.toHaveBeenCalled()
  })

  it('dit que la couverture n’a pas été retirée, et la garde affichée', async () => {
    vi.mocked(api.post).mockRejectedValue(new Error('réseau coupé'))
    const vue = await ouvrir({ image: 'a.jpg' })

    await cliquer(vue, RETIRER)

    expect(vue.get('form [role="alert"]').text()).toBe("La couverture n'a pas été retirée.")
    expect(vue.find('img').exists()).toBe(true)
    expect(bouton(vue, RETIRER)!.attributes('disabled')).toBeUndefined()
  })

  it('ne propose à un modérateur ni de lever le blocage ni de supprimer le webtoon', async () => {
    const vue = await ouvrir({ coverBlockedAt: BLOQUEE })

    expect(bouton(vue, AUTORISER)).toBeUndefined()
    expect(bouton(vue, 'Supprimer')).toBeUndefined()
    expect(bouton(vue, RETIRER)).toBeUndefined()
    expect(bouton(vue, 'Enregistrer')).toBeDefined()
  })

  it('un administrateur lève le blocage : l’envoi d’image revient', async () => {
    const vue = await ouvrir({ coverBlockedAt: BLOQUEE }, 'ROLE_ADMIN')
    expect(bouton(vue, 'Supprimer')).toBeDefined()
    expect(vue.find('input[type="file"]').exists()).toBe(false)

    await cliquer(vue, AUTORISER)

    expect(api.delete).toHaveBeenCalledExactlyOnceWith('/webtoons/1/cover/blocage')
    expect(vue.find('input[type="file"]').exists()).toBe(true)
    expect(vue.text()).not.toContain('Couverture retirée le')
    expect(lecturesDesHomonymes()).toBe(2)
  })

  it('dit que la couverture est toujours bloquée quand la levée échoue', async () => {
    vi.mocked(api.delete).mockRejectedValue(new Error('réseau coupé'))
    const vue = await ouvrir({ coverBlockedAt: BLOQUEE }, 'ROLE_ADMIN')

    await cliquer(vue, AUTORISER)

    expect(vue.get('form [role="alert"]').text()).toBe('La couverture est toujours bloquée.')
    expect(vue.text()).toContain('Couverture retirée le 01/12/2026')
  })

  it('un webtoon bloqué qui a de nouveau une image propose de la retirer', async () => {
    const vue = await ouvrir({ coverBlockedAt: BLOQUEE, image: 'revenue.jpg' })

    await cliquer(vue, RETIRER)

    expect(vue.find('img').exists()).toBe(false)
    expect(bouton(vue, RETIRER)).toBeUndefined()
  })

  it('grise toutes les actions pendant le retrait', async () => {
    vi.mocked(api.post).mockReturnValue(new Promise(() => {}))
    const vue = await ouvrir({ coverBlockedAt: BLOQUEE, image: 'revenue.jpg' }, 'ROLE_ADMIN')
    expect(bouton(vue, AUTORISER)).toBeDefined()

    await cliquer(vue, RETIRER)

    expect(vue.findAll('form button').every((b) => b.attributes('disabled') !== undefined)).toBe(
      true,
    )
    expect(vue.getComponent(WebtoonCoverUploader).props('disabled')).toBe(true)
  })

  it('un retrait terminé après le passage à une autre fiche ne marque pas celle-ci comme bloquée', async () => {
    let terminer: (reponse: unknown) => void = () => {}
    vi.mocked(api.post).mockReturnValue(new Promise((resolve) => (terminer = resolve)))
    const vue = await ouvrir({ image: 'a.jpg' })
    await cliquer(vue, RETIRER)

    route.params.id = '2'
    await flushPromises()
    terminer({ data: { coverBlockedAt: BLOQUEE } })
    await flushPromises()

    expect(vue.text()).toContain('Détail Webtoon #2')
    expect(vue.text()).not.toContain('Couverture retirée le')
    expect(vue.find('img').exists()).toBe(true)
  })

  it('une levée terminée après le passage à une autre fiche ne débloque pas celle-ci', async () => {
    let terminer: (reponse: unknown) => void = () => {}
    vi.mocked(api.delete).mockReturnValue(new Promise((resolve) => (terminer = resolve)))
    const vue = await ouvrir({ coverBlockedAt: BLOQUEE }, 'ROLE_ADMIN')
    await cliquer(vue, AUTORISER)

    route.params.id = '2'
    await flushPromises()
    terminer({})
    await flushPromises()

    expect(vue.text()).toContain('Détail Webtoon #2')
    expect(vue.text()).toContain('Couverture retirée le 01/12/2026')
    expect(vue.find('[role="alert"]').exists()).toBe(false)
  })

  it('oublie une image refusée : l’enregistrement suivant part sans elle', async () => {
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 422,
        data: { violations: [{ propertyPath: 'file', message: 'Couverture bloquée.' }] },
      } as AxiosResponse),
    )
    const vue = await ouvrir()
    await choisirCouverture(vue)

    await vue.get('form').trigger('submit')
    await flushPromises()
    expect(vue.get('form [role="alert"]').text()).toContain('Couverture bloquée.')
    expect(apercu(vue).exists()).toBe(false)

    await vue.get('form').trigger('submit')
    await flushPromises()
    expect(api.post).toHaveBeenCalledOnce()
    expect(api.patch).toHaveBeenCalledOnce()
  })
})

describe('WebtoonDetailView (webtoons qui ont un titre en commun)', () => {
  const unHomonyme = async () => ({ data: { member: [{ id: 5, title: { title: 'SOLO' } }] } })

  it('n’affiche rien quand il n’y en a aucun', async () => {
    const vue = await ouvrir()

    expect(vue.find('.homonymes').exists()).toBe(false)
    expect(vue.find('[role="alert"]').exists()).toBe(false)
  })

  it.each([
    ['non bloqué', {}, 'retirez aussi cette couverture'],
    ['bloqué', { coverBlockedAt: BLOQUEE }, 'retirez aussi leur couverture'],
  ])('sur un webtoon %s, prévient avec un lien vers l’autre fiche', async (_, champs, conseil) => {
    homonymes = unHomonyme
    const vue = await ouvrir(champs)

    const avertissement = vue.get('.homonymes')
    expect(avertissement.text().replace(/\s+/g, ' ')).toContain(conseil)
    expect(avertissement.get('a').attributes('href')).toBe('/admin/webtoons/5')
    expect(avertissement.get('a').text()).toBe('SOLO (#5)')
  })

  it('en passant à une autre fiche, n’affiche que les webtoons de celle-ci, même si la première réponse arrive après', async () => {
    let terminer: (reponse: unknown) => void = () => {}
    homonymes = (url) =>
      url === '/webtoons/1/homonymes'
        ? new Promise((resolve) => (terminer = resolve))
        : Promise.resolve({ data: { member: [{ id: 6, title: { title: 'Tower' } }] } })
    const vue = await ouvrir()

    route.params.id = '2'
    await flushPromises()
    terminer(await unHomonyme())
    await flushPromises()

    expect(vue.findAll('.homonymes a').map((a) => a.text())).toEqual(['Tower (#6)'])
  })

  it('n’affiche pas l’échec de la vérification d’une fiche quittée', async () => {
    let echouer: (erreur: Error) => void = () => {}
    homonymes = (url) =>
      url === '/webtoons/1/homonymes'
        ? new Promise((_, reject) => (echouer = reject))
        : Promise.resolve({ data: { member: [] } })
    const vue = await ouvrir()

    route.params.id = '2'
    await flushPromises()
    echouer(new Error('réseau coupé'))
    await flushPromises()

    expect(vue.find('form').exists()).toBe(true)
    expect(vue.find('[role="alert"]').exists()).toBe(false)
  })

  it('en passant à une autre fiche, retire l’avertissement de la précédente', async () => {
    homonymes = (url) => (url === '/webtoons/1/homonymes' ? unHomonyme() : new Promise(() => {}))
    const vue = await ouvrir()
    expect(vue.find('.homonymes').exists()).toBe(true)

    route.params.id = '2'
    await flushPromises()

    expect(vue.find('form').exists()).toBe(true)
    expect(vue.find('.homonymes').exists()).toBe(false)
  })

  it('dit que la vérification a échoué, sans empêcher d’utiliser la fiche', async () => {
    homonymes = () => Promise.reject(new Error('réseau coupé'))
    const vue = await ouvrir()

    expect(vue.get('[role="alert"]').text()).toBe(
      "Impossible de vérifier si d'autres webtoons ont un titre en commun avec celui-ci.",
    )
    expect(vue.find('form').exists()).toBe(true)
  })
})
