import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import api from '@/services/api'
import HeaderSearch from '@/components/HeaderSearch.vue'
import { demandesEnAttente } from '@/__tests__/demandesEnAttente'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API : la recherche est simulée
vi.mock('@/services/api', () => ({
  default: { get: vi.fn<AppelApi>() },
  COVER_BASE_URL: 'https://api.test/upload/cover/',
}))

async function rechercher(webtoons: unknown[]) {
  vi.mocked(api.get).mockResolvedValue({ data: { member: webtoons } })
  const vue = mount(HeaderSearch)
  await vue.get('input').setValue('solo')
  await vi.advanceTimersByTimeAsync(300)
  await flushPromises()
  return vue
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.useRealTimers()
})

describe('HeaderSearch (recherche du bandeau)', () => {
  it('affiche le visuel de remplacement, sans image, pour un webtoon sans couverture', async () => {
    const vue = await rechercher([{ id: 1, title: { title: 'Solo' } }])

    expect(vue.find('img.result-cover').exists()).toBe(false)
    expect(vue.find('.cover-placeholder').exists()).toBe(true)
  })

  it("affiche la couverture d'un webtoon qui en a une", async () => {
    const vue = await rechercher([{ id: 1, title: { title: 'Solo' }, image: 'abc.jpg' }])

    expect(vue.get('img.result-cover').attributes('src')).toBe(
      'https://api.test/upload/cover/abc.jpg',
    )
    expect(vue.find('.cover-placeholder').exists()).toBe(false)
  })

  it('remplace une couverture qui ne se charge pas par le visuel de remplacement', async () => {
    const vue = await rechercher([{ id: 1, title: { title: 'Solo' }, image: 'absente.jpg' }])

    await vue.get('img.result-cover').trigger('error')

    expect(vue.find('img.result-cover').exists()).toBe(false)
    expect(vue.find('.cover-placeholder').exists()).toBe(true)
  })

  it("essaie de nouveau la couverture d'un webtoon dont l'image a changé depuis une erreur", async () => {
    const vue = await rechercher([{ id: 1, title: { title: 'Solo' }, image: 'absente.jpg' }])
    await vue.get('img.result-cover').trigger('error')

    vi.mocked(api.get).mockResolvedValue({
      data: { member: [{ id: 1, title: { title: 'Solo' }, image: 'nouvelle.jpg' }] },
    })
    await vue.get('input').setValue('solo l')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()

    expect(vue.get('img.result-cover').attributes('src')).toBe(
      'https://api.test/upload/cover/nouvelle.jpg',
    )
  })
})

describe('HeaderSearch (état du suivi)', () => {
  it.each([
    ['reading', 'En cours'],
    ['pause', 'En pause'],
    ['break', 'Pas intéressé'],
    ['completed', 'Terminé'],
  ])('affiche l’état %s sous le nom « %s »', async (state, libelle) => {
    const vue = await rechercher([
      { id: 1, title: { title: 'Solo' }, userProgress: { id: 3, state } },
    ])

    expect(vue.findAll('span').map((texte) => texte.text())).toContain(libelle)
  })
})

