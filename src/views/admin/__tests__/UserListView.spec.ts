import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import UserListView from '@/views/admin/UserListView.vue'
import { demandesEnAttente } from '@/__tests__/demandesEnAttente'
import { cliquerColonne, derniersParametres } from '@/__tests__/listeAdministration'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API
vi.mock('@/services/api', () => ({
  default: { get: vi.fn<AppelApi>(), post: vi.fn<AppelApi>(), patch: vi.fn<AppelApi>() },
}))

beforeEach(() => {
  vi.resetAllMocks()
  setActivePinia(createPinia())
})

describe('UserListView (administration des utilisateurs)', () => {
  it('affiche les utilisateurs reçus et calcule le nombre de pages depuis le total', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        member: [
          { id: 4, login: 'lecteur', email: 'lecteur@dramatoons.test', roles: ['ROLE_USER'] },
        ],
        totalItems: 41,
      },
    })

    const vue = mount(UserListView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()

    expect(vue.text()).toContain('lecteur@dramatoons.test')
    expect(vue.get('.pagination').text()).toContain('1 / 3')
  })

  it('affiche la date et l’heure de la dernière connexion, et un tiret sans connexion', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        member: [
          { id: 4, login: 'connecte', roles: ['ROLE_USER'], lastLogin: '2026-11-22T10:05:09' },
          { id: 5, login: 'jamais', roles: ['ROLE_USER'] },
        ],
        totalItems: 2,
      },
    })

    const vue = mount(UserListView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()

    const [connecte, jamais] = vue.findAll('tbody tr')
    const cellules = (ligne: typeof connecte) => ligne!.findAll('td').map((td) => td.text())
    expect(cellules(connecte)).toContain('22/11/2026 10:05:09')
    expect(cellules(jamais)).toContain('-')
  })

  it('un compte sans email affiche un tiret, et son bouton d’envoi du mot de passe oublié est grisé', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        member: [
          { id: 4, login: 'avec-adresse', email: 'lecteur@dramatoons.test', roles: ['ROLE_USER'] },
          { id: 5, login: 'sans-adresse', roles: ['ROLE_USER'] },
        ],
        totalItems: 2,
      },
    })

    const vue = mount(UserListView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()

    const [avec, sans] = vue.findAll('tbody tr')
    expect(sans!.get('.email-cell').text()).toBe('—')
    expect(sans!.find('.email-cell .status-dot').exists()).toBe(false)
    expect(avec!.find('.email-cell .status-dot').exists()).toBe(true)
    expect(sans!.get('button.action-btn').attributes('disabled')).toBeDefined()
    expect(sans!.get('button.action-btn').attributes('title')).toBe(
      'Ce compte n’a pas d’adresse email.',
    )
    expect(avec!.get('button.action-btn').attributes('disabled')).toBeUndefined()
    expect(avec!.get('button.action-btn').attributes('title')).toBeUndefined()

    await sans!.get('button.toggle-btn').trigger('click')
    expect(vue.get('.user-info').text()).toContain('Email : —')
  })

  it('grise la désactivation de son propre compte, avec un message au survol, pas celle d’un autre administrateur', async () => {
    useAuthStore().setUser({ id: 4, login: 'moi', roles: ['ROLE_ADMIN'], verified: true })
    vi.mocked(api.get).mockResolvedValue({
      data: {
        member: [
          { id: 4, login: 'moi', roles: ['ROLE_ADMIN'], publish: true },
          { id: 5, login: 'autre', roles: ['ROLE_ADMIN'], publish: true },
        ],
        totalItems: 2,
      },
    })
    vi.mocked(api.patch).mockResolvedValue({ data: {} })

    const vue = mount(UserListView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()

    const [moi, autre] = vue.findAll('button.toggle-btn')
    expect(moi!.attributes('disabled')).toBeDefined()
    expect(moi!.attributes('title')).toBe('Vous ne pouvez pas désactiver votre propre compte.')
    expect(autre!.attributes('disabled')).toBeUndefined()
    expect(autre!.attributes('title')).toBeUndefined()

    await autre!.trigger('click')
    await vue.get('.modal-actions .btn-primary').trigger('click')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/5', { publish: false })
  })

  it('donne l’attente quand le site a reçu trop de demandes de mot de passe oublié (429)', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        member: [
          { id: 4, login: 'lecteur', email: 'lecteur@dramatoons.test', roles: ['ROLE_USER'] },
        ],
        totalItems: 1,
      },
    })
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 429,
        data: {},
        headers: new AxiosHeaders({ 'retry-after': '600' }),
      } as AxiosResponse),
    )
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})

    const vue = mount(UserListView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()
    await vue.get('button.action-btn').trigger('click')
    await vue.get('.modal-actions .btn-primary').trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/forgot-password', {
      email: 'lecteur@dramatoons.test',
    })
    expect(alerte).toHaveBeenCalledExactlyOnceWith(
      'Trop de demandes en ce moment. Réessayez dans 10 minutes.',
    )
  })
})

