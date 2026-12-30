import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { AxiosError, type AxiosResponse } from 'axios'
import api from '@/services/api'
import ResetPasswordView from '@/views/auth/ResetPasswordView.vue'

const route = { query: { token: 'jeton' } as Record<string, unknown> }
const router = vi.hoisted(() => ({ push: vi.fn<(destination: unknown) => void>() }))

vi.mock('@/services/api', () => ({
  default: { post: vi.fn<(...args: unknown[]) => Promise<unknown>>() },
}))
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }))

beforeEach(() => {
  vi.resetAllMocks()
  route.query = { token: 'jeton' }
})

const refus = (status: number, data: unknown = {}) =>
  new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
    status,
    data,
  } as AxiosResponse)

async function ouvrir() {
  const vue = mount(ResetPasswordView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  return vue
}

type Vue = Awaited<ReturnType<typeof ouvrir>>

const LIEN_REFUSE = {
  message: "Ce lien a expiré ou n'est plus valable.",
  proposition: 'Demander un nouveau lien',
  page: '/forgot-password',
  formulaire: false,
}

function ecran(vue: Vue) {
  const nouveauLien = vue.getComponent(RouterLinkStub)
  return {
    message: vue.get('.error-alert').text(),
    proposition: nouveauLien.text(),
    page: nouveauLien.props('to'),
    formulaire: vue.find('form').exists(),
  }
}

/** Le lien est accepté à l'ouverture ; `reponse` est celle de l'envoi du mot de passe. */
async function choisir(motDePasse: string, reponse?: Error, confirmation = motDePasse) {
  vi.mocked(api.post).mockResolvedValueOnce({ data: null })
  const vue = await ouvrir()
  vi.mocked(api.post).mockClear()
  if (reponse) vi.mocked(api.post).mockRejectedValueOnce(reponse)
  else vi.mocked(api.post).mockResolvedValueOnce({ data: null })
  await vue.get('#password').setValue(motDePasse)
  await vue.get('#confirmPassword').setValue(confirmation)
  await vue.get('form').trigger('submit')
  await flushPromises()
  return vue
}

describe('ResetPasswordView (nouveau mot de passe par le lien)', () => {
  it('envoie un mot de passe valable avec le jeton du lien', async () => {
    await choisir('nouveau mot de passe')

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/reset-password', {
      token: 'jeton',
      password: 'nouveau mot de passe',
    })
    expect(router.push).toHaveBeenCalledExactlyOnceWith({
      path: '/login',
      query: { status: 'resetPassword' },
    })
  })

  it('refuse avant l’envoi un mot de passe de 14 caractères, avec le message sous le champ', async () => {
    const vue = await choisir('a'.repeat(14))

    expect(api.post).not.toHaveBeenCalled()
    expect(vue.get('#password-erreur').text()).toBe(
      'Le mot de passe doit contenir au moins 15 caractères.',
    )
  })

  it('refuse avant l’envoi deux mots de passe différents', async () => {
    const vue = await choisir('nouveau mot de passe', undefined, 'autre mot de passe')

    expect(api.post).not.toHaveBeenCalled()
    expect(vue.text()).toContain('Les mots de passe ne correspondent pas.')
  })

  it('affiche sous le champ le refus d’un mot de passe fuité', async () => {
    const fuite = {
      propertyPath: 'password',
      message: 'Ce mot de passe figure dans une fuite de données connue : choisissez-en un autre.',
    }

    const vue = await choisir('motdepassemotdepasse', refus(422, { violations: [fuite] }))

    expect(vue.get('#password-erreur').text()).toBe(
      'Ce mot de passe figure dans une fuite de données connue : choisissez-en un autre.',
    )
    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })

  it.each([400, 404])(
    'dit que le lien ne sert plus quand il cesse d’être valable pendant la saisie (%i)',
    async (statut) => {
      const vue = await choisir('nouveau mot de passe', refus(statut))

      expect(ecran(vue)).toEqual(LIEN_REFUSE)
      expect(router.push).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['du site', refus(500), 'Une erreur est survenue.'],
    ['du réseau', new AxiosError('Network Error'), 'Impossible de joindre le serveur.'],
  ])('garde le formulaire et le message d’une panne %s à l’envoi', async (_, panne, message) => {
    const vue = await choisir('nouveau mot de passe', panne)

    expect(vue.get('.error-alert').text()).toBe(message)
    expect(vue.find('form').exists()).toBe(true)
  })

  it('indique au navigateur deux champs de nouveau mot de passe', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    const vue = await ouvrir()

    expect(vue.get('#password').attributes('autocomplete')).toBe('new-password')
    expect(vue.get('#confirmPassword').attributes('autocomplete')).toBe('new-password')
  })
})

describe('ResetPasswordView (vérification du lien à l’ouverture)', () => {
  it('vérifie le lien avant de montrer le formulaire', async () => {
    let accepter = (_reponse: unknown) => {}
    vi.mocked(api.post).mockImplementationOnce(() => new Promise((resolve) => (accepter = resolve)))

    const vue = await ouvrir()

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/reset-password/verification', {
      token: 'jeton',
    })
    expect(vue.text()).toContain('Vérification du lien en cours')
    expect(vue.find('form').exists()).toBe(false)

    accepter({ data: null })
    await flushPromises()

    expect(vue.find('form').exists()).toBe(true)
    expect(vue.text()).not.toContain('Vérification du lien en cours')
    expect(vue.find('.error-alert').exists()).toBe(false)
  })

  it('remplace le formulaire d’un lien refusé par la proposition d’en demander un autre', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(refus(400))

    expect(ecran(await ouvrir())).toEqual(LIEN_REFUSE)
  })

  it('traite un lien incomplet comme un lien refusé, sans appeler l’API', async () => {
    route.query = {}

    expect(ecran(await ouvrir())).toEqual(LIEN_REFUSE)
    expect(api.post).not.toHaveBeenCalled()
  })

  it.each([
    ['le site est en panne', refus(500)],
    ['le réseau est coupé', new AxiosError('Network Error')],
    ['l’API ne connaît pas encore cette vérification', refus(404)],
  ])('affiche le formulaire quand %s', async (_, echec) => {
    vi.mocked(api.post).mockRejectedValueOnce(echec)

    const vue = await ouvrir()

    expect(vue.find('form').exists()).toBe(true)
    expect(vue.find('.error-alert').exists()).toBe(false)
  })
})
