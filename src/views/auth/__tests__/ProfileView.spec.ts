import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import ProfileView from '@/views/auth/ProfileView.vue'

type AppelApi = (...args: unknown[]) => Promise<unknown>

const router = { push: vi.fn<(destination: unknown) => void>() }

vi.mock('@/services/api', () => ({
  default: { get: vi.fn<AppelApi>(), patch: vi.fn<AppelApi>() },
}))
vi.mock('vue-router', () => ({ useRouter: () => router }))

const PROFIL = { id: 12, login: 'lecteur', email: 'lecteur@dramatoons.test', verified: true }

async function ouvrir() {
  vi.mocked(api.get).mockResolvedValue({ data: PROFIL })
  vi.mocked(api.patch).mockResolvedValue({ data: PROFIL })
  const auth = useAuthStore()
  auth.userId = PROFIL.id
  auth.login = PROFIL.login
  const vue = mount(ProfileView, { global: { stubs: { RouterLink: true } } })
  await flushPromises()
  return vue
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('ProfileView (modification du profil)', () => {
  it('envoie le nouveau mot de passe dans plainPassword, jamais dans password', async () => {
    const vue = await ouvrir()

    await vue.get('#newPassword').setValue('nouveau')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith(
      '/users/12',
      { login: 'lecteur', email: 'lecteur@dramatoons.test', plainPassword: 'nouveau' },
      { headers: { 'Content-Type': 'application/merge-patch+json' } },
    )
  })

  it("n'envoie aucun mot de passe quand le champ reste vide", async () => {
    const vue = await ouvrir()

    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith(
      '/users/12',
      { login: 'lecteur', email: 'lecteur@dramatoons.test' },
      { headers: { 'Content-Type': 'application/merge-patch+json' } },
    )
  })
})
