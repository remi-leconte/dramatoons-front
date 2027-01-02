import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import api from '@/services/api'
import WebtoonListView from '@/views/admin/WebtoonListView.vue'
import { demandesEnAttente } from '@/__tests__/demandesEnAttente'
import { cliquerColonne, derniersParametres } from '@/__tests__/listeAdministration'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API : chaque appel est simulé et vérifié
vi.mock('@/services/api', () => ({ default: { get: vi.fn<AppelApi>() } }))

// Paramètres de tri de la dernière requête du listing
function dernierTri(): { sortBy: string | null; sortOrder: string | null; order: string[] } {
  const params = derniersParametres()
  return {
    sortBy: params.get('sortBy'),
    sortOrder: params.get('sortOrder'),
    order: [...params.keys()].filter((cle) => cle.startsWith('order[')),
  }
}

async function afficher() {
  const vue = mount(WebtoonListView, { global: { stubs: { RouterLink: true } } })
  await flushPromises()
  return vue
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.get).mockResolvedValue({ data: { member: [], totalItems: 0 } })
})

describe('WebtoonListView (administration des webtoons)', () => {
  it('le premier affichage demande le tri par identifiant croissant, dans le format lu par l’API', async () => {
    await afficher()

    expect(String(vi.mocked(api.get).mock.lastCall?.[0])).toContain('mode=admin')
    expect(dernierTri()).toEqual({ sortBy: 'id', sortOrder: 'asc', order: [] })
  })

  it.each([
    ['Titre', 'title'],
    ['Statut', 'status'],
    ['Publié', 'publish'],
    ['Dernière modification', 'updated'],
  ])('un clic sur « %s » trie par %s, un second clic inverse l’ordre', async (libelle, colonne) => {
    const vue = await afficher()

    await cliquerColonne(vue, libelle)
    expect(dernierTri()).toEqual({ sortBy: colonne, sortOrder: 'asc', order: [] })

    await cliquerColonne(vue, libelle)
    expect(dernierTri()).toEqual({ sortBy: colonne, sortOrder: 'desc', order: [] })
  })

  it('un clic sur « ID », déjà trié par ordre croissant, inverse l’ordre', async () => {
    const vue = await afficher()

    await cliquerColonne(vue, 'ID')
    expect(dernierTri()).toEqual({ sortBy: 'id', sortOrder: 'desc', order: [] })
  })

  it('la case « Non publiés uniquement » ne demande que les webtoons dépubliés', async () => {
    const vue = await afficher()
    const caseNonPublies = vue.get('input[type="checkbox"]')

    await caseNonPublies.setValue(true)
    await vue.get('form').trigger('submit')
    expect(derniersParametres().get('publish')).toBe('false')

    await caseNonPublies.setValue(false)
    await vue.get('form').trigger('submit')
    expect(derniersParametres().has('publish')).toBe(false)
  })

  it('cherche par identifiant', async () => {
    const vue = await afficher()

    await vue.get('input[placeholder="ID..."]').setValue('12')
    await vue.get('form').trigger('submit')

    expect(derniersParametres().get('id')).toBe('12')
  })

  it('affiche la date et l’heure de la dernière modification, et un tiret sans date', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        member: [
          { id: 7, title: { title: 'Solo' }, status: 'ongoing', updated: '2026-11-22T10:05:09' },
          { id: 8, title: { title: 'Duo' }, status: 'ongoing' },
        ],
        totalItems: 2,
      },
    })

    const vue = await afficher()

    const [avec, sans] = vue.findAll('tbody tr')
    const cellules = (ligne: typeof avec) => ligne!.findAll('td').map((td) => td.text())
    expect(cellules(avec)).toContain('22/11/2026 10:05:09')
    expect(cellules(sans)).toContain('-')
  })

  it('affiche les webtoons reçus et calcule le nombre de pages depuis le total', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        member: [{ id: 7, title: { title: 'Solo' }, status: 'ongoing', publish: true }],
        totalItems: 41,
      },
    })

    const vue = await afficher()

    expect(vue.text()).toContain('Solo')
    expect(vue.get('.pagination').text()).toContain('1 / 3')
  })
})

