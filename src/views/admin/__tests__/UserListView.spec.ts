import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import api from '@/services/api'
import UserListView from '@/views/admin/UserListView.vue'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API
vi.mock('@/services/api', () => ({ default: { get: vi.fn<AppelApi>() } }))

beforeEach(() => {
  vi.resetAllMocks()
})

describe('UserListView (administration des utilisateurs)', () => {
  it('affiche les utilisateurs reçus et calcule le nombre de pages depuis le total', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        member: [
          { id: 4, login: 'lecteur', email: 'lecteur@dramatoons.test', roles: ['ROLE_USER'] },
        ],
        totalItems: 41,
      },
    })

    const vue = mount(UserListView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()

    expect(vue.text()).toContain('lecteur@dramatoons.test')
    expect(vue.get('.pagination').text()).toContain('1 / 3')
  })
})
