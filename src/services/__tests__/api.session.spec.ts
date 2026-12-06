import { beforeEach, describe, expect, it, vi } from 'vitest'
import axios, { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios'

vi.hoisted(() => {
  window.APP_CONFIG = { apiUrl: 'https://api.test', stagingAuth: '' } as typeof window.APP_CONFIG
})

const authStore = vi.hoisted(() => ({
  token: 'ancien-jwt',
  refreshToken: 'ancien-refresh',
  logout: vi.fn<() => void>(),
  updateToken: vi.fn<(token: string, refreshToken: string) => void>(),
}))
const router = vi.hoisted(() => ({ push: vi.fn<(destination: unknown) => void>() }))

vi.mock('@/stores/auth', () => ({ useAuthStore: () => authStore }))
vi.mock('@/router', () => ({ default: router }))

const { default: api } = await import('@/services/api')

function refus(message: string): AxiosAdapter {
  return async (config) => {
    const response = {
      data: { code: 401, message },
      status: 401,
      statusText: 'Unauthorized',
      headers: {},
      config,
    } as AxiosResponse
    throw new AxiosError(message, AxiosError.ERR_BAD_REQUEST, config, null, response)
  }
}

beforeEach(() => {
  vi.restoreAllMocks()
  authStore.logout.mockReset()
  authStore.updateToken.mockReset()
  router.push.mockReset()
})

describe("api (session coupée par l'API, par exemple après un changement de mot de passe sur un autre appareil)", () => {
  it('déconnecte sans tenter de renouvellement quand le jeton est refusé comme invalide', async () => {
    const renouvellement = vi.spyOn(axios, 'post')

    await expect(api.get('/me', { adapter: refus('Invalid JWT Token') })).rejects.toThrow(
      'Invalid JWT Token',
    )

    expect(renouvellement).not.toHaveBeenCalled()
    expect(authStore.logout).toHaveBeenCalledOnce()
  })

  it("déconnecte et renvoie à l'accueil quand le renouvellement d'un jeton expiré est refusé", async () => {
    const renouvellement = vi.spyOn(axios, 'post').mockRejectedValue(
      new AxiosError('Unauthorized', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 401,
      } as AxiosResponse),
    )

    await expect(api.get('/me', { adapter: refus('Expired JWT Token') })).rejects.toThrow(
      'Unauthorized',
    )

    expect(renouvellement).toHaveBeenCalledExactlyOnceWith(
      'https://api.test/token/refresh',
      { refresh_token: 'ancien-refresh' },
      expect.anything(),
    )
    expect(authStore.updateToken).not.toHaveBeenCalled()
    expect(authStore.logout).toHaveBeenCalledOnce()
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/')
  })
})