describe('WebtoonListView (demandes pendant un chargement)', () => {
  const page = (id: number, titre: string, totalItems: number) => ({
    member: [{ id, title: { title: titre }, status: 'ongoing', publish: true }],
    totalItems,
  })
  const boutonsDePage = (vue: ReturnType<typeof mount>) =>
    vue.findAll('.pagination button').map((bouton) => bouton.attributes('disabled') !== undefined)

  async function preparer() {
    const { demandes, get } = demandesEnAttente()
    vi.mocked(api.get).mockImplementation(get)
    const vue = mount(WebtoonListView, { global: { stubs: { RouterLink: true } } })
    demandes[0]!.repondre(page(1, 'premier', 100))
    await flushPromises()
    await vue.findAll('.pagination button')[1]!.trigger('click')
    demandes[1]!.repondre(page(2, 'deuxieme', 100))
    await flushPromises()
    expect(vue.get('.pagination').text()).toContain('2 / 5')
    return { demandes, vue }
  }

  it.each([
    [
      'une autre recherche',
      async (vue: ReturnType<typeof mount>) => {
        await vue.get('input[placeholder="Titre..."]').setValue('autre')
        await vue.get('form').trigger('submit')
      },
      { title: 'autre', itemsPerPage: '20' },
    ],
    [
      'un autre nombre de lignes par page',
      (vue: ReturnType<typeof mount>) => vue.findAll('select').pop()!.setValue(50),
      { title: 'ancienne', itemsPerPage: '50' },
    ],
    [
      '« Réinitialiser »',
      (vue: ReturnType<typeof mount>) => vue.get('.btn-secondary').trigger('click'),
      { title: null, itemsPerPage: '20' },
    ],
  ])('%s remplace la demande en cours', async (_, changer, attendus) => {
    const { demandes, vue } = await preparer()
    await vue.get('input[placeholder="Titre..."]').setValue('ancienne')
    await vue.get('form').trigger('submit')

    await changer(vue)

    expect(demandes).toHaveLength(4)
    expect(demandes[2]!.signal?.aborted).toBe(true)
    for (const [cle, valeur] of Object.entries({ ...attendus, page: '1' })) {
      expect(demandes[3]!.params.get(cle)).toBe(valeur)
    }
    await flushPromises()
    expect(vue.find('.loading').exists()).toBe(true)

    demandes[3]!.repondre(page(4, 'nouveau', 60))
    demandes[2]!.repondre(page(3, 'ancien', 200))
    await flushPromises()

    expect(vue.get('tbody').text()).toContain('nouveau')
    expect(vue.get('tbody').text()).not.toContain('ancien')
    expect(vue.get('.pagination').text()).toContain(
      attendus.itemsPerPage === '50' ? '1 / 2' : '1 / 3',
    )
  })

  it('grise « Précédent » et « Suivant » pendant le chargement, et les rend après une réponse', async () => {
    const { demandes, vue } = await preparer()
    expect(boutonsDePage(vue)).toEqual([false, false])

    await vue.findAll('.pagination button')[1]!.trigger('click')
    expect(boutonsDePage(vue)).toEqual([true, true])
    demandes[2]!.repondre(page(3, 'troisieme', 100))
    await flushPromises()
    expect(boutonsDePage(vue)).toEqual([false, false])
  })

  describe('échec du chargement', () => {
    const message = "La liste des webtoons n'a pas pu être chargée."

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
    })

    it('à l’ouverture, le dit au lieu d’annoncer une liste vide, et « Réessayer » la charge', async () => {
      const { demandes, get } = demandesEnAttente()
      vi.mocked(api.get).mockImplementation(get)
      const vue = mount(WebtoonListView, { global: { stubs: { RouterLink: true } } })
      demandes[0]!.echouer(new Error('panne'))
      await flushPromises()

      expect(vue.get('[role="alert"]').text()).toContain(message)
      expect(vue.text()).not.toContain('Aucun webtoon')
      expect(vue.find('table').exists()).toBe(false)

      await vue.get('[role="alert"] button').trigger('click')
      expect(vue.find('[role="alert"]').exists()).toBe(false)
      demandes[1]!.repondre(page(1, 'premier', 1))
      await flushPromises()
      expect(vue.get('tbody').text()).toContain('premier')
    })

    it.each([
      [
        'de page',
        (vue: ReturnType<typeof mount>) => vue.findAll('.pagination button')[1]!.trigger('click'),
      ],
      ['de tri', (vue: ReturnType<typeof mount>) => vue.get('th.sortable').trigger('click')],
      ['de filtre', (vue: ReturnType<typeof mount>) => vue.get('form').trigger('submit')],
    ])('après un changement %s, remplace l’ancienne liste et ses pages', async (_, changer) => {
      const { demandes, vue } = await preparer()
      await changer(vue)
      demandes[2]!.echouer(new Error('panne'))
      await flushPromises()

      expect(vue.get('[role="alert"]').text()).toContain(message)
      expect(vue.text()).not.toContain('deuxieme')
      expect(vue.find('table').exists()).toBe(false)
      expect(vue.find('.pagination').exists()).toBe(false)
    })

    it('« Réessayer » renvoie la même demande, même si un filtre a été saisi depuis', async () => {
      const { demandes, vue } = await preparer()
      await vue.findAll('.pagination button')[1]!.trigger('click')
      demandes[2]!.echouer(new Error('panne'))
      await flushPromises()

      await vue.get('input[placeholder="Titre..."]').setValue('saisi')
      await vue.get('[role="alert"] button').trigger('click')
      expect(demandes[3]!.url).toBe(demandes[2]!.url)
      demandes[3]!.repondre(page(3, 'troisieme', 100))
      await flushPromises()

      expect(vue.get('.pagination').text()).toContain('3 / 5')
      const champ = vue.get('input[placeholder="Titre..."]').element as HTMLInputElement
      expect(champ.value).toBe('saisi')
    })

    it('ne dit rien pour une demande remplacée par une autre', async () => {
      const { demandes, vue } = await preparer()
      await vue.get('form').trigger('submit')
      await vue.get('form').trigger('submit')
      await flushPromises()

      expect(demandes[2]!.signal?.aborted).toBe(true)
      expect(vue.find('[role="alert"]').exists()).toBe(false)
      expect(vue.find('.loading').exists()).toBe(true)
    })
  })
})
