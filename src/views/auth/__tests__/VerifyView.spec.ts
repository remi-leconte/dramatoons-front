import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import VerifyView from '@/views/auth/VerifyView.vue'

type AppelApi = (...args: unknown[]) => Promise<unknown>

const route = { query: {} as Record<string, unknown> }
const router = { push: vi.fn<(destination: unknown) => void>() }

vi.mock('@/services/api', () => ({ default: { get: vi.fn<AppelApi>(), post: vi.fn<AppelApi>() } }))
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }))

const LIEN = { expires: '1796256000', id: '12', signature: 'abc-_123=', token: 'xyz+/=' }

async function ouvrir(query: Record<string, unknown>) {
  route.query = query
  const vue = mount(VerifyView, { global: { stubs: { RouterLink: true } } })
  await flushPromises()
  return vue
}

function refusParLApi(statut: number) {
  return Object.assign(new Error(String(statut)), {
    isAxiosError: true,
    response: { status: statut },
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  setActivePinia(createPinia())
})

describe("VerifyView (lien de vérification de l'email)", () => {
  it("renvoie à l'API tous les paramètres du lien, tels quels, y compris un paramètre signé de plus", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })

    await ouvrir({ ...LIEN, _expiration: '1796259600' })

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/verify', null, {
      params: { ...LIEN, _expiration: '1796259600' },
    })
  })

  it('mène un visiteur à la connexion une fois son email vérifié', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })

    await ouvrir(LIEN)

    expect(router.push).toHaveBeenCalledWith({ path: '/login', query: { status: 'verified' } })
  })

  it('confirme la vérification sur la page à un utilisateur connecté, au lieu de le mener à la connexion', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    useAuthStore().setUser({ id: 1, login: 'lecteur', roles: ['ROLE_USER'], verified: true })

    const vue = await ouvrir(LIEN)

    expect(router.push).not.toHaveBeenCalled()
    expect(vue.text()).toContain('Votre adresse email est vérifiée.')
    expect(vue.html()).toContain('to="/profile"')
  })

  it('relit la session d’un utilisateur connecté, pour que la validation compte sans se reconnecter', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    vi.mocked(api.get).mockResolvedValue({
      data: { id: 1, username: 'lecteur', roles: ['ROLE_USER'], verified: true },
    })
    useAuthStore().setUser({ id: 1, login: 'lecteur', roles: ['ROLE_USER'], verified: false })

    await ouvrir(LIEN)

    expect(api.get).toHaveBeenCalledExactlyOnceWith('/me', expect.anything())
    expect(useAuthStore().emailValide).toBe(true)
  })

  it('confirme quand même la vérification si la session ne peut pas être relue, sans déconnecter', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    vi.mocked(api.get).mockRejectedValue(new Error('Network Error'))
    useAuthStore().setUser({ id: 1, login: 'lecteur', roles: ['ROLE_USER'], verified: false })

    const vue = await ouvrir(LIEN)

    expect(vue.text()).toContain('Votre adresse email est vérifiée.')
    expect(useAuthStore().isAuthenticated).toBe(true)
    expect(useAuthStore().emailValide).toBe(false)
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
    "signale à un utilisateur connecté un lien refusé par l'API (%i) et l'envoie redemander un lien depuis son profil",
    async (statut) => {
      vi.mocked(api.post).mockRejectedValue(refusParLApi(statut))
      useAuthStore().setUser({ id: 1, login: 'lecteur', roles: ['ROLE_USER'], verified: true })

      const vue = await ouvrir(LIEN)

      expect(vue.text()).toContain('Ce lien de vérification a expiré ou n’est plus valable.')
      expect(vue.html()).toContain('to="/profile"')
      expect(router.push).not.toHaveBeenCalled()
    },
  )

  it.each([400, 404])(
    "signale à un visiteur un lien refusé par l'API (%i) et l'invite à se connecter pour en redemander un",
    async (statut) => {
      vi.mocked(api.post).mockRejectedValue(refusParLApi(statut))

      const vue = await ouvrir(LIEN)

      expect(vue.text()).toContain('Ce lien de vérification a expiré ou n’est plus valable.')
      expect(vue.text()).toContain(
        'Connectez-vous, puis redemandez un lien de vérification depuis votre profil.',
      )
      expect(vue.html()).toContain('to="/login"')
      expect(vue.html()).not.toContain('to="/profile"')
    },
  )

  it("dit à un utilisateur connecté qu'une adresse en attente est déjà celle d'un autre compte (409), sans l'inviter à redemander un lien", async () => {
    vi.mocked(api.post).mockRejectedValue(refusParLApi(409))
    useAuthStore().setUser({ id: 1, login: 'lecteur', roles: ['ROLE_USER'], verified: true })

    const vue = await ouvrir(LIEN)

    expect(vue.text()).toContain('Cette adresse email est déjà utilisée par un autre compte.')
    expect(vue.text()).not.toContain('redemande')
    expect(vue.html()).toContain('to="/profile"')
    expect(router.push).not.toHaveBeenCalled()
  })

  it("dit à un visiteur qu'une adresse en attente est déjà celle d'un autre compte (409), et l'invite à se connecter pour en choisir une autre", async () => {
    vi.mocked(api.post).mockRejectedValue(refusParLApi(409))

    const vue = await ouvrir(LIEN)

    expect(vue.text()).toContain('Cette adresse email est déjà utilisée par un autre compte.')
    expect(vue.text()).toContain(
      'Connectez-vous pour choisir une autre adresse depuis votre profil.',
    )
    expect(vue.text()).not.toContain('redemande')
    expect(vue.html()).toContain('to="/login"')
    expect(vue.html()).not.toContain('to="/profile"')
  })

  it.each([429, 500, 503])(
    "invite à réessayer, sans déclarer le lien mort, si l'API répond une autre erreur (%i)",
    async (statut) => {
      vi.mocked(api.post).mockRejectedValue(refusParLApi(statut))

      const vue = await ouvrir(LIEN)

      expect(vue.text()).toContain('Une erreur est survenue, réessayez plus tard.')
      expect(vue.text()).not.toContain('Ce lien de vérification a expiré')
    },
  )

  it("distingue une API injoignable d'un lien refusé", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error('Network Error'))

    const vue = await ouvrir(LIEN)

    expect(vue.text()).toContain('Impossible de joindre le serveur.')
    expect(vue.text()).not.toContain('Ce lien de vérification a expiré')
  })
})
