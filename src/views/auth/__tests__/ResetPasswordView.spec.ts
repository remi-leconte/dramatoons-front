import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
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
})

async function choisir(motDePasse: string, confirmation = motDePasse) {
  const vue = mount(ResetPasswordView)
  await vue.get('#password').setValue(motDePasse)
  await vue.get('#confirmPassword').setValue(confirmation)
  await vue.get('form').trigger('submit')
  await flushPromises()
  return vue
}

describe('ResetPasswordView (nouveau mot de passe par le lien)', () => {
  it('envoie un mot de passe valable avec le jeton du lien', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })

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
    const vue = await choisir('nouveau mot de passe', 'autre mot de passe')

    expect(api.post).not.toHaveBeenCalled()
    expect(vue.text()).toContain('Les mots de passe ne correspondent pas.')
  })

  it('affiche sous le champ le refus d’un mot de passe fuité', async () => {
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 422,
        data: {
          violations: [
            {
              propertyPath: 'password',
              message:
                'Ce mot de passe figure dans une fuite de données connue : choisissez-en un autre.',
            },
          ],
        },
      } as AxiosResponse),
    )

    const vue = await choisir('motdepassemotdepasse')

    expect(vue.get('#password-erreur').text()).toBe(
      'Ce mot de passe figure dans une fuite de données connue : choisissez-en un autre.',
    )
    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('indique au navigateur deux champs de nouveau mot de passe', () => {
    const vue = mount(ResetPasswordView)

    expect(vue.get('#password').attributes('autocomplete')).toBe('new-password')
    expect(vue.get('#confirmPassword').attributes('autocomplete')).toBe('new-password')
  })
})
