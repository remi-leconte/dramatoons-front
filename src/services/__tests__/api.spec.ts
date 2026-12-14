import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'

vi.hoisted(() => {
  // Ancienne configuration gardée exprès : sans elle, le test de l'en-tête de la recette passerait aussi avec l'ancien code
  window.APP_CONFIG = {
    apiUrl: 'https://api.test',
    stagingAuth: 'login:mdp',
  } as typeof window.APP_CONFIG
})
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ clear: vi.fn<() => void>() }) }))

const { default: api } = await import('@/services/api')

let envoyee: InternalAxiosRequestConfig | undefined
const adapter: AxiosAdapter = async (config) => {
  envoyee = config
  return { data: {}, status: 200, statusText: 'OK', headers: {}, config }
}

const contentType = () => envoyee?.headers.getContentType()

describe("api (en-têtes posés sur chaque appel à l'API)", () => {
  beforeEach(() => {
    envoyee = undefined
  })

  it("envoie un PATCH en merge-patch, seul format de mise à jour partielle qu'accepte l'API", async () => {
    await api.patch('/webtoons/1', { publish: true }, { adapter })

    expect(contentType()).toBe('application/merge-patch+json')
  })

  it('envoie un POST et un PUT en JSON-LD', async () => {
    await api.post('/webtoons', { status: 'ongoing' }, { adapter })
    expect(contentType()).toBe('application/ld+json')

    await api.put('/webtoons/1', { status: 'ongoing' }, { adapter })
    expect(contentType()).toBe('application/ld+json')
  })

  it("garde le Content-Type précisé par l'appel, comme l'envoi d'une couverture", async () => {
    await api.post('/webtoons/1/cover', new FormData(), {
      adapter,
      headers: { 'Content-Type': 'multipart/form-data' },
    })

    expect(contentType()).toBe('multipart/form-data')
  })

  it("envoie le cookie de session à l'API, et aucun jeton lisible par la page", async () => {
    await api.get('/me', { adapter })

    expect(envoyee?.withCredentials).toBe(true)
    expect(envoyee?.headers.get('Authorization')).toBeUndefined()
  })

  it('demande du JSON-LD sans poser de Content-Type sur un GET', async () => {
    await api.get('/webtoons', { adapter })

    expect(envoyee?.headers.get('Accept')).toBe('application/ld+json')
    expect(contentType()).toBeUndefined()
  })

  it("n'envoie plus le mot de passe de la recette, même si la configuration le fournit encore", async () => {
    await api.get('/webtoons', { adapter })
    expect(envoyee?.headers.get('X-Staging-Auth')).toBeUndefined()

    await api.post('/webtoons', { status: 'ongoing' }, { adapter })
    expect(envoyee?.headers.get('X-Staging-Auth')).toBeUndefined()
  })
})
