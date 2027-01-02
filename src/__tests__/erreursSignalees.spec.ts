import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, type AxiosResponse } from 'axios'
import api from '@/services/api'
import { confirmer } from '@/services/confirmation'
import { signalerErreur } from '@/services/suiviErreurs'
import WebtoonModal from '@/components/dashboard/WebtoonModal.vue'
import router from '@/router'
import DashboardView from '@/views/DashboardView.vue'
import UserDetailView from '@/views/admin/UserDetailView.vue'
import UserListView from '@/views/admin/UserListView.vue'
import WebtoonDetailView from '@/views/admin/WebtoonDetailView.vue'
import WebtoonListView from '@/views/admin/WebtoonListView.vue'
import ProfileView from '@/views/auth/ProfileView.vue'
import VerifyView from '@/views/auth/VerifyView.vue'
import ResetPasswordView from '@/views/auth/ResetPasswordView.vue'
import { useAuthStore } from '@/stores/auth'

type AppelApi = (...args: unknown[]) => Promise<unknown>

vi.mock('@/services/suiviErreurs', () => ({
  signalerErreur: vi.fn<(erreur: unknown, codes?: number[]) => void>(),
}))
vi.mock('@/services/api', () => ({
  default: {
    get: vi.fn<AppelApi>(),
    post: vi.fn<AppelApi>(),
    patch: vi.fn<AppelApi>(),
    delete: vi.fn<AppelApi>(),
  },
  COVER_BASE_URL: '',
}))
vi.mock('@/services/confirmation', async (original) => ({
  ...(await original<typeof import('@/services/confirmation')>()),
  confirmer: vi.fn<typeof confirmer>(),
}))

const PANNE = new TypeError('erreur du code de la page')
const global = {
  plugins: [router],
  stubs: { RouterLink: true, DashboardHeader: true, DashboardFilterBar: true },
}

beforeEach(async () => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  vi.stubGlobal('alert', vi.fn<() => void>())
  vi.stubGlobal('scrollTo', vi.fn<() => void>())
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.mocked(confirmer).mockResolvedValue(true)
  setActivePinia(createPinia())
  vi.mocked(api.get).mockResolvedValue({ data: { member: [], totalItems: 0 } })
  useAuthStore().setUser({ id: 7, login: 'chef', roles: ['ROLE_ADMIN'], verified: true })
})

describe('erreurs attrapées par les pages', () => {
  it.each([
    ['accueil', DashboardView],
    ['fiche d’un lecteur', UserDetailView],
    ['liste des lecteurs', UserListView],
    ['fiche d’un webtoon', WebtoonDetailView],
    ['liste des webtoons', WebtoonListView],
    ['profil', ProfileView],
  ])('%s : signale une erreur du code pendant le chargement', async (_, page) => {
    vi.mocked(api.get).mockRejectedValue(PANNE)

    mount(page as typeof ProfileView, { global })
    await flushPromises()

    expect(vi.mocked(signalerErreur).mock.calls[0]?.[0]).toBe(PANNE)
  })

  it('fenêtre d’un webtoon : signale une erreur du code pour laquelle elle n’affiche rien', async () => {
    vi.mocked(api.delete).mockRejectedValue(PANNE)
    const vue = mount(WebtoonModal, {
      props: {
        webtoon: {
          id: 1,
          title: { title: 'Solo' },
          status: 'ongoing',
          publish: true,
          canEdit: true,
        },
      },
      global,
    })

    await (vue.vm as unknown as { deleteWebtoon: () => Promise<void> }).deleteWebtoon()

    expect(signalerErreur).toHaveBeenCalledExactlyOnceWith(PANNE)
  })

  it('changement de page : signale une erreur du routeur', async () => {
    const retirer = router.beforeResolve(() => {
      throw PANNE
    })

    await expect(router.push('/privacy')).rejects.toBe(PANNE)
    retirer()

    expect(signalerErreur).toHaveBeenCalledExactlyOnceWith(PANNE)
  })

  it('validation de l’email : signale l’échec de la relecture du compte, sans changer le message de réussite', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    await router.push('/verify?expires=1&id=2&signature=a&token=b')
    vi.mocked(api.get).mockRejectedValue(PANNE)

    const vue = mount(VerifyView, { global })
    await flushPromises()

    expect(signalerErreur).toHaveBeenCalledExactlyOnceWith(PANNE)
    expect(vue.text()).toContain('Votre adresse email est vérifiée.')
  })

  it('session illisible au premier affichage : signale l’erreur', async () => {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockRejectedValue(PANNE)

    await router.push('/mentions-legales')

    expect(signalerErreur).toHaveBeenCalledExactlyOnceWith(PANNE)
  })
})

describe('lien expiré', () => {
  const refus = new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
    status: 400,
  } as AxiosResponse)

  it('validation de l’email : le 400 est annoncé comme attendu', async () => {
    vi.mocked(api.post).mockRejectedValue(refus)
    await router.push('/verify?expires=1&id=2&signature=a&token=b')

    mount(VerifyView, { global })
    await flushPromises()

    expect(signalerErreur).toHaveBeenCalledExactlyOnceWith(refus, [400])
  })

  async function ouvrirNouveauMotDePasse() {
    setActivePinia(createPinia())
    vi.mocked(api.get).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 401,
      } as AxiosResponse),
    )
    await router.push('/reset-password?token=jeton')
    const vue = mount(ResetPasswordView, {
      global: {
        stubs: { RouterLink: true },
        plugins: [router],
      },
    })
    await flushPromises()
    return vue
  }

  it('nouveau mot de passe : le 400 est annoncé comme attendu à l’ouverture du lien', async () => {
    vi.mocked(api.post).mockRejectedValue(refus)

    await ouvrirNouveauMotDePasse()

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/reset-password/verification', {
      token: 'jeton',
    })
    expect(signalerErreur).toHaveBeenCalledExactlyOnceWith(refus, [400])
  })

  it('nouveau mot de passe : le 400 est annoncé comme attendu à l’envoi', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: null }).mockRejectedValueOnce(refus)
    const vue = await ouvrirNouveauMotDePasse()
    await vue.get('#password').setValue('nouveau mot de passe')
    await vue.get('#confirmPassword').setValue('nouveau mot de passe')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(signalerErreur).toHaveBeenCalledExactlyOnceWith(refus, [400])
  })
})
