import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios'

vi.hoisted(() => {
  window.APP_CONFIG = { apiUrl: 'https://api.test', stagingAuth: '' } as typeof window.APP_CONFIG
})

const authStore = vi.hoisted(() => ({ clear: vi.fn<() => void>() }))

vi.mock('@/stores/auth', () => ({ useAuthStore: () => authStore }))

const { default: api } = await import('@/services/api')

function refus(statut: number): AxiosAdapter {
  return async (config) => {
    const response = {
      data: {},
      status: statut,
      statusText: '',
      headers: {},
      config,
    } as AxiosResponse
    throw new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, config, null, response)
  }
}

beforeEach(() => {
  authStore.clear.mockReset()
})

describe('api (session finie côté API : expirée, déconnectée dans un autre onglet, coupée après un nouveau mot de passe)', () => {
  it("oublie le compte connecté quand l'API refuse la session (401)", async () => {
    await expect(api.get('/me', { adapter: refus(401) })).rejects.toThrow('Refus')

    expect(authStore.clear).toHaveBeenCalledOnce()
  })

  it("garde le compte connecté sur une autre erreur de l'API ou une panne du réseau", async () => {
    await expect(api.get('/me', { adapter: refus(403) })).rejects.toThrow('Refus')
    await expect(api.get('/me', { adapter: refus(500) })).rejects.toThrow('Refus')
    await expect(
      api.get('/me', {
        adapter: async (config) => {
          throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config)
        },
      }),
    ).rejects.toThrow('Network Error')

    expect(authStore.clear).not.toHaveBeenCalled()
  })
})
