import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, type AxiosResponse } from 'axios'
import api from '@/services/api'
import { confirmer } from '@/services/confirmation'
import UserDetailView from '@/views/admin/UserDetailView.vue'
import { useAuthStore } from '@/stores/auth'
import { REGLE_NOM_UTILISATEUR } from '@/services/nomUtilisateur'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API
vi.mock('@/services/api', () => ({
  default: {
    get: vi.fn<AppelApi>(),
    post: vi.fn<AppelApi>(),
    patch: vi.fn<AppelApi>(),
    delete: vi.fn<AppelApi>(),
  },
}))
vi.mock('@/services/confirmation', async (original) => ({
  ...(await original<typeof import('@/services/confirmation')>()),
  confirmer: vi.fn<typeof confirmer>(),
}))
const naviguer = vi.hoisted(() => vi.fn<(chemin: string) => void>())
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: '4' } }),
  useRouter: () => ({ push: naviguer }),
}))

const alerte = vi.fn<(message: string) => void>()
const echecAffiche = (vue: VueWrapper) => vue.get('form [role="alert"]').text()

async function afficher(
  suivis: unknown[] = [],
  email: string | null = 'ancien@dramatoons.test',
  pendingEmail?: string,
) {
  const compte = { id: 4, login: 'lecteur', email, pendingEmail, roles: ['ROLE_USER'] }
  vi.mocked(api.get).mockImplementation(async (url: unknown) =>
    String(url).startsWith('/users/')
      ? { data: compte }
      : { data: { member: suivis, totalItems: suivis.length } },
  )
  // Comme l'API : le compte enregistré, avec son email et son adresse en attente inchangés
  vi.mocked(api.patch).mockResolvedValue({ data: compte })
  const vue = mount(UserDetailView, { global: { stubs: { RouterLink: true } } })
  await flushPromises()
  return vue
}

beforeEach(() => {
  vi.resetAllMocks()
  setActivePinia(createPinia())
  vi.stubGlobal('alert', alerte)
})

