import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import LoginView from '@/views/auth/LoginView.vue'

const route = { query: {} as Record<string, unknown> }
const router = vi.hoisted(() => ({ push: vi.fn<(destination: unknown) => void>() }))

vi.mock('@/services/api', () => ({
  default: { post: vi.fn<(...args: unknown[]) => Promise<unknown>>() },
}))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => router,
}))

beforeEach(() => {
  vi.resetAllMocks()
  route.query = {}
  setActivePinia(createPinia())
})

async function seConnecter() {
  const vue = mount(LoginView, { global: { stubs: { RouterLink: true } } })
  await vue.get('#identifier').setValue('lecteur')
  await vue.get('#password').setValue('secret')
  await vue.get('form').trigger('submit')
  await flushPromises()
  return vue
}

describe('LoginView (connexion)', () => {
  it("se connecte par la session du site, retient le compte renvoyé par l'API, sans jeton, et mène à l'accueil", async () => {
    const user = { id: 7, login: 'lecteur', roles: ['ROLE_USER'], verified: true }
    vi.mocked(api.post).mockResolvedValue({ data: { user } })

    await seConnecter()

    expect(api.post).toHaveBeenCalledExactlyOnceWith(
      '/session/login',
      { login: 'lecteur', password: 'secret' },
      { headers: { 'Content-Type': 'application/json' } },
    )
    expect(useAuthStore().user).toEqual(user)
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/')
  })

  it('mène à la page demandée avant la connexion', async () => {
    route.query = { redirect: '/admin/webtoons?page=2' }
    vi.mocked(api.post).mockResolvedValue({
      data: { user: { id: 7, login: 'lecteur', roles: [] } },
    })

    await seConnecter()

    expect(router.push).toHaveBeenCalledExactlyOnceWith('/admin/webtoons?page=2')
  })

  it.each([
    'https://exemple.com/profile',
    '//exemple.com/profile',
    '/\\exemple.com/profile',
    'profile',
  ])(
    'mène à l’accueil, jamais vers un autre site, quand la page demandée est %s',
    async (redirect) => {
      route.query = { redirect }
      vi.mocked(api.post).mockResolvedValue({
        data: { user: { id: 7, login: 'lecteur', roles: [] } },
      })

      await seConnecter()

      expect(router.push).toHaveBeenCalledExactlyOnceWith('/')
    },
  )

  it('indique au navigateur le login et le mot de passe enregistré', () => {
    const vue = mount(LoginView, { global: { stubs: { RouterLink: true } } })

    expect(vue.get('#identifier').attributes('autocomplete')).toBe('username')
    expect(vue.get('#password').attributes('autocomplete')).toBe('current-password')
  })

  it('signale des identifiants refusés, sans se connecter', async () => {
    const reponse = {
      status: 401,
      data: { code: 401, message: 'Invalid credentials.' },
    } as AxiosResponse
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, reponse),
    )

    const vue = await seConnecter()

    expect(vue.get('.error-alert').text()).toBe('Identifiants incorrects. Veuillez réessayer.')
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('affiche le message de l’API pour un compte désactivé, sans se connecter', async () => {
    const reponse = {
      status: 401,
      data: { type: 'compte-desactive', code: 401, message: 'Votre compte a été désactivé.' },
    } as AxiosResponse
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, reponse),
    )

    const vue = await seConnecter()

    expect(vue.get('.error-alert').text()).toBe('Votre compte a été désactivé.')
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('garde le message habituel pour un autre refus 401, quel que soit le message de l’API', async () => {
    const reponse = {
      status: 401,
      data: { code: 401, message: 'Votre compte a été désactivé.' },
    } as AxiosResponse
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, reponse),
    )

    const vue = await seConnecter()

    expect(vue.get('.error-alert').text()).toBe('Identifiants incorrects. Veuillez réessayer.')
  })

  it('signale trop de tentatives de connexion, en gardant les identifiants saisis', async () => {
    const reponse = {
      status: 429,
      data: { code: 429, message: 'Too many failed login attempts, please try again in 1 minute.' },
      headers: new AxiosHeaders({ 'retry-after': '60' }),
    } as AxiosResponse
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, reponse),
    )

    const vue = await seConnecter()

    expect(vue.get('.error-alert').text()).toBe(
      'Trop de tentatives de connexion. Réessayez dans une minute.',
    )
    expect((vue.get('#identifier').element as HTMLInputElement).value).toBe('lecteur')
    expect((vue.get('#password').element as HTMLInputElement).value).toBe('secret')
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('donne l’attente annoncée par l’API quand le blocage dure plusieurs minutes', async () => {
    const reponse = {
      status: 429,
      data: {
        code: 429,
        message: 'Too many failed login attempts, please try again in 62 minutes.',
      },
      headers: new AxiosHeaders({ 'retry-after': '3720' }),
    } as AxiosResponse
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, reponse),
    )

    const vue = await seConnecter()

    expect(vue.get('.error-alert').text()).toBe(
      'Trop de tentatives de connexion. Réessayez dans 62 minutes.',
    )
  })

  it('dit « Réessayez plus tard » quand l’API ne donne pas l’attente', async () => {
    const reponse = {
      status: 429,
      data: { code: 429 },
      headers: new AxiosHeaders(),
    } as AxiosResponse
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, reponse),
    )

    const vue = await seConnecter()

    expect(vue.get('.error-alert').text()).toBe(
      'Trop de tentatives de connexion. Réessayez plus tard.',
    )
  })
})