describe('UserListView (envoi du mot de passe oublié)', () => {
  async function envoyer() {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        member: [
          { id: 4, login: 'premier', email: 'premier@dramatoons.test', roles: ['ROLE_USER'] },
          { id: 5, login: 'lecteur', email: 'lecteur@dramatoons.test', roles: ['ROLE_USER'] },
        ],
        totalItems: 2,
      },
    })
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const vue = mount(UserListView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()
    await vue.findAll('tbody tr')[1]!.get('button.action-btn').trigger('click')
    expect(api.post).not.toHaveBeenCalled()
    await vue.get('.modal-actions .btn-primary').trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/forgot-password', {
      email: 'lecteur@dramatoons.test',
    })
    expect(vue.find('.modal-overlay').exists()).toBe(false)
    return alerte
  }

  it('part pour l’adresse du compte, et le message nomme ce compte', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} })

    expect(await envoyer()).toHaveBeenCalledExactlyOnceWith(
      'Un email de réinitialisation de mot de passe a été envoyé à lecteur.',
    )
  })

  it('annonce un échec, sans dire que l’email est parti', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(api.post).mockRejectedValue(new Error('panne'))

    expect(await envoyer()).toHaveBeenCalledExactlyOnceWith(
      'Une erreur est survenue lors du traitement.',
    )
  })
})

