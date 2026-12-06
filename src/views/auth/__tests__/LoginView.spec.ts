import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import LoginView from '@/views/auth/LoginView.vue'

const route = { query: {} as Record<string, unknown> }

vi.mock('@/services/api', () => ({
  default: { post: vi.fn<(...args: unknown[]) => Promise<unknown>>() },
}))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push: vi.fn<(destination: unknown) => void>() }),
}))

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('LoginView (messages à l’arrivée sur la page)', () => {
  it('demande de se reconnecter après un changement de mot de passe', () => {
    route.query = { status: 'modifiedPassword' }

    const vue = mount(LoginView, { global: { stubs: { RouterLink: true } } })

    expect(vue.get('.alert-success').text()).toBe(
      'Votre mot de passe a changé. Veuillez vous reconnecter.',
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