function refus(status: number, data: unknown, headers = new AxiosHeaders()) {
  return new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
    status,
    data,
    headers,
  } as AxiosResponse)
}

async function arriverSurLeChangement() {
  vi.mocked(api.post).mockRejectedValueOnce(
    refus(403, {
      code: 403,
      message: 'Votre mot de passe figure dans une fuite de données connue.',
      type: 'mot-de-passe-fuite',
    }),
  )
  return seConnecter()
}

async function choisir(
  vue: Awaited<ReturnType<typeof seConnecter>>,
  nouveau: string,
  confirmation = nouveau,
) {
  await vue.get('#nouveauMotDePasse').setValue(nouveau)
  await vue.get('#confirmation').setValue(confirmation)
  await vue.get('form').trigger('submit')
  await flushPromises()
}

const NOUVEAU = 'un nouveau mot de passe'

describe('LoginView (mot de passe fuité)', () => {
  it('demande un nouveau mot de passe quand le mot de passe a fuité, sans se connecter', async () => {
    const vue = await arriverSurLeChangement()

    expect(vue.get('.alert-fuite').text()).toBe(
      'Votre mot de passe figure dans une fuite de données connue. Choisissez-en un nouveau pour protéger votre compte.',
    )
    expect(vue.get('label[for="nouveauMotDePasse"]').text()).toBe('Nouveau mot de passe')
    expect(vue.get('label[for="confirmation"]').text()).toBe('Confirmez le mot de passe')
    expect(vue.get('#nouveauMotDePasse').attributes('autocomplete')).toBe('new-password')
    expect(vue.get('#confirmation').attributes('autocomplete')).toBe('new-password')
    expect(vue.get('button[type="submit"]').text()).toBe('Changer le mot de passe')
    expect(vue.find('#password').exists()).toBe(false)
    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('traite un autre refus 403 de la connexion comme une erreur, sans écran de changement', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(
      refus(403, { title: 'An error occurred', detail: 'Origine non autorisée.' }),
    )

    const vue = await seConnecter()

    expect(vue.get('.error-alert').text()).toBe('Une erreur est survenue.')
    expect(vue.find('#nouveauMotDePasse').exists()).toBe(false)
    expect(useAuthStore().isAuthenticated).toBe(false)
  })

  it('change le mot de passe puis se connecte avec le nouveau et mène à l’accueil', async () => {
    const user = { id: 7, login: 'lecteur', roles: ['ROLE_USER'], verified: true }
    const vue = await arriverSurLeChangement()
    vi.mocked(api.post)
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: { user } })

    await choisir(vue, NOUVEAU)

    expect(api.post).toHaveBeenNthCalledWith(2, '/users/mot-de-passe-fuite', {
      login: 'lecteur',
      currentPassword: 'secret',
      password: NOUVEAU,
    })
    expect(api.post).toHaveBeenNthCalledWith(
      3,
      '/session/login',
      { login: 'lecteur', password: NOUVEAU },
      { headers: { 'Content-Type': 'application/json' } },
    )
    expect(useAuthStore().user).toEqual(user)
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/')
  })

  it('mène à la page demandée avant la connexion, une fois le mot de passe changé', async () => {
    route.query = { redirect: '/profile' }
    const vue = await arriverSurLeChangement()
    vi.mocked(api.post)
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: { user: { id: 7, login: 'lecteur', roles: [] } } })

    await choisir(vue, NOUVEAU)

    expect(router.push).toHaveBeenCalledExactlyOnceWith('/profile')
  })

  it('refuse deux champs différents, sans appel à l’API', async () => {
    const vue = await arriverSurLeChangement()

    await choisir(vue, NOUVEAU, 'un autre mot de passe')

    expect(vue.get('.error-alert').text()).toBe('Les mots de passe ne correspondent pas.')
    expect(api.post).toHaveBeenCalledTimes(1)
  })

  it('refuse un mot de passe trop court sous le champ, sans appel à l’API', async () => {
    const vue = await arriverSurLeChangement()

    await choisir(vue, 'court')

    expect(vue.get('#nouveauMotDePasse-erreur').text()).toBe(
      'Le mot de passe doit contenir au moins 15 caractères.',
    )
    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(api.post).toHaveBeenCalledTimes(1)
  })

  it('affiche sous le champ le refus de l’API (mot de passe fuité ou identique à l’ancien) et reste sur l’écran', async () => {
    const vue = await arriverSurLeChangement()
    vi.mocked(api.post).mockRejectedValueOnce(
      refus(422, {
        violations: [
          {
            propertyPath: 'password',
            message: "Choisissez un mot de passe différent de l'actuel.",
          },
        ],
      }),
    )

    await choisir(vue, NOUVEAU)

    expect(vue.get('#nouveauMotDePasse-erreur').text()).toBe(
      "Choisissez un mot de passe différent de l'actuel.",
    )
    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(vue.find('#nouveauMotDePasse').exists()).toBe(true)
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('signale trop de tentatives et reste sur l’écran', async () => {
    const vue = await arriverSurLeChangement()
    vi.mocked(api.post).mockRejectedValueOnce(
      refus(429, { title: 'Too Many Requests' }, new AxiosHeaders({ 'retry-after': '60' })),
    )

    await choisir(vue, NOUVEAU)

    expect(vue.get('.error-alert').text()).toBe(
      'Trop de tentatives de connexion. Réessayez dans une minute.',
    )
    expect(vue.find('#nouveauMotDePasse').exists()).toBe(true)
  })

  it('signale trop de changements du compte (429 « trop-de-modifications ») et reste sur l’écran', async () => {
    const vue = await arriverSurLeChangement()
    vi.mocked(api.post).mockRejectedValueOnce(
      refus(429, { type: 'trop-de-modifications' }, new AxiosHeaders({ 'retry-after': '1800' })),
    )

    await choisir(vue, NOUVEAU)

    expect(vue.get('.error-alert').text()).toBe(
      'Trop de modifications de votre compte. Réessayez dans 30 minutes.',
    )
    expect(vue.find('#nouveauMotDePasse').exists()).toBe(true)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('revient au formulaire de connexion si les identifiants sont refusés', async () => {
    const vue = await arriverSurLeChangement()
    vi.mocked(api.post).mockRejectedValueOnce(refus(401, { detail: 'Identifiants incorrects.' }))

    await choisir(vue, NOUVEAU)

    expect(vue.get('.error-alert').text()).toBe('Identifiants incorrects. Veuillez réessayer.')
    expect(vue.find('#nouveauMotDePasse').exists()).toBe(false)
    expect((vue.get('#identifier').element as HTMLInputElement).value).toBe('lecteur')
    expect((vue.get('#password').element as HTMLInputElement).value).toBe('')
  })

  it('revient au formulaire de connexion avec le message habituel si le compte a été désactivé entre-temps', async () => {
    const vue = await arriverSurLeChangement()
    vi.mocked(api.post).mockRejectedValueOnce(
      refus(401, { detail: 'Votre compte a été désactivé.' }),
    )

    await choisir(vue, NOUVEAU)

    expect(vue.get('.error-alert').text()).toBe('Identifiants incorrects. Veuillez réessayer.')
    expect(vue.find('#nouveauMotDePasse').exists()).toBe(false)
    expect(useAuthStore().isAuthenticated).toBe(false)
  })

  it('signale une erreur du serveur pendant le changement et reste sur l’écran', async () => {
    const vue = await arriverSurLeChangement()
    vi.mocked(api.post).mockRejectedValueOnce(refus(500, {}))

    await choisir(vue, NOUVEAU)

    expect(vue.get('.error-alert').text()).toBe('Une erreur est survenue.')
    expect(vue.find('#nouveauMotDePasse').exists()).toBe(true)
    expect(useAuthStore().isAuthenticated).toBe(false)
  })

  it('signale un serveur injoignable pendant le changement et reste sur l’écran', async () => {
    const vue = await arriverSurLeChangement()
    vi.mocked(api.post).mockRejectedValueOnce(new AxiosError('Réseau', AxiosError.ERR_NETWORK))

    await choisir(vue, NOUVEAU)

    expect(vue.get('.error-alert').text()).toBe('Impossible de joindre le serveur.')
    expect(vue.find('#nouveauMotDePasse').exists()).toBe(true)
  })

  it('retire le message d’arrivée sur la page quand le mot de passe a fuité', async () => {
    route.query = { status: 'modifiedPassword' }

    const vue = await arriverSurLeChangement()

    expect(vue.find('.alert-success').exists()).toBe(false)
    expect(vue.find('#nouveauMotDePasse').exists()).toBe(true)
  })

  it('invite à se connecter avec le nouveau mot de passe si la connexion qui suit le changement échoue', async () => {
    const vue = await arriverSurLeChangement()
    vi.mocked(api.post)
      .mockResolvedValueOnce({ data: null })
      .mockRejectedValueOnce(new AxiosError('Réseau', AxiosError.ERR_NETWORK))

    await choisir(vue, NOUVEAU)

    expect(vue.get('.alert-success').text()).toBe('Votre mot de passe a été modifié avec succès.')
    expect(vue.find('#password').exists()).toBe(true)
    expect(useAuthStore().isAuthenticated).toBe(false)
  })
})

describe('LoginView (messages à l’arrivée sur la page)', () => {
  it('demande de se reconnecter après un changement de mot de passe', () => {
    route.query = { status: 'modifiedPassword' }

    const vue = mount(LoginView, { global: { stubs: { RouterLink: true } } })

    expect(vue.get('.alert-success').text()).toBe(
      'Votre mot de passe a changé. Veuillez vous reconnecter.',
    )
  })

  it('annonce l’email de vérification après une inscription avec une adresse', () => {
    route.query = { status: 'registered' }

    const vue = mount(LoginView, { global: { stubs: { RouterLink: true } } })

    expect(vue.get('.alert-success').text()).toBe(
      'Votre compte a bien été créé ! Un e-mail de vérification vous a été envoyé. Vous pouvez vous connecter.',
    )
  })

  it('n’annonce aucun email de vérification après une inscription sans adresse', () => {
    route.query = { status: 'registeredWithoutEmail' }

    const vue = mount(LoginView, { global: { stubs: { RouterLink: true } } })

    expect(vue.get('.alert-success').text()).toBe(
      'Votre compte a bien été créé ! Vous pouvez vous connecter.',
    )
  })

  it('garde le message du changement de login', () => {
    route.query = { status: 'modifiedLogin' }

    const vue = mount(LoginView, { global: { stubs: { RouterLink: true } } })

    expect(vue.get('.alert-success').text()).toBe(
      "Votre nom d'utilisateur a changé. Veuillez vous reconnecter.",
    )
  })
})