describe('UserListView (recherche et tri)', () => {
  async function afficher() {
    vi.mocked(api.get).mockResolvedValue({ data: { member: [], totalItems: 0 } })
    const vue = mount(UserListView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()
    return vue
  }
  const criteres = () =>
    [...derniersParametres()].filter(([cle]) => ['id', 'login', 'email', 'roles'].includes(cle))
  const tri = () => [...derniersParametres()].filter(([cle]) => cle.startsWith('order['))

  it.each([
    ['identifiant', 'input[placeholder="ID..."]', '12', ['id', '12']],
    ['email', 'input[placeholder="Email..."]', 'lecteur@', ['email', 'lecteur@']],
    ['rôle utilisateur', 'select', 'user', ['roles', 'ROLE_USER']],
    ['rôle modérateur', 'select', 'modo', ['roles', 'ROLE_MODO']],
    ['rôle administrateur', 'select', 'admin', ['roles', 'ROLE_ADMIN']],
  ])('cherche par %s', async (_cas, champ, saisie, critere) => {
    const vue = await afficher()
    expect(criteres()).toEqual([])

    await vue.get(champ).setValue(saisie)
    await vue.get('form').trigger('submit')

    expect(criteres()).toEqual([critere])
  })

  it.each([
    ['Login', 'login'],
    ['Email', 'email'],
    ['Rôle', 'roles'],
    ['Dernière connexion', 'lastLogin'],
  ])('un clic sur « %s » trie par %s, un second clic inverse l’ordre', async (libelle, colonne) => {
    const vue = await afficher()

    await cliquerColonne(vue, libelle)
    expect(tri()).toEqual([[`order[${colonne}]`, 'asc']])

    await cliquerColonne(vue, libelle)
    expect(tri()).toEqual([[`order[${colonne}]`, 'desc']])
  })

  it('un clic sur « ID », déjà trié par ordre croissant, inverse l’ordre', async () => {
    const vue = await afficher()
    expect(tri()).toEqual([['order[id]', 'asc']])

    await cliquerColonne(vue, 'ID')
    expect(tri()).toEqual([['order[id]', 'desc']])
  })
})

describe('UserListView (activation et désactivation d’un compte)', () => {
  const TEXTE_DESACTIVATION =
    "Voulez-vous vraiment désactiver ce compte ? Il sera déconnecté du site et de l'extension sur tous ses appareils, et ne pourra plus se connecter tant qu'il ne sera pas réactivé."
  const TEXTE_ACTIVATION =
    'Voulez-vous vraiment activer ce compte ? Il pourra de nouveau se connecter.'

  async function ouvrirListe(publish: boolean) {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        member: [
          {
            id: 5,
            login: 'lecteur',
            email: 'lecteur@dramatoons.test',
            roles: ['ROLE_USER'],
            publish,
          },
        ],
        totalItems: 1,
      },
    })
    const vue = mount(UserListView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()
    return vue
  }
  const etat = (vue: ReturnType<typeof mount>) => [
    vue.get('.toggle-btn').text(),
    vue.get('.toggle-btn .status-dot').attributes('title'),
  ]
  const boutons = (vue: ReturnType<typeof mount>) =>
    vue.findAll('.modal-actions button').map((bouton) => bouton.text())
  const question = (vue: ReturnType<typeof mount>) =>
    vue.get('.modal-content > p').text().replace(/\s+/g, ' ')

  it.each([
    {
      cas: 'désactive un compte actif',
      publish: true,
      avant: ['Désactiver', 'Actif'],
      apres: ['Activer', 'Désactivé'],
      texte: TEXTE_DESACTIVATION,
      bouton: 'Désactiver le compte',
    },
    {
      cas: 'active un compte désactivé',
      publish: false,
      avant: ['Activer', 'Désactivé'],
      apres: ['Désactiver', 'Actif'],
      texte: TEXTE_ACTIVATION,
      bouton: 'Activer le compte',
    },
  ])('$cas après confirmation', async ({ publish, avant, apres, texte, bouton }) => {
    vi.mocked(api.patch).mockResolvedValue({ data: {} })
    const vue = await ouvrirListe(publish)
    expect(etat(vue)).toEqual(avant)

    await vue.get('.toggle-btn').trigger('click')
    expect(question(vue)).toBe(texte)
    expect(boutons(vue)).toEqual(['Annuler', bouton])

    await vue.get('.modal-actions .btn-primary').trigger('click')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/5', { publish: !publish })
    expect(etat(vue)).toEqual(apres)
    expect(vue.find('.modal-overlay').exists()).toBe(false)
  })

  it.each([
    ['« Annuler »', '.modal-actions .btn-secondary'],
    ['un clic à côté de la fenêtre', '.modal-overlay'],
  ])('%s ferme la confirmation sans rien changer', async (_, cible) => {
    const vue = await ouvrirListe(true)
    await vue.get('.toggle-btn').trigger('click')

    await vue.get(cible).trigger('click')

    expect(vue.find('.modal-overlay').exists()).toBe(false)
    expect(api.patch).not.toHaveBeenCalled()
    expect(etat(vue)).toEqual(['Désactiver', 'Actif'])
  })

  it('un clic à côté de la fenêtre ne la ferme pas pendant l’action', async () => {
    let repondre!: (reponse: unknown) => void
    vi.mocked(api.patch).mockReturnValue(new Promise((resolve) => (repondre = resolve)))
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const vue = await ouvrirListe(true)
    await vue.get('.toggle-btn').trigger('click')
    await vue.get('.modal-actions .btn-primary').trigger('click')

    await vue.get('.modal-overlay').trigger('click')
    expect(vue.find('.modal-overlay').exists()).toBe(true)
    expect(boutons(vue)).toEqual(['Annuler', 'Patientez...'])

    repondre({ data: {} })
    await flushPromises()
    expect(vue.find('.modal-overlay').exists()).toBe(false)
    expect(etat(vue)).toEqual(['Activer', 'Désactivé'])
    expect(alerte).not.toHaveBeenCalled()
  })

  it('un échec est annoncé, ferme la confirmation et laisse le compte dans son état', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    vi.mocked(api.patch).mockRejectedValue(new Error('panne'))
    const vue = await ouvrirListe(true)
    await vue.get('.toggle-btn').trigger('click')

    await vue.get('.modal-actions .btn-primary').trigger('click')
    await flushPromises()

    expect(alerte).toHaveBeenCalledExactlyOnceWith('Une erreur est survenue lors du traitement.')
    expect(vue.find('.modal-overlay').exists()).toBe(false)
    expect(etat(vue)).toEqual(['Désactiver', 'Actif'])
  })

  it('l’envoi du mot de passe oublié garde sa question, avec des boutons qui nomment l’action', async () => {
    const vue = await ouvrirListe(true)
    await vue.get('button.action-btn').trigger('click')

    expect(question(vue)).toBe(
      'Voulez-vous vraiment envoyer le mail de réinitialisation de mot de passe ?',
    )
    expect(boutons(vue)).toEqual(['Annuler', 'Envoyer le mail'])
  })
})

