import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createWebHistory, RouterView, type Router } from 'vue-router'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import ResetPasswordView from '@/views/auth/ResetPasswordView.vue'
import VerifyView from '@/views/auth/VerifyView.vue'

type AppelApi = (...args: unknown[]) => Promise<unknown>

vi.mock('@/services/api', () => ({ default: { get: vi.fn<AppelApi>(), post: vi.fn<AppelApi>() } }))

const PARAMETRES = {
  _expiration: '1796256000',
  expires: '1796256000',
  id: '12',
  signature: 'abc-_123',
  token: 'x+y/z=',
}
const lien = (parametres: Record<string, string>) => `${new URLSearchParams(parametres)}`
const refus = (statut: number) =>
  Object.assign(new Error(String(statut)), { isAxiosError: true, response: { status: statut } })

let vue: VueWrapper
let router: Router

// Le vrai routeur : c'est lui qui décode le fragment et suit ses changements
async function ouvrir(adresse: string) {
  window.history.replaceState(null, '', adresse)
  router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/verify', component: VerifyView },
      { path: '/reset-password', component: ResetPasswordView },
      { path: '/login', component: { template: '<p>Connexion</p>' } },
      { path: '/profile', component: { template: '<p>Profil</p>' } },
    ],
  })
  vue = mount(RouterView, { global: { plugins: [router] } })
  await router.isReady()
  await flushPromises()
}

/** Comme un lien collé dans la barre d'adresse : le navigateur change le fragment sans recharger la page. */
async function coller(fragment: string) {
  const change = new Promise((resolve) =>
    window.addEventListener('hashchange', resolve, { once: true }),
  )
  window.location.hash = fragment
  await change
  await flushPromises()
}

beforeEach(() => {
  vi.resetAllMocks()
  setActivePinia(createPinia())
})

afterEach(() => {
  vue.unmount()
  router.options.history.destroy()
})

