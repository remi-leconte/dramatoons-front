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