describe('UserListView (demandes pendant un chargement)', () => {
  const page = (id: number, titre: string, totalItems: number) => ({
    member: [{ id, login: titre, roles: ['ROLE_USER'] }],
    totalItems,
  })
  const boutonsDePage = (vue: ReturnType<typeof mount>) =>
    vue.findAll('.pagination button').map((bouton) => bouton.attributes('disabled') !== undefined)

  async function preparer() {
    const { demandes, get } = demandesEnAttente()
    vi.mocked(api.get).mockImplementation(get)
    const vue = mount(UserListView, { global: { stubs: { RouterLink: true } } })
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
        await vue.get('input[placeholder="Login..."]').setValue('autre')
        await vue.get('form').trigger('submit')
      },
      { login: 'autre', itemsPerPage: '20' },
    ],
    [
      'un autre nombre de lignes par page',
      (vue: ReturnType<typeof mount>) => vue.findAll('select').pop()!.setValue(50),
      { login: 'ancienne', itemsPerPage: '50' },
    ],
    [
      '« Réinitialiser »',
      (vue: ReturnType<typeof mount>) => vue.get('.btn-secondary').trigger('click'),
      { login: null, itemsPerPage: '20' },
    ],
  ])('%s remplace la demande en cours', async (_, changer, attendus) => {
    const { demandes, vue } = await preparer()
    await vue.get('input[placeholder="Login..."]').setValue('ancienne')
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
    const message = "La liste des utilisateurs n'a pas pu être chargée."

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
    })

    it('à l’ouverture, le dit au lieu d’annoncer une liste vide, et « Réessayer » la charge', async () => {
      const { demandes, get } = demandesEnAttente()
      vi.mocked(api.get).mockImplementation(get)
      const vue = mount(UserListView, { global: { stubs: { RouterLink: true } } })
      demandes[0]!.echouer(new Error('panne'))
      await flushPromises()

      expect(vue.get('[role="alert"]').text()).toContain(message)
      expect(vue.text()).not.toContain('Aucun utilisateur')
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

      await vue.get('input[placeholder="Login..."]').setValue('saisi')
      await vue.get('[role="alert"] button').trigger('click')
      expect(demandes[3]!.url).toBe(demandes[2]!.url)
      demandes[3]!.repondre(page(3, 'troisieme', 100))
      await flushPromises()

      expect(vue.get('.pagination').text()).toContain('3 / 5')
      const champ = vue.get('input[placeholder="Login..."]').element as HTMLInputElement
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
