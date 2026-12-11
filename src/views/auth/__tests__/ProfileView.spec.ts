import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import ProfileView from '@/views/auth/ProfileView.vue'

type AppelApi = (...args: unknown[]) => Promise<unknown>

const router = { push: vi.fn<(destination: unknown) => void>() }

vi.mock('@/services/api', () => ({
  default: { get: vi.fn<AppelApi>(), patch: vi.fn<AppelApi>(), delete: vi.fn<AppelApi>() },
}))
vi.mock('vue-router', () => ({ useRouter: () => router }))

const PROFIL = { id: 12, login: 'lecteur', email: 'lecteur@dramatoons.test', verified: true }

async function ouvrir() {
  vi.mocked(api.get).mockResolvedValue({ data: PROFIL })
  vi.mocked(api.patch).mockResolvedValue({ data: PROFIL })
  useAuthStore().setUser({ id: PROFIL.id, login: PROFIL.login, roles: ['ROLE_USER'] })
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

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/12', {
      login: 'lecteur',
      email: 'lecteur@dramatoons.test',
      plainPassword: 'nouveau',
    })
  })

  it("n'envoie aucun mot de passe quand le champ reste vide", async () => {
    const vue = await ouvrir()

    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/12', {
      login: 'lecteur',
      email: 'lecteur@dramatoons.test',
    })
  })

  it('déconnecte et renvoie vers la connexion avec le message du mot de passe après un changement de mot de passe', async () => {
    const vue = await ouvrir()

    await vue.get('#newPassword').setValue('nouveau')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(useAuthStore().userId).toBeNull()
    expect(router.push).toHaveBeenCalledExactlyOnceWith({
      path: '/login',
      query: { status: 'modifiedPassword' },
    })
  })

  it('donne le message du mot de passe quand le login et le mot de passe changent ensemble', async () => {
    const vue = await ouvrir()

    await vue.get('#username').setValue('nouveau-login')
    await vue.get('#newPassword').setValue('nouveau')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(useAuthStore().userId).toBeNull()
    expect(router.push).toHaveBeenCalledExactlyOnceWith({
      path: '/login',
      query: { status: 'modifiedPassword' },
    })
  })

  it('garde le message du login quand seul le login change', async () => {
    const vue = await ouvrir()

    await vue.get('#username').setValue('nouveau-login')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(useAuthStore().userId).toBeNull()
    expect(router.push).toHaveBeenCalledExactlyOnceWith({
      path: '/login',
      query: { status: 'modifiedLogin' },
    })
  })

  it("reste connecté quand seul l'email change", async () => {
    const vue = await ouvrir()

    await vue.get('#email').setValue('nouveau@dramatoons.test')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(useAuthStore().userId).toBe(12)
    expect(router.push).not.toHaveBeenCalled()
    expect(vue.text()).toContain('Profil mis à jour avec succès !')
  })

  it("reste connecté et affiche l'erreur quand l'API refuse le changement de mot de passe", async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockRejectedValue(
      Object.assign(new Error('422'), { isAxiosError: true, response: { status: 422 } }),
    )

    await vue.get('#newPassword').setValue('nouveau')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(useAuthStore().userId).toBe(12)
    expect(router.push).not.toHaveBeenCalled()
    expect(vue.text()).toContain('Une erreur est survenue lors de la mise à jour.')
  })

  it("oublie la session et mène à l'accueil après la suppression du compte", async () => {
    vi.mocked(api.delete).mockResolvedValue({ data: null })
    const vue = await ouvrir()

    await vue.get('.btn-danger.full-width').trigger('click')
    await vue.get('.modal-overlay .btn-danger').trigger('click')
    await flushPromises()

    expect(api.delete).toHaveBeenCalledExactlyOnceWith('/users/12')
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/')
  })
})
