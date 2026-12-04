import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import api from '@/services/api'
import RegisterView from '@/views/auth/RegisterView.vue'

type AppelApi = (...args: unknown[]) => Promise<unknown>

const router = { push: vi.fn<(destination: unknown) => void>() }

vi.mock('@/services/api', () => ({ default: { post: vi.fn<AppelApi>() } }))
vi.mock('vue-router', () => ({ useRouter: () => router }))

beforeEach(() => {
  vi.resetAllMocks()
})

describe('RegisterView (inscription)', () => {
  it('envoie le mot de passe dans plainPassword, jamais dans password', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} })
    const vue = mount(RegisterView, { global: { stubs: { RouterLink: true } } })

    await vue.get('#username').setValue('nouveau')
    await vue.get('#email').setValue('nouveau@dramatoons.test')
    await vue.get('#password').setValue('secret')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users', {
      login: 'nouveau',
      email: 'nouveau@dramatoons.test',
      plainPassword: 'secret',
    })
  })
})
