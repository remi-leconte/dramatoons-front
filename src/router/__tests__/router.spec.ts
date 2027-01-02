import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, type AxiosResponse } from 'axios'
import type { RouteLocationNormalized } from 'vue-router'
import api from '@/services/api'
import router from '@/router'
import BoutonsAdministration from '@/components/BoutonsAdministration.vue'
import { useAuthStore } from '@/stores/auth'

vi.mock('@/services/api', () => ({
  default: { get: vi.fn<(...args: unknown[]) => Promise<unknown>>() },
  COVER_BASE_URL: '',
}))

describe("router (accès selon la session, demandée à l'API au premier affichage)", () => {
  beforeEach(async () => {
    vi.resetAllMocks()
    vi.unstubAllGlobals()
    setActivePinia(createPinia())
  })

  const connecte = (roles: string[], verified = true) =>
    vi.mocked(api.get).mockResolvedValue({ data: { id: 7, username: 'lecteur', roles, verified } })

  it("renvoie à la connexion une page réservée quand l'API ne reconnaît pas de session, en gardant la page demandée", async () => {
    vi.mocked(api.get).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 401,
      } as AxiosResponse),
    )

    await router.push('/profile?raison=email-a-valider')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/profile?raison=email-a-valider')
  })

  it("sans réponse de l'API, prévient, ouvre une page publique mais pas une page réservée, sans renvoyer à la connexion", async () => {
    vi.mocked(api.get).mockRejectedValue(new AxiosError('Network Error', AxiosError.ERR_NETWORK))
    const alerte = vi.fn<(message?: string) => void>()
    vi.stubGlobal('alert', alerte)

    await router.push('/privacy')
    expect(router.currentRoute.value.name).toBe('privacy-policy')

    await router.push('/profile')
    expect(router.currentRoute.value.name).toBe('privacy-policy')

    expect(alerte).toHaveBeenCalledTimes(2)
    expect(alerte).toHaveBeenLastCalledWith('Impossible de joindre le serveur. Veuillez réessayer.')
  })

  it("ouvre une page réservée à un utilisateur connecté, et renvoie à l'accueil une page d'invité", async () => {
    connecte(['ROLE_USER'])

    await router.push('/profile')
    expect(router.currentRoute.value.name).toBe('profile')

    await router.push('/login')
    expect(router.currentRoute.value.name).toBe('home')
  })

  it("réserve l'administration des utilisateurs à l'administrateur, selon les rôles donnés par l'API", async () => {
    connecte(['ROLE_MODO', 'ROLE_USER'])
    await router.push('/admin/users')
    expect(router.currentRoute.value.name).toBe('home')

    setActivePinia(createPinia())
    connecte(['ROLE_ADMIN', 'ROLE_USER'])
    await router.push('/admin/users')
    expect(router.currentRoute.value.name).toBe('admin-users')
  })

  it.each([
    ['ROLE_MODO', '/admin/users/4'],
    ['ROLE_USER', '/admin'],
    ['ROLE_USER', '/admin/users'],
    ['ROLE_USER', '/admin/users/4'],
    ['ROLE_USER', '/admin/webtoons'],
    ['ROLE_USER', '/admin/webtoons/3'],
  ])("renvoie à l'accueil un rôle insuffisant : %s sur %s", async (role, page) => {
    connecte([role])
    await router.push('/privacy')

    await router.push(page)

    expect(router.currentRoute.value.name).toBe('home')
  })

  it.each([
    ['/admin', '/admin/webtoons'],
    ['/admin/users', '/admin/users'],
    ['/admin/users/4', '/admin/users/4'],
    ['/admin/webtoons', '/admin/webtoons'],
    ['/admin/webtoons/3', '/admin/webtoons/3'],
  ])('renvoie un visiteur à la connexion depuis %s, en gardant %s', async (page, demandee) => {
    vi.mocked(api.get).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 401,
      } as AxiosResponse),
    )

    await router.push('/privacy')
    await router.push(page)

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe(demandee)
  })

  it("affiche les boutons d'administration sur chaque page de l'administration", async () => {
    connecte(['ROLE_ADMIN', 'ROLE_USER'])

    for (const page of ['/admin/users', '/admin/users/4', '/admin/webtoons', '/admin/webtoons/3']) {
      await router.push(page)
      expect(router.currentRoute.value.path).toBe(page)
      const cadre = mount(router.currentRoute.value.matched[0]!.components!.default!, {
        global: { stubs: { RouterLink: true, RouterView: true } },
      })
      expect(cadre.findComponent(BoutonsAdministration).exists()).toBe(true)
      expect(cadre.findComponent({ name: 'RouterView' }).exists()).toBe(true)
    }
  })

  it("mène de l'adresse de l'administration à la liste des webtoons", async () => {
    connecte(['ROLE_MODO', 'ROLE_USER'])

    await router.push('/admin')

    expect(router.currentRoute.value.name).toBe('admin-webtoons')
  })

  it("renvoie vers le profil, avec la raison, un modérateur ou un administrateur dont l'email n'est pas validé", async () => {
    for (const [roles, page] of [
      [['ROLE_MODO', 'ROLE_USER'], '/admin/webtoons'],
      [['ROLE_MODO', 'ROLE_USER'], '/admin/webtoons/3'],
      [['ROLE_ADMIN', 'ROLE_USER'], '/admin/users'],
      [['ROLE_ADMIN', 'ROLE_USER'], '/admin/users/4'],
    ] as const) {
      setActivePinia(createPinia())
      connecte([...roles], false)
      await router.push('/')

      await router.push(page)

      expect(router.currentRoute.value.name).toBe('profile')
      expect(router.currentRoute.value.query).toEqual({ raison: 'email-a-valider' })
    }
  })

  it("garde le rôle exigé : un lecteur sans email validé est renvoyé à l'accueil, pas au profil", async () => {
    connecte(['ROLE_USER'], false)

    await router.push('/admin/webtoons')

    expect(router.currentRoute.value.name).toBe('home')
  })

  it("ouvre l'administration dès que l'email est validé, sans nouvelle connexion", async () => {
    connecte(['ROLE_MODO', 'ROLE_USER'], false)
    await router.push('/admin/webtoons')
    expect(router.currentRoute.value.name).toBe('profile')

    connecte(['ROLE_MODO', 'ROLE_USER'], true)
    await useAuthStore().reloadSession()
    await router.push('/admin/webtoons')

    expect(router.currentRoute.value.name).toBe('admin-webtoons')
  })
})

