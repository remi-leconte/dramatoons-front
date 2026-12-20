import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, type AxiosResponse } from 'axios'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'

type AppelApi = (...args: unknown[]) => Promise<unknown>

vi.mock('@/services/api', () => ({
  default: { get: vi.fn<AppelApi>(), post: vi.fn<AppelApi>() },
}))

const ME = {
  id: 7,
  username: 'lecteur',
  email: 'lecteur@dramatoons.test',
  total: 3,
  roles: ['ROLE_MODO', 'ROLE_USER'],
  verified: false,
}

const refus = () =>
  new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
    status: 401,
  } as AxiosResponse)
const panne = () => new AxiosError('Network Error', AxiosError.ERR_NETWORK)

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('auth (session du site, gardée par le navigateur dans un cookie)', () => {
  it("demande une seule fois à l'API qui est connecté, même appelée par plusieurs navigations", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: ME })
    const auth = useAuthStore()

    await Promise.all([auth.loadSession(), auth.loadSession()])
    await auth.loadSession()

    expect(api.get).toHaveBeenCalledExactlyOnceWith('/me', expect.anything())
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.userId).toBe(7)
    expect(auth.login).toBe('lecteur')
    expect(auth.isModo).toBe(true)
    expect(auth.isAdmin).toBe(false)
  })

  it("retient si l'email est validé, et le relit à l'API sur demande, après une validation", async () => {
    vi.mocked(api.get)
      .mockResolvedValueOnce({ data: ME })
      .mockResolvedValueOnce({ data: { ...ME, verified: true } })
    const auth = useAuthStore()

    await auth.loadSession()
    expect(auth.emailValide).toBe(false)

    await auth.reloadSession()

    expect(api.get).toHaveBeenCalledTimes(2)
    expect(auth.emailValide).toBe(true)
    expect(auth.isModo).toBe(true)
  })

  it("n'est pas connecté quand l'API refuse la session", async () => {
    vi.mocked(api.get).mockRejectedValue(refus())
    const auth = useAuthStore()

    await auth.loadSession()

    expect(auth.isAuthenticated).toBe(false)
    expect(auth.roles).toEqual([])
  })

  it("ne se dit pas déconnecté sur une panne, et redemande à l'API à l'appel suivant", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(panne()).mockResolvedValueOnce({ data: ME })
    const auth = useAuthStore()

    await expect(auth.loadSession()).rejects.toThrow('Network Error')
    await auth.loadSession()

    expect(api.get).toHaveBeenCalledTimes(2)
    expect(auth.isAuthenticated).toBe(true)
  })

  it("efface les jetons de l'ancienne session restés dans le navigateur", async () => {
    vi.mocked(api.get).mockRejectedValue(refus())
    for (const cle of ['token', 'refreshToken', 'userId', 'login', 'roles'])
      localStorage.setItem(cle, 'ancien')
    localStorage.setItem('dramatoons_search_prefs', '{}')

    await useAuthStore().loadSession()

    expect(Object.keys(localStorage)).toEqual(['dramatoons_search_prefs'])
  })

  it("déconnecte par l'API, qui seule peut effacer le cookie de session", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    const auth = useAuthStore()
    auth.setUser({ id: 7, login: 'lecteur', roles: ['ROLE_USER'], verified: true })

    await auth.logout()

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/session/logout')
    expect(auth.isAuthenticated).toBe(false)
  })

  it("reste connecté si l'API ne répond pas à la déconnexion, puisque le cookie n'est pas effacé", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error('Network Error'))
    const auth = useAuthStore()
    auth.setUser({ id: 7, login: 'lecteur', roles: ['ROLE_USER'], verified: true })

    await expect(auth.logout()).rejects.toThrow('Network Error')

    expect(auth.isAuthenticated).toBe(true)
  })
})