describe('VerifyView, lien dont les paramètres suivent un « # »', () => {
  it("envoie à l'API, dans le corps et sans rien dans l'URL, les paramètres tels qu'ils ont été signés", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })

    await ouvrir(`/verify#${lien(PARAMETRES)}`)

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/verify', PARAMETRES)
    expect(router.currentRoute.value.fullPath).toBe('/login?status=verified')
  })

  it("garde le lien dans la barre d'adresse, pour que la page se recharge", async () => {
    vi.mocked(api.post).mockRejectedValue(refus(500))

    await ouvrir(`/verify#${lien(PARAMETRES)}`)

    expect(window.location.hash).toBe(`#${lien(PARAMETRES)}`)
  })

  it('lit les paramètres après « ? » quand le « # » ne contient pas ceux du lien', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })

    await ouvrir(`/verify?${lien(PARAMETRES)}#ancre`)

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/verify', null, { params: PARAMETRES })
  })

  it("signale un lien incomplet sans appeler l'API", async () => {
    await ouvrir('/verify#id=12&token=abc')

    expect(vue.text()).toContain('Le lien de vérification est incomplet.')
    expect(api.post).not.toHaveBeenCalled()
  })

  it('vérifie le nouveau lien collé sur la page d’un lien expiré', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(refus(400))
    await ouvrir(`/verify#${lien(PARAMETRES)}`)
    expect(vue.text()).toContain('Ce lien de vérification a expiré')
    vi.mocked(api.post).mockResolvedValueOnce({ data: null })

    await coller(lien({ ...PARAMETRES, token: 'nouveau+jeton' }))

    expect(api.post).toHaveBeenCalledTimes(2)
    expect(api.post).toHaveBeenLastCalledWith('/users/verify', {
      ...PARAMETRES,
      token: 'nouveau+jeton',
    })
    expect(vue.text()).toBe('Connexion')
  })

  it('ne tient pas compte de la réponse au premier lien, arrivée après le collage du second', async () => {
    let refuserLePremier = (_erreur: Error) => {}
    vi.mocked(api.post).mockImplementationOnce(
      () => new Promise((_, reject) => (refuserLePremier = reject)),
    )
    await ouvrir(`/verify#${lien(PARAMETRES)}`)
    vi.mocked(api.post).mockRejectedValueOnce(refus(409))
    await coller(lien({ ...PARAMETRES, token: 'nouveau' }))

    refuserLePremier(refus(400))
    await flushPromises()

    expect(vue.text()).toContain('Cette adresse email est déjà utilisée par un autre compte.')
    expect(vue.text()).not.toContain('Ce lien de vérification a expiré')
  })

  it('attend la réponse au second lien quand le premier réussit après son collage', async () => {
    let accepterLePremier = (_reponse: unknown) => {}
    vi.mocked(api.post).mockImplementationOnce(
      () => new Promise((resolve) => (accepterLePremier = resolve)),
    )
    await ouvrir(`/verify#${lien(PARAMETRES)}`)
    vi.mocked(api.post).mockImplementationOnce(() => new Promise(() => {}))
    await coller(lien({ ...PARAMETRES, token: 'nouveau' }))

    accepterLePremier({ data: null })
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/verify')
    expect(vue.text()).toContain('Validation du lien en cours')
  })

  it('annonce la réussite à un visiteur qui a quitté la page avant la réponse', async () => {
    let accepter = (_reponse: unknown) => {}
    vi.mocked(api.post).mockImplementationOnce(() => new Promise((resolve) => (accepter = resolve)))
    await ouvrir(`/verify#${lien(PARAMETRES)}`)
    await router.push('/login')

    accepter({ data: null })
    await flushPromises()

    expect(api.post).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.fullPath).toBe('/login?status=verified')
  })

  it('relit la session quand le premier lien réussit après le collage du second', async () => {
    useAuthStore().setUser({ id: 1, login: 'lecteur', roles: ['ROLE_USER'], verified: false })
    vi.mocked(api.get).mockResolvedValue({
      data: { id: 1, username: 'lecteur', roles: ['ROLE_USER'], verified: true },
    })
    let accepterLePremier = (_reponse: unknown) => {}
    vi.mocked(api.post).mockImplementationOnce(
      () => new Promise((resolve) => (accepterLePremier = resolve)),
    )
    await ouvrir(`/verify#${lien(PARAMETRES)}`)
    vi.mocked(api.post).mockRejectedValueOnce(refus(400))
    await coller(lien({ ...PARAMETRES, token: 'nouveau' }))

    accepterLePremier({ data: null })
    await flushPromises()

    expect(useAuthStore().emailValide).toBe(true)
    expect(vue.text()).toContain('Ce lien de vérification a expiré')
  })

  it('remplace la confirmation du premier lien par le refus du second', async () => {
    useAuthStore().setUser({ id: 1, login: 'lecteur', roles: ['ROLE_USER'], verified: true })
    vi.mocked(api.get).mockRejectedValue(new Error('Network Error'))
    vi.mocked(api.post).mockResolvedValueOnce({ data: null })
    await ouvrir(`/verify#${lien(PARAMETRES)}`)
    expect(vue.text()).toContain('Votre adresse email est vérifiée.')
    vi.mocked(api.post).mockRejectedValueOnce(refus(400))

    await coller(lien({ ...PARAMETRES, token: 'nouveau' }))

    expect(vue.text()).toContain('Ce lien de vérification a expiré')
    expect(vue.text()).not.toContain('Votre adresse email est vérifiée.')
  })

  it("ne garde pas la consigne d'une adresse déjà prise pour le lien suivant", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(refus(409))
    await ouvrir(`/verify#${lien(PARAMETRES)}`)
    expect(vue.text()).toContain('choisir une autre adresse')
    vi.mocked(api.post).mockRejectedValueOnce(refus(400))

    await coller(lien({ ...PARAMETRES, token: 'nouveau' }))

    expect(vue.text()).toContain('redemandez un lien de vérification depuis votre profil')
    expect(vue.text()).not.toContain('choisir une autre adresse')
  })
})

