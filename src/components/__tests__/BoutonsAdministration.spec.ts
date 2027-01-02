import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import BoutonsAdministration from '@/components/BoutonsAdministration.vue'

vi.mock('@/services/api', () => ({ default: {} }))

const UTILISATEURS = ['/admin/users', 'Utilisateurs']
const WEBTOONS = ['/admin/webtoons', 'Webtoons']

beforeEach(() => {
  setActivePinia(createPinia())
})

function boutons(roles: string[], verified = true) {
  useAuthStore().setUser({ id: 7, login: 'lecteur', roles, verified })
  return mount(BoutonsAdministration, { global: { stubs: { RouterLink: RouterLinkStub } } })
    .findAllComponents(RouterLinkStub)
    .map((lien) => [lien.props('to'), lien.text()])
}

describe('BoutonsAdministration', () => {
  it('mène un administrateur aux utilisateurs et aux webtoons', () => {
    expect(boutons(['ROLE_ADMIN', 'ROLE_USER'])).toEqual([UTILISATEURS, WEBTOONS])
  })

  it('ne propose à un modérateur que les webtoons', () => {
    expect(boutons(['ROLE_MODO', 'ROLE_USER'])).toEqual([WEBTOONS])
  })

  it('reste proposé sans email validé', () => {
    expect(boutons(['ROLE_ADMIN', 'ROLE_USER'], false)).toEqual([UTILISATEURS, WEBTOONS])
    expect(boutons(['ROLE_MODO', 'ROLE_USER'], false)).toEqual([WEBTOONS])
  })

  it('ne propose rien à un lecteur', () => {
    expect(boutons(['ROLE_USER'])).toEqual([])
  })
})
