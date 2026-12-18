import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { AxiosError, type AxiosResponse } from 'axios'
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
    await vue.get('#password').setValue('mon secret de lecture')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users', {
      login: 'nouveau',
      email: 'nouveau@dramatoons.test',
      plainPassword: 'mon secret de lecture',
    })
  })

  async function inscrire(motDePasse: string) {
    const vue = mount(RegisterView, { global: { stubs: { RouterLink: true } } })
    await vue.get('#username').setValue('nouveau')
    await vue.get('#email').setValue('nouveau@dramatoons.test')
    await vue.get('#password').setValue(motDePasse)
    await vue.get('form').trigger('submit')
    await flushPromises()
    return vue
  }

  it('refuse avant l’envoi un mot de passe de 14 caractères, avec le message sous le champ', async () => {
    const vue = await inscrire('a'.repeat(14))

    expect(api.post).not.toHaveBeenCalled()
    expect(vue.get('#password-erreur').text()).toBe(
      'Le mot de passe doit contenir au moins 15 caractères.',
    )
  })

  it('refuse avant l’envoi un mot de passe de plus de 1 000 caractères', async () => {
    const vue = await inscrire('a'.repeat(1001))

    expect(api.post).not.toHaveBeenCalled()
    expect(vue.get('#password-erreur').text()).toBe(
      'Le mot de passe doit contenir au plus 1 000 caractères.',
    )
  })

  it('envoie telle quelle une phrase de passe avec espaces et accents', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} })

    await inscrire(' le héros lit son webtoon le soir ')

    expect(api.post).toHaveBeenCalledExactlyOnceWith(
      '/users',
      expect.objectContaining({ plainPassword: ' le héros lit son webtoon le soir ' }),
    )
  })

  it('affiche sous le champ le refus d’un mot de passe fuité, et laisse corriger', async () => {
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 422,
        data: {
          violations: [
            {
              propertyPath: 'plainPassword',
              message:
                'Ce mot de passe figure dans une fuite de données connue : choisissez-en un autre.',
            },
          ],
        },
      } as AxiosResponse),
    )

    const vue = await inscrire('motdepassemotdepasse')

    expect(vue.get('#password-erreur').text()).toBe(
      'Ce mot de passe figure dans une fuite de données connue : choisissez-en un autre.',
    )
    expect(vue.find('.alert-error').exists()).toBe(false)
    expect(vue.get('#password').attributes('disabled')).toBeUndefined()
    expect(router.push).not.toHaveBeenCalled()
  })

  it('indique au navigateur le login et un nouveau mot de passe', () => {
    const vue = mount(RegisterView, { global: { stubs: { RouterLink: true } } })

    expect(vue.get('#username').attributes('autocomplete')).toBe('username')
    expect(vue.get('#password').attributes('autocomplete')).toBe('new-password')
  })
})