describe('ResetPasswordView, lien dont le jeton suit un « # »', () => {
  const LIEN_REFUSE = "Ce lien a expiré ou n'est plus valable."

  async function choisir(motDePasse: string) {
    await vue.get('#password').setValue(motDePasse)
    await vue.get('#confirmPassword').setValue(motDePasse)
    await vue.get('form').trigger('submit')
    await flushPromises()
  }

  it('envoie le mot de passe avec le jeton du lien', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    await ouvrir(`/reset-password#${lien({ token: 'x+y/z=' })}`)

    await choisir('nouveau mot de passe')

    expect(vi.mocked(api.post).mock.calls).toEqual([
      ['/users/reset-password/verification', { token: 'x+y/z=' }],
      ['/users/reset-password', { token: 'x+y/z=', password: 'nouveau mot de passe' }],
    ])
  })

  it("garde le lien dans la barre d'adresse après un refus, pour que la page se recharge", async () => {
    vi.mocked(api.post).mockRejectedValue(refus(500))
    await ouvrir(`/reset-password#${lien({ token: 'x+y/z=' })}`)

    await choisir('nouveau mot de passe')

    expect(window.location.hash).toBe(`#${lien({ token: 'x+y/z=' })}`)
  })

  it('lit le jeton après « ? » quand le « # » ne le contient pas', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    await ouvrir('/reset-password?token=jeton#ancre')

    await choisir('nouveau mot de passe')

    expect(vi.mocked(api.post).mock.calls).toEqual([
      ['/users/reset-password/verification', { token: 'jeton' }],
      ['/users/reset-password', { token: 'jeton', password: 'nouveau mot de passe' }],
    ])
  })

  it('signale un lien sans jeton', async () => {
    await ouvrir('/reset-password#autre=1')

    expect(vue.text()).toContain(LIEN_REFUSE)
    expect(vue.find('form').exists()).toBe(false)
  })

  it('se sert du nouveau lien collé sur la page d’un lien expiré, sans garder son message', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(refus(400))
    await ouvrir('/reset-password#token=expire')
    expect(vue.text()).toContain(LIEN_REFUSE)
    vi.mocked(api.post).mockResolvedValue({ data: null })

    await coller('token=nouveau')

    expect(vue.text()).not.toContain(LIEN_REFUSE)
    await choisir('nouveau mot de passe')
    expect(api.post).toHaveBeenLastCalledWith('/users/reset-password', {
      token: 'nouveau',
      password: 'nouveau mot de passe',
    })
  })

  it('vérifie aussi le lien collé sur la page d’un lien valable', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: null })
    await ouvrir('/reset-password#token=premier')
    expect(vue.find('form').exists()).toBe(true)
    vi.mocked(api.post).mockRejectedValueOnce(refus(400))

    await coller('token=expire')

    expect(api.post).toHaveBeenLastCalledWith('/users/reset-password/verification', {
      token: 'expire',
    })
    expect(vue.text()).toContain(LIEN_REFUSE)
    expect(vue.find('form').exists()).toBe(false)
  })

  it('ne tient pas compte de la vérification du premier lien, arrivée après le collage du second', async () => {
    let refuserLePremier = (_erreur: Error) => {}
    vi.mocked(api.post).mockImplementationOnce(
      () => new Promise((_, reject) => (refuserLePremier = reject)),
    )
    await ouvrir('/reset-password#token=premier')
    vi.mocked(api.post).mockResolvedValueOnce({ data: null })
    await coller('token=nouveau')

    refuserLePremier(refus(400))
    await flushPromises()

    expect(vue.text()).not.toContain(LIEN_REFUSE)
    expect(vue.find('form').exists()).toBe(true)
  })

  it("efface l'erreur affichée sous le champ quand un nouveau lien est collé", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    await ouvrir('/reset-password#token=premier')
    await choisir('trop court')
    expect(vue.find('#password-erreur').exists()).toBe(true)

    await coller('token=nouveau')

    expect(vue.find('#password-erreur').exists()).toBe(false)
  })

  it('mène à la connexion quand le premier lien a changé le mot de passe après le collage du second', async () => {
    let accepterLePremier = (_reponse: unknown) => {}
    vi.mocked(api.post).mockResolvedValue({ data: null })
    await ouvrir('/reset-password#token=premier')
    vi.mocked(api.post).mockImplementationOnce(
      () => new Promise((resolve) => (accepterLePremier = resolve)),
    )
    await choisir('nouveau mot de passe')
    await coller('token=nouveau')

    accepterLePremier({ data: null })
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/login?status=resetPassword')
  })

  it("n'affiche pas sur le nouveau lien le refus du premier, arrivé après son collage", async () => {
    let refuserLePremier = (_erreur: Error) => {}
    vi.mocked(api.post).mockResolvedValue({ data: null })
    await ouvrir('/reset-password#token=premier')
    vi.mocked(api.post).mockImplementationOnce(
      () => new Promise((_, reject) => (refuserLePremier = reject)),
    )
    await choisir('nouveau mot de passe')
    await coller('token=nouveau')

    refuserLePremier(refus(400))
    await flushPromises()

    expect(vue.text()).not.toContain(LIEN_REFUSE)
    expect(vue.get('button[type=submit]').attributes('disabled')).toBeUndefined()
  })
})
