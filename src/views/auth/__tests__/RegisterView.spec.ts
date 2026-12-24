import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import api from '@/services/api'
import RegisterView from '@/views/auth/RegisterView.vue'
import { AVERTISSEMENT_EMAIL } from '@/services/email'
import { REGLE_NOM_UTILISATEUR } from '@/services/nomUtilisateur'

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

  it('inscrit sans email : champ facultatif, envoyé null', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} })
    const vue = mount(RegisterView, { global: { stubs: { RouterLink: true } } })

    expect(vue.get('#email').attributes('required')).toBeUndefined()
    await vue.get('#username').setValue('nouveau')
    await vue.get('#password').setValue('mon secret de lecture')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users', {
      login: 'nouveau',
      email: null,
      plainPassword: 'mon secret de lecture',
    })
    expect(router.push).toHaveBeenCalledWith({
      path: '/login',
      query: { status: 'registeredWithoutEmail' },
    })
  })

  it('affiche l’avertissement sous le champ de l’email, relié au champ pour le lecteur d’écran', () => {
    const vue = mount(RegisterView, { global: { stubs: { RouterLink: true } } })

    expect(vue.get('#email-aide').text()).toBe(AVERTISSEMENT_EMAIL)
    expect(vue.get('#email').attributes('aria-describedby')).toBe('email-aide')
  })

  it('affiche la règle sous le nom d’utilisateur, reliée au champ, qui s’arrête à 30 caractères', () => {
    const vue = mount(RegisterView, { global: { stubs: { RouterLink: true } } })

    expect(vue.get('#username-aide').text()).toBe(REGLE_NOM_UTILISATEUR)
    expect(vue.get('#username').attributes('aria-describedby')).toBe('username-aide')
    expect(vue.get('#username').attributes('maxlength')).toBe('30')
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

  function refus(violations: { propertyPath: string; message: string }[]) {
    return new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
      status: 422,
      data: { violations },
    } as AxiosResponse)
  }

  it('affiche sous le nom d’utilisateur le refus d’un nom déjà pris, et le signale au lecteur d’écran', async () => {
    vi.mocked(api.post).mockRejectedValue(
      refus([{ propertyPath: 'login', message: 'Ce nom d’utilisateur est déjà utilisé.' }]),
    )

    const vue = await inscrire('mon secret de lecture')

    expect(vue.get('#username-erreur').text()).toBe('Ce nom d’utilisateur est déjà utilisé.')
    expect(vue.get('#username').attributes('aria-invalid')).toBe('true')
    expect(vue.get('#username').attributes('aria-describedby')).toBe(
      'username-aide username-erreur',
    )
    expect(vue.find('#email-erreur').exists()).toBe(false)
    expect(vue.get('#email').attributes('aria-invalid')).toBeUndefined()
    expect(vue.find('.alert-error').exists()).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('affiche sous le nom d’utilisateur le refus d’un nom hors règle', async () => {
    vi.mocked(api.post).mockRejectedValue(
      refus([
        {
          propertyPath: 'login',
          message:
            "Le nom d'utilisateur doit faire de 4 à 30 caractères : lettres sans accent, chiffres, tiret (-) et tiret bas (_).",
        },
      ]),
    )

    const vue = await inscrire('mon secret de lecture')

    expect(vue.get('#username-erreur').text()).toBe(
      "Le nom d'utilisateur doit faire de 4 à 30 caractères : lettres sans accent, chiffres, tiret (-) et tiret bas (_).",
    )
    expect(vue.find('.alert-error').exists()).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('affiche sous l’adresse email le refus d’une adresse, et le signale au lecteur d’écran', async () => {
    vi.mocked(api.post).mockRejectedValue(
      refus([{ propertyPath: 'email', message: 'Cette adresse email est déjà utilisée.' }]),
    )

    const vue = await inscrire('mon secret de lecture')

    expect(vue.get('#email-erreur').text()).toBe('Cette adresse email est déjà utilisée.')
    expect(vue.get('#email').attributes('aria-invalid')).toBe('true')
    expect(vue.get('#email').attributes('aria-describedby')).toBe('email-aide email-erreur')
    expect(vue.find('#username-erreur').exists()).toBe(false)
    expect(vue.find('.alert-error').exists()).toBe(false)
  })

  it('affiche tous les refus d’une même réponse, chacun sous son champ', async () => {
    vi.mocked(api.post).mockRejectedValue(
      refus([
        { propertyPath: 'login', message: 'Ce nom d’utilisateur est déjà utilisé.' },
        { propertyPath: 'email', message: 'L’adresse email n’est pas valide.' },
        {
          propertyPath: 'plainPassword',
          message:
            'Ce mot de passe figure dans une fuite de données connue : choisissez-en un autre.',
        },
      ]),
    )

    const vue = await inscrire('motdepassemotdepasse')

    expect(vue.get('#username-erreur').text()).toBe('Ce nom d’utilisateur est déjà utilisé.')
    expect(vue.get('#email-erreur').text()).toBe('L’adresse email n’est pas valide.')
    expect(vue.get('#password-erreur').text()).toBe(
      'Ce mot de passe figure dans une fuite de données connue : choisissez-en un autre.',
    )
    expect(vue.find('.alert-error').exists()).toBe(false)
  })

  it('efface les refus au renvoi et inscrit le visiteur quand tout est valable', async () => {
    vi.mocked(api.post)
      .mockRejectedValueOnce(
        refus([
          { propertyPath: 'login', message: 'Ce nom d’utilisateur est déjà utilisé.' },
          { propertyPath: 'email', message: 'Cette adresse email est déjà utilisée.' },
        ]),
      )
      .mockResolvedValueOnce({ data: {} })
    const vue = await inscrire('mon secret de lecture')
    expect(vue.find('#username-erreur').exists()).toBe(true)
    expect(vue.find('#email-erreur').exists()).toBe(true)

    await vue.get('#username').setValue('autre')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(vue.find('#username-erreur').exists()).toBe(false)
    expect(vue.find('#email-erreur').exists()).toBe(false)
    expect(vue.get('#username').attributes('aria-invalid')).toBeUndefined()
    expect(router.push).toHaveBeenCalledExactlyOnceWith({
      path: '/login',
      query: { status: 'registered' },
    })
  })

  it('efface les refus du site au renvoi, même arrêté avant l’envoi par un mot de passe trop court', async () => {
    vi.mocked(api.post).mockRejectedValue(
      refus([{ propertyPath: 'login', message: 'Ce nom d’utilisateur est déjà utilisé.' }]),
    )
    const vue = await inscrire('mon secret de lecture')
    expect(vue.find('#username-erreur').exists()).toBe(true)

    await vue.get('#password').setValue('a'.repeat(14))
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(vue.find('#username-erreur').exists()).toBe(false)
    expect(api.post).toHaveBeenCalledOnce()
  })

  it('garde le message général en haut pour une erreur sans refus de champ', async () => {
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Panne', AxiosError.ERR_BAD_RESPONSE, undefined, null, {
        status: 500,
        data: { description: 'plainPassword: erreur interne' },
      } as AxiosResponse),
    )

    const vue = await inscrire('mon secret de lecture')

    expect(vue.get('.alert-error').text()).toBe("Une erreur est survenue lors de l'inscription.")
    expect(vue.find('.erreur').exists()).toBe(false)
  })

  it('garde le message général en haut quand une inscription simultanée a pris le login ou l’email (409)', async () => {
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Conflit', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 409,
        data: {
          '@type': 'Error',
          title: 'An error occurred',
          detail: 'Ce login vient d’être pris par un autre compte.',
          status: 409,
        },
      } as AxiosResponse),
    )

    const vue = await inscrire('mon secret de lecture')

    expect(vue.get('.alert-error').text()).toBe("Une erreur est survenue lors de l'inscription.")
    expect(vue.find('.erreur').exists()).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('garde le message général pour un refus d’un champ absent du formulaire', async () => {
    vi.mocked(api.post).mockRejectedValue(
      refus([{ propertyPath: 'roles', message: 'Un utilisateur a un seul rôle.' }]),
    )

    const vue = await inscrire('mon secret de lecture')

    expect(vue.get('.alert-error').text()).toBe("Une erreur est survenue lors de l'inscription.")
  })

  it('affiche aussi le message général quand un autre refus accompagne celui d’un champ', async () => {
    vi.mocked(api.post).mockRejectedValue(
      refus([
        { propertyPath: 'login', message: 'Ce nom d’utilisateur est déjà utilisé.' },
        { propertyPath: '', message: 'Refus sans champ.' },
      ]),
    )

    const vue = await inscrire('mon secret de lecture')

    expect(vue.get('#username-erreur').text()).toBe('Ce nom d’utilisateur est déjà utilisé.')
    expect(vue.get('.alert-error').text()).toBe("Une erreur est survenue lors de l'inscription.")
  })

  it('donne l’attente quand trop d’inscriptions sont parties de la même connexion (429), sans changer de page', async () => {
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Trop', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 429,
        data: {},
        headers: new AxiosHeaders({ 'retry-after': '1500' }),
      } as unknown as AxiosResponse),
    )

    const vue = await inscrire('mon secret de lecture')

    expect(vue.get('.alert-error').text()).toBe(
      "Trop d'inscriptions depuis votre connexion. Réessayez dans 25 minutes.",
    )
    expect(vue.find('.erreur').exists()).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('prévient quand le serveur est injoignable', async () => {
    vi.mocked(api.post).mockRejectedValue(new AxiosError('Network Error', AxiosError.ERR_NETWORK))

    const vue = await inscrire('mon secret de lecture')

    expect(vue.get('.alert-error').text()).toBe('Impossible de joindre le serveur.')
  })

  it('indique au navigateur le login et un nouveau mot de passe', () => {
    const vue = mount(RegisterView, { global: { stubs: { RouterLink: true } } })

    expect(vue.get('#username').attributes('autocomplete')).toBe('username')
    expect(vue.get('#password').attributes('autocomplete')).toBe('new-password')
  })
})
