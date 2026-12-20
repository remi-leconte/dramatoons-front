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

  it('un compte sans email affiche un tiret, et son bouton d’envoi du mot de passe oublié est grisé', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        member: [
          { id: 4, login: 'avec-adresse', email: 'lecteur@dramatoons.test', roles: ['ROLE_USER'] },
          { id: 5, login: 'sans-adresse', roles: ['ROLE_USER'] },
        ],
        totalItems: 2,
      },
    })

    const vue = mount(UserListView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()

    const [avec, sans] = vue.findAll('tbody tr')
    expect(sans!.get('.email-cell').text()).toBe('—')
    expect(sans!.find('.email-cell .status-dot').exists()).toBe(false)
    expect(avec!.find('.email-cell .status-dot').exists()).toBe(true)
    expect(sans!.get('button.action-btn').attributes('disabled')).toBeDefined()
    expect(sans!.get('button.action-btn').attributes('title')).toBe(
      'Ce compte n’a pas d’adresse email.',
    )
    expect(avec!.get('button.action-btn').attributes('disabled')).toBeUndefined()
    expect(avec!.get('button.action-btn').attributes('title')).toBeUndefined()

    await sans!.get('button.toggle-btn').trigger('click')
    expect(vue.get('.user-info').text()).toContain('Email : —')
  })
})