describe('HeaderSearch (texte modifié pendant une recherche)', () => {
  const resultat = (id: number, titre: string) => ({ member: [{ id, title: { title: titre } }] })

  async function taper(vue: ReturnType<typeof mount>, texte: string) {
    await vue.get('input').setValue(texte)
    await vi.advanceTimersByTimeAsync(300)
  }

  function preparer() {
    const { demandes, get } = demandesEnAttente()
    vi.mocked(api.get).mockImplementation(get)
    return { demandes, vue: mount(HeaderSearch) }
  }

  it('n’affiche que les résultats du dernier texte, même si les premiers arrivent après', async () => {
    const { demandes, vue } = preparer()
    await taper(vue, 'solo')
    await taper(vue, 'solo leveling')

    expect(demandes.map(({ params }) => params.get('title'))).toEqual(['solo', 'solo leveling'])
    expect(demandes[0]!.signal?.aborted).toBe(true)

    demandes[1]!.repondre(resultat(2, 'Solo Leveling'))
    demandes[0]!.repondre(resultat(1, 'Solo'))
    await flushPromises()

    expect(vue.findAll('.result-title').map((titre) => titre.text())).toEqual(['Solo Leveling'])
  })

  it('garde « Recherche en cours... » dès la frappe, sans montrer les résultats du texte précédent', async () => {
    const { demandes, vue } = preparer()
    await taper(vue, 'solo')

    await vue.get('input').setValue('solo leveling')
    demandes[0]!.repondre(resultat(1, 'Solo'))
    await flushPromises()
    expect(vue.text()).toContain('Recherche en cours...')

    await vi.advanceTimersByTimeAsync(300)
    expect(vue.text()).toContain('Recherche en cours...')
    expect(vue.find('.result-title').exists()).toBe(false)
  })

  it('un échec remplace les résultats du texte précédent par un message, et « Réessayer » relance le même texte sans fermer les résultats', async () => {
    const { demandes, vue } = preparer()
    await taper(vue, 'solo')
    demandes[0]!.repondre(resultat(1, 'Solo'))
    await flushPromises()
    await taper(vue, 'solo leveling')

    demandes[1]!.echouer(new Error('panne'))
    await flushPromises()

    expect(vue.get('[role="alert"]').text()).toContain("La recherche n'a pas pu aboutir.")
    expect(vue.text()).not.toContain('Aucun résultat')
    expect(vue.find('.result-title').exists()).toBe(false)

    await vue.get('[role="alert"] button').trigger('click')
    expect(vue.find('[role="alert"]').exists()).toBe(false)
    expect(vue.text()).toContain('Recherche en cours...')
    await vi.advanceTimersByTimeAsync(300)
    expect(demandes[2]!.params.get('title')).toBe('solo leveling')
    demandes[2]!.repondre(resultat(2, 'Solo Leveling'))
    await flushPromises()

    expect(vue.findAll('.result-title').map((titre) => titre.text())).toEqual(['Solo Leveling'])
  })

  it('un clic sur un bouton retiré de la page avant la fin du clic ne ferme pas les résultats ; un clic ailleurs les ferme', async () => {
    const { demandes, get } = demandesEnAttente()
    vi.mocked(api.get).mockImplementation(get)
    const vue = mount(HeaderSearch, { attachTo: document.body })
    await taper(vue, 'solo')
    demandes[0]!.echouer(new Error('panne'))
    await flushPromises()

    // Dans un navigateur, Vue met la page à jour entre deux écouteurs du même clic, ce que jsdom ne fait pas
    const bouton = vue.get('[role="alert"] button').element
    const conteneur = vue.get('.header-search-wrapper').element
    conteneur.addEventListener('click', () => bouton.remove(), { once: true })
    bouton.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect(vue.find('.search-results-dropdown').exists()).toBe(true)

    document.body.click()
    await flushPromises()
    expect(vue.get('.search-input-container').classes()).not.toContain('is-active')
    vue.unmount()
  })

  it('une recherche sans résultat le dit, sans message d’échec', async () => {
    const { demandes, vue } = preparer()
    await taper(vue, 'solo')
    demandes[0]!.repondre({ member: [] })
    await flushPromises()

    expect(vue.get('.search-results-dropdown').text()).toBe('Aucun résultat pour « solo »')
  })

  it('une recherche abandonnée pour un autre texte n’affiche pas d’échec', async () => {
    const { demandes, vue } = preparer()
    await taper(vue, 'solo')
    await taper(vue, 'solo leveling')
    demandes[1]!.repondre({ member: [] })
    await flushPromises()

    expect(vue.find('[role="alert"]').exists()).toBe(false)
  })

  it.each([
    [
      'le bouton « Effacer »',
      (vue: ReturnType<typeof mount>) => vue.get('.clear-btn').trigger('click'),
    ],
    ['le clavier', (vue: ReturnType<typeof mount>) => vue.get('input').setValue('')],
  ])('un texte effacé par %s annule la recherche en cours', async (_, effacer) => {
    const { demandes, vue } = preparer()
    await taper(vue, 'solo')

    await effacer(vue)

    expect(demandes[0]!.signal?.aborted).toBe(true)
  })

  it('retirée de la page (déconnexion), la recherche annule sa demande et n’en lance plus', async () => {
    const { demandes, vue } = preparer()
    await taper(vue, 'solo')
    await vue.get('input').setValue('solo leveling')

    vue.unmount()
    await vi.advanceTimersByTimeAsync(300)

    expect(demandes).toHaveLength(1)
    expect(demandes[0]!.signal?.aborted).toBe(true)
  })
})