describe("UserDetailView (fiche d'un utilisateur dans l'administration)", () => {
  it('retire l’email d’un compte : champ non obligatoire, envoyé null, et annonce que le compte n’a plus d’adresse', async () => {
    const vue = await afficher()

    expect(vue.get('input[type="email"]').attributes('required')).toBeUndefined()
    await vue.get('input[type="email"]').setValue('')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledWith('/users/4', expect.objectContaining({ email: null }))
    expect(api.post).not.toHaveBeenCalled()
    expect(alerte).toHaveBeenCalledExactlyOnceWith(
      "Modifications enregistrées. Le compte n'a plus d'adresse e-mail.",
    )
  })

  it('un retrait de son propre email, refusé par l’API faute de mot de passe actuel, renvoie vers le profil', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const vue = await afficher()
    vi.mocked(api.patch).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 422,
        data: {
          violations: [
            { propertyPath: 'currentPassword', message: 'Le mot de passe actuel est incorrect.' },
          ],
        },
      } as AxiosResponse),
    )

    await vue.get('input[type="email"]').setValue('')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(echecAffiche(vue)).toBe(
      'Pour changer votre propre login ou email, passez par votre profil.',
    )
    expect(alerte).not.toHaveBeenCalled()
  })

  it('un compte sans email se modifie : champ non obligatoire, email envoyé null, aucun email de vérification annoncé', async () => {
    const vue = await afficher([], null)

    expect(vue.get('input[type="email"]').attributes('required')).toBeUndefined()
    await vue.get('#login').setValue('autre-login')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledWith(
      '/users/4',
      expect.objectContaining({ login: 'autre-login', email: null }),
    )
    expect(alerte).toHaveBeenCalledWith('Modifications enregistrées.')
  })

  it("un changement d'email n'envoie que la modification : l'API envoie elle-même le seul lien de vérification, et la nouvelle adresse s'affiche en attente", async () => {
    const vue = await afficher()
    vi.mocked(api.patch).mockResolvedValue({
      data: {
        id: 4,
        login: 'lecteur',
        email: 'ancien@dramatoons.test',
        pendingEmail: 'nouveau@dramatoons.test',
      },
    })

    await vue.get('input[type="email"]').setValue('nouveau@dramatoons.test')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledWith(
      '/users/4',
      expect.objectContaining({ email: 'nouveau@dramatoons.test' }),
    )
    expect(api.post).not.toHaveBeenCalled()
    expect(alerte).toHaveBeenCalledWith(
      'Modifications enregistrées. Un e-mail de vérification a été envoyé à la nouvelle adresse, qui attend sa validation.',
    )
    expect((vue.get('input[type="email"]').element as HTMLInputElement).value).toBe(
      'ancien@dramatoons.test',
    )
    expect(vue.get('.adresse-en-attente').text()).toBe(
      'En attente de validation nouveau@dramatoons.test',
    )
  })

  it('affiche la règle sous le login, reliée au champ, qui s’arrête à 30 caractères', async () => {
    const vue = await afficher()

    expect(vue.get('#login-aide').text()).toBe(REGLE_NOM_UTILISATEUR)
    expect(vue.get('#login').attributes('aria-describedby')).toBe('login-aide')
    expect(vue.get('#login').attributes('maxlength')).toBe('30')
  })

  it('un login hors règle est refusé avec le message de l’API', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const vue = await afficher()
    vi.mocked(api.patch).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 422,
        data: {
          violations: [
            {
              propertyPath: 'login',
              message:
                "Le nom d'utilisateur doit faire de 4 à 30 caractères : lettres sans accent, chiffres, tiret (-) et tiret bas (_).",
            },
          ],
        },
      } as AxiosResponse),
    )

    await vue.get('#login').setValue('abc')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(echecAffiche(vue)).toBe(
      "Le nom d'utilisateur doit faire de 4 à 30 caractères : lettres sans accent, chiffres, tiret (-) et tiret bas (_).",
    )
    expect(alerte).not.toHaveBeenCalled()
  })

  it('affiche l’adresse en attente du compte avec sa mention, à part de son email', async () => {
    const vue = await afficher([], 'ancien@dramatoons.test', 'attente@dramatoons.test')

    expect((vue.get('input[type="email"]').element as HTMLInputElement).value).toBe(
      'ancien@dramatoons.test',
    )
    expect(vue.get('.adresse-en-attente').text()).toBe(
      'En attente de validation attente@dramatoons.test',
    )
  })

  it('n’affiche rien de plus sans adresse en attente', async () => {
    const vue = await afficher()

    expect(vue.find('.adresse-en-attente').exists()).toBe(false)
  })

  it("sans changement d'email, aucun email de vérification n'est annoncé, et l'email et l'adresse en attente restent affichés", async () => {
    const vue = await afficher([], 'ancien@dramatoons.test', 'attente@dramatoons.test')

    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).not.toHaveBeenCalled()
    expect(alerte).toHaveBeenCalledWith('Modifications enregistrées.')
    expect((vue.get('input[type="email"]').element as HTMLInputElement).value).toBe(
      'ancien@dramatoons.test',
    )
    expect(vue.get('.adresse-en-attente').text()).toContain('attente@dramatoons.test')
  })

  it("une adresse retapée avec d'autres majuscules, enregistrée telle quelle par l'API sans adresse en attente, n'annonce aucun email de vérification", async () => {
    const vue = await afficher()
    vi.mocked(api.patch).mockResolvedValue({
      data: { id: 4, login: 'lecteur', email: 'Ancien@dramatoons.test', roles: ['ROLE_USER'] },
    })

    await vue.get('input[type="email"]').setValue('Ancien@dramatoons.test')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(alerte).toHaveBeenCalledExactlyOnceWith('Modifications enregistrées.')
    expect((vue.get('input[type="email"]').element as HTMLInputElement).value).toBe(
      'Ancien@dramatoons.test',
    )
  })

  it("un enregistrement refusé par l'API n'annonce aucun email de vérification", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const vue = await afficher()
    vi.mocked(api.patch).mockRejectedValue(new Error('500'))

    await vue.get('input[type="email"]').setValue('nouveau@dramatoons.test')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(echecAffiche(vue)).toBe('Une erreur est survenue lors de la mise à jour.')
    expect(alerte).not.toHaveBeenCalled()
    expect((vue.get('input[type="email"]').element as HTMLInputElement).value).toBe(
      'nouveau@dramatoons.test',
    )
    expect(api.post).not.toHaveBeenCalled()
  })

  it("un second enregistrement sans nouveau changement n'annonce pas de nouvel email", async () => {
    const vue = await afficher()
    await vue.get('input[type="email"]').setValue('nouveau@dramatoons.test')
    await vue.get('form').trigger('submit')
    await flushPromises()

    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(alerte).toHaveBeenLastCalledWith('Modifications enregistrées.')
    expect(api.post).not.toHaveBeenCalled()
  })

  it.each([
    ['login', '#login', 'nouveau-login'],
    ['email', 'input[type="email"]', 'nouveau@dramatoons.test'],
  ])(
    'renvoie vers le profil quand l’API demande le mot de passe actuel pour son propre %s',
    async (_champ, selecteur, valeur) => {
      const vue = await afficher()
      vi.mocked(api.patch).mockRejectedValue(
        new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
          status: 422,
          data: {
            violations: [
              { propertyPath: 'currentPassword', message: 'Le mot de passe actuel est incorrect.' },
            ],
          },
        } as AxiosResponse),
      )

      await vue.get(selecteur).setValue(valeur)
      await vue.get('form').trigger('submit')
      await flushPromises()

      expect(echecAffiche(vue)).toBe(
        'Pour changer votre propre login ou email, passez par votre profil.',
      )
      expect(alerte).not.toHaveBeenCalled()
    },
  )

  it('revient à la liste après une suppression réussie', async () => {
    vi.mocked(confirmer).mockResolvedValue(true)
    const vue = await afficher()

    await vue.get('button.danger').trigger('click')
    await flushPromises()

    expect(api.delete).toHaveBeenCalledExactlyOnceWith('/users/4')
    expect(naviguer).toHaveBeenCalledExactlyOnceWith('/admin/users')
    expect(vue.find('[role="alert"]').exists()).toBe(false)
  })

  it('dit ce que la suppression efface, et ne fait rien si on y renonce', async () => {
    vi.mocked(confirmer).mockResolvedValue(false)
    const vue = await afficher()

    await vue.get('button.danger').trigger('click')
    await flushPromises()

    expect(confirmer).toHaveBeenCalledExactlyOnceWith({
      question:
        "Voulez-vous vraiment supprimer ce compte ? Ses suivis seront effacés définitivement, ainsi que les webtoons non publiés qu'il a créés et que personne d'autre ne suit.",
      bouton: 'Supprimer le compte',
    })
    expect(api.delete).not.toHaveBeenCalled()
    expect(naviguer).not.toHaveBeenCalled()
  })

  it('affiche le message de l’API quand elle refuse la suppression', async () => {
    vi.mocked(confirmer).mockResolvedValue(true)
    const message = 'Pour supprimer votre propre compte, passez par votre profil.'
    vi.mocked(api.delete).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 403,
        data: { detail: message },
      } as AxiosResponse),
    )
    const vue = await afficher()

    await vue.get('button.danger').trigger('click')
    await flushPromises()

    expect(echecAffiche(vue)).toBe(message)
    expect(alerte).not.toHaveBeenCalled()
  })

  it('garde le message du site pour une autre erreur de suppression que le refus', async () => {
    vi.mocked(confirmer).mockResolvedValue(true)
    vi.mocked(api.delete).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 404,
        data: { detail: 'Not Found' },
      } as AxiosResponse),
    )
    const vue = await afficher()

    await vue.get('button.danger').trigger('click')
    await flushPromises()

    expect(echecAffiche(vue)).toBe('Une erreur est survenue lors de la suppression.')
    expect(alerte).not.toHaveBeenCalled()
  })

  it.each([['/users/'], ['/webtoon_users']])(
    'dit que la fiche ne se charge pas, sans formulaire vide (échec de %s)',
    async (adresse) => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(api.get).mockImplementation(async (url: unknown) => {
        if (String(url).startsWith(adresse)) throw new Error('réseau coupé')
        return { data: { id: 4, login: 'lecteur', roles: ['ROLE_USER'] } }
      })
      const vue = mount(UserDetailView, { global: { stubs: { RouterLink: true } } })
      await flushPromises()

      expect(vue.get('[role="alert"]').text()).toBe('Impossible de charger cet utilisateur.')
      expect(vue.find('form').exists()).toBe(false)
      expect(vue.find('table').exists()).toBe(false)
    },
  )

  it.each([
    ['un enregistrement', 'patch' as const, 'form', 'submit'],
    ['une suppression', 'delete' as const, 'button.danger', 'click'],
  ])(
    'grise « Enregistrer » et « Supprimer » pendant %s, efface l’ancien message, et les rend après l’échec',
    async (_, methode, selecteur, evenement) => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(confirmer).mockResolvedValue(true)
      const vue = await afficher()
      const grises = () =>
        vue.findAll('.form-actions button').map((b) => b.attributes('disabled') !== undefined)
      vi.mocked(api[methode]).mockRejectedValueOnce(new Error('réseau coupé'))
      await vue.get(selecteur).trigger(evenement)
      await flushPromises()
      expect(echecAffiche(vue)).not.toBe('')

      let echouer: (raison: Error) => void = () => {}
      vi.mocked(api[methode]).mockReturnValue(new Promise((_, reject) => (echouer = reject)))
      await vue.get(selecteur).trigger(evenement)
      await flushPromises()
      expect(grises()).toEqual([true, true])
      expect(vue.find('[role="alert"]').exists()).toBe(false)

      echouer(new Error('réseau coupé'))
      await flushPromises()
      expect(grises()).toEqual([false, false])
      expect(echecAffiche(vue)).not.toBe('')
    },
  )

  it('grise le rôle sur sa propre fiche, avec un message, et ne l’envoie pas', async () => {
    useAuthStore().setUser({ id: 4, login: 'lecteur', roles: ['ROLE_ADMIN'], verified: true })
    const vue = await afficher()

    expect(vue.get('select').attributes('disabled')).toBeDefined()
    expect(vue.get('select').attributes('aria-describedby')).toBe('role-aide')
    expect(vue.get('#role-aide').text()).toBe('Vous ne pouvez pas changer votre propre rôle.')

    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/4', {
      login: 'lecteur',
      email: 'ancien@dramatoons.test',
    })
  })

  it('laisse changer le rôle du compte d’un autre', async () => {
    useAuthStore().setUser({ id: 9, login: 'admin', roles: ['ROLE_ADMIN'], verified: true })
    const vue = await afficher()

    expect(vue.get('select').attributes('disabled')).toBeUndefined()
    expect(vue.get('select').attributes('aria-describedby')).toBeUndefined()
    expect(vue.find('#role-aide').exists()).toBe(false)

    await vue.get('select').setValue('ROLE_MODO')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith(
      '/users/4',
      expect.objectContaining({ roles: ['ROLE_MODO'] }),
    )
  })

  it('affiche les suivis du lecteur, avec leur état en français et un tiret sans état', async () => {
    const vue = await afficher([
      {
        id: 30,
        state: 'reading',
        rate: 4,
        bookmark: 12,
        webtoon: { id: 1, title: { title: 'Solo' } },
      },
      { id: 31, state: 'pause' },
      { id: 32, state: 'break' },
      { id: 33, state: 'completed' },
      { id: 34, state: null, bookmark: 3 },
    ])

    expect(vue.text()).toContain('Progression des Webtoons (5)')
    expect(vue.findAll('tbody tr').map((ligne) => ligne.findAll('td')[1]!.text())).toEqual([
      'En cours',
      'En pause',
      'Pas intéressé',
      'Terminé',
      '-',
    ])
  })

  it.each([
    ['la date et l’heure', '2026-11-22T10:05:09', '22/11/2026 10:05:09'],
    ['un tiret sans date', undefined, '-'],
  ])('affiche %s de la dernière connexion', async (_cas, lastLogin, attendu) => {
    vi.mocked(api.get).mockImplementation(async (url: unknown) =>
      String(url).startsWith('/users/')
        ? { data: { id: 4, login: 'lecteur', roles: ['ROLE_USER'], lastLogin } }
        : { data: { member: [], totalItems: 0 } },
    )

    const vue = mount(UserDetailView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()

    const champ = vue.findAll('.field').find((f) => f.text().startsWith('Dernière connexion'))!
    expect(champ.get('input').element.value).toBe(attendu)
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
    })

    async function ouvrirPagine() {
      const compte = { id: 4, login: 'lecteur', email: null, roles: ['ROLE_USER'] }
      vi.mocked(api.get).mockImplementation(async (url: unknown) => {
        if (String(url).startsWith('/users/')) return { data: compte }
        if (String(url).endsWith('&page=3')) return repondrePage3()
        return String(url).endsWith('&page=2') ? repondrePage2() : { data: page1 }
      })
      const vue = mount(UserDetailView, { global: { stubs: { RouterLink: true } } })
      await flushPromises()
      return vue
    }

    it('donne le nombre total, et la page suivante sans perdre la saisie en cours', async () => {
      const vue = await ouvrirPagine()
      expect(vue.text()).toContain('Progression des Webtoons (201)')
      expect(vue.text()).toContain('Page 1')
      expect(grises(vue)).toEqual([true, false])

      await vue.get('#login').setValue('login-saisi')
      await bouton(vue, 'Suivant').trigger('click')
      await flushPromises()

      expect(api.get).toHaveBeenLastCalledWith('/webtoon_users?reader=/users/4&page=2')
      expect(vue.get('tbody').text()).toContain('202')
      expect(vue.text()).toContain('Progression des Webtoons (201)')
      expect(vue.text()).toContain('Page 2')
      expect(grises(vue)).toEqual([false, false])
      expect((vue.get('#login').element as HTMLInputElement).value).toBe('login-saisi')

      await bouton(vue, 'Suivant').trigger('click')
      await flushPromises()
      expect(vue.get('tbody').text()).toContain('303')
      expect(vue.text()).toContain('Page 3')
      expect(grises(vue)).toEqual([false, true])

      await bouton(vue, 'Précédent').trigger('click')
      await flushPromises()
      expect(api.get).toHaveBeenLastCalledWith('/webtoon_users?reader=/users/4&page=2')
      await bouton(vue, 'Précédent').trigger('click')
      await flushPromises()
      expect(api.get).toHaveBeenLastCalledWith('/webtoon_users?reader=/users/4&page=1')
      expect(vue.text()).toContain('Page 1')
    })

    it('grise les boutons pendant une suppression, et les rend après son échec', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(confirmer).mockResolvedValue(true)
      let echouer: (raison: Error) => void = () => {}
      vi.mocked(api.delete).mockReturnValue(new Promise((_, reject) => (echouer = reject)))
      const vue = await ouvrirPagine()
      await bouton(vue, 'Suivant').trigger('click')
      await flushPromises()

      await vue.get('button.danger').trigger('click')
      await flushPromises()
      expect(grises(vue)).toEqual([true, true])

      echouer(new Error('réseau coupé'))
      await flushPromises()
      expect(grises(vue)).toEqual([false, false])
    })

    it('n’affiche aucun bouton de page quand tout tient sur une page', async () => {
      const vue = await afficher([suivi(1)])

      expect(vue.find('.pagination').exists()).toBe(false)
    })

    it('grise les boutons pendant le chargement, et garde la page affichée après un échec, avec un message', async () => {
      const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
      let echouer: (raison: Error) => void = () => {}
      repondrePage3 = () => new Promise((_, reject) => (echouer = reject))
      const vue = await ouvrirPagine()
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
      const vue = await ouvrirPagine()
      await bouton(vue, 'Suivant').trigger('click')
      await flushPromises()

      await vue.get('form').trigger('submit')
      await flushPromises()
      expect(grises(vue)).toEqual([false, false])
      expect(vue.text()).toContain('Page 2')
      expect(vue.get('tbody').text()).toContain('202')
      erreur.mockRestore()
    })

    it('grise les boutons pendant un enregistrement, puis reste sur la page affichée', async () => {
      let finir: (valeur: unknown) => void = () => {}
      vi.mocked(api.patch).mockReturnValue(new Promise((resolve) => (finir = resolve)))
      const vue = await ouvrirPagine()
      await bouton(vue, 'Suivant').trigger('click')
      await flushPromises()

      await vue.get('form').trigger('submit')
      expect(grises(vue)).toEqual([true, true])

      finir({ data: { id: 4, login: 'lecteur' } })
      await flushPromises()
      expect(vue.text()).toContain('Page 2')
      expect(vue.get('tbody').text()).toContain('202')
      expect(grises(vue)).toEqual([false, false])
    })
  })
})