type Defilement = NonNullable<typeof router.options.scrollBehavior>
const defiler = router.options.scrollBehavior as Defilement

describe('router (pages et défilement)', () => {
  it('ouvre les mentions légales à tous, connectés ou non', () => {
    const route = router.resolve('/mentions-legales')

    expect(route.name).toBe('legal-notice')
    expect(route.meta.requiresAuth).toBeUndefined()
    expect(route.meta.guestOnly).toBeUndefined()
    expect(route.meta.roles).toBeUndefined()
  })

  it('ouvre toute page en haut, même avec Précédent, sauf un lien vers une section', () => {
    const vers = (adresse: string) => router.resolve(adresse) as unknown as RouteLocationNormalized
    const depuis = vers('/')

    expect(defiler(vers('/privacy'), depuis, null)).toEqual({ top: 0 })
    expect(defiler(vers('/'), vers('/privacy'), { left: 0, top: 900 })).toEqual({ top: 0 })
    expect(defiler(vers('/mentions-legales#retrait'), depuis, null)).toEqual({
      el: '#retrait',
      top: 20,
    })
  })

  it.each(['/verify', '/reset-password'])(
    'ouvre %s en haut quand les paramètres du lien reçu par mail suivent un « # »',
    (page) => {
      const lien = router.resolve(`${page}#token=abc`) as unknown as RouteLocationNormalized

      expect(defiler(lien, lien, null)).toEqual({ top: 0 })
    },
  )
})
