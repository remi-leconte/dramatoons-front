import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import api from '@/services/api'
import VerifyView from '@/views/auth/VerifyView.vue'

type AppelApi = (...args: unknown[]) => Promise<unknown>

const route = { query: {} as Record<string, unknown> }
const router = { push: vi.fn<(destination: unknown) => void>() }

vi.mock('@/services/api', () => ({ default: { post: vi.fn<AppelApi>() } }))
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }))

const LIEN = { expires: '1796256000', id: '12', signature: 'abc-_123=', token: 'xyz+/=' }

async function ouvrir(query: Record<string, unknown>) {
  route.query = query
  const vue = mount(VerifyView, { global: { stubs: { RouterLink: true } } })
  await flushPromises()
  return vue
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe("VerifyView (lien de vérification de l'email)", () => {
  it("renvoie à l'API tous les paramètres signés du lien, tels quels, puis mène à la connexion", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} })

    await ouvrir({ ...LIEN, autre: 'ignoré' })

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/verify', null, { params: LIEN })
    expect(router.push).toHaveBeenCalledWith({ path: '/login', query: { status: 'verified' } })
  })

  it.each(Object.keys(LIEN))(
    "n'appelle pas l'API s'il manque le paramètre %s du lien, et le signale",
    async (manquant) => {
      const query: Record<string, unknown> = { ...LIEN }
      delete query[manquant]

      const vue = await ouvrir(query)

      expect(vue.text()).toContain('Le lien de vérification est incomplet.')
      expect(api.post).not.toHaveBeenCalled()
    },
  )

  it.each([400, 404])(
    "signale un lien refusé par l'API (%i) et propose d'en redemander un depuis le profil",
    async (statut) => {
      vi.mocked(api.post).mockRejectedValue(
        Object.assign(new Error(String(statut)), {
          isAxiosError: true,
          response: { status: statut },
        }),
      )

      const vue = await ouvrir(LIEN)

      expect(vue.text()).toContain('Ce lien de vérification a expiré ou n’est plus valable.')
      expect(vue.html()).toContain('to="/profile"')
      expect(router.push).not.toHaveBeenCalled()
    },
  )

  it("distingue une API injoignable d'un lien refusé", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error('Network Error'))

    const vue = await ouvrir(LIEN)

    expect(vue.text()).toContain('Impossible de joindre le serveur.')
    expect(vue.text()).not.toContain('Ce lien de vérification a expiré')
  })
})
