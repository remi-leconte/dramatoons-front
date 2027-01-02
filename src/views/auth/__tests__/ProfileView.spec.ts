import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import api from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import ProfileView from '@/views/auth/ProfileView.vue'
import { AVERTISSEMENT_EMAIL } from '@/services/email'
import { REGLE_NOM_UTILISATEUR } from '@/services/nomUtilisateur'

type AppelApi = (...args: unknown[]) => Promise<unknown>

const router = { push: vi.fn<(destination: unknown) => void>() }

vi.mock('@/services/api', () => ({
  default: { get: vi.fn<AppelApi>(), patch: vi.fn<AppelApi>(), post: vi.fn<AppelApi>() },
}))
const route = { query: {} as Record<string, unknown> }
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }))

const PROFIL = { id: 12, login: 'lecteur', email: 'lecteur@dramatoons.test', verified: true }
const ACTUEL = 'mot de passe actuel'

function refus(status: number, data: unknown, headers = new AxiosHeaders()) {
  return new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
    status,
    data,
    headers,
  } as AxiosResponse)
}

const MOT_DE_PASSE_ACTUEL_INCORRECT = refus(422, {
  violations: [
    { propertyPath: 'currentPassword', message: 'Le mot de passe actuel est incorrect.' },
  ],
})

async function ouvrir(
  profil: Partial<typeof PROFIL> & { pendingEmail?: string } = PROFIL,
  enMemoire = true,
) {
  vi.mocked(api.get).mockResolvedValue({ data: profil })
  vi.mocked(api.patch).mockResolvedValue({ data: profil })
  useAuthStore().setUser({
    id: PROFIL.id,
    login: PROFIL.login,
    roles: ['ROLE_USER'],
    verified: enMemoire,
  })
  const vue = mount(ProfileView, { global: { stubs: { RouterLink: true } } })
  await flushPromises()
  return vue
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  setActivePinia(createPinia())
  route.query = {}
})

describe('ProfileView (modification du profil)', () => {
  it('envoie le nouveau mot de passe dans plainPassword, jamais dans password', async () => {
    const vue = await ouvrir()

    await vue.get('#newPassword').setValue('nouveau mot de passe')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/12', {
      login: 'lecteur',
      email: 'lecteur@dramatoons.test',
      plainPassword: 'nouveau mot de passe',
      currentPassword: ACTUEL,
    })
  })

  it("n'envoie aucun mot de passe quand le champ reste vide", async () => {
    const vue = await ouvrir()

    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/12', {
      login: 'lecteur',
      email: 'lecteur@dramatoons.test',
    })
    expect(vue.find('#newPassword-erreur').exists()).toBe(false)
  })

  it('déconnecte et renvoie vers la connexion avec le message du mot de passe après un changement de mot de passe', async () => {
    const vue = await ouvrir()

    await vue.get('#newPassword').setValue('nouveau mot de passe')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(useAuthStore().userId).toBeNull()
    expect(router.push).toHaveBeenCalledExactlyOnceWith({
      path: '/login',
      query: { status: 'modifiedPassword' },
    })
  })

  it('donne le message du mot de passe quand le login et le mot de passe changent ensemble', async () => {
    const vue = await ouvrir()

    await vue.get('#username').setValue('nouveau-login')
    await vue.get('#newPassword').setValue('nouveau mot de passe')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(useAuthStore().userId).toBeNull()
    expect(router.push).toHaveBeenCalledExactlyOnceWith({
      path: '/login',
      query: { status: 'modifiedPassword' },
    })
  })

  it('garde le message du login quand seul le login change', async () => {
    const vue = await ouvrir()

    await vue.get('#username').setValue('nouveau-login')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(useAuthStore().userId).toBeNull()
    expect(router.push).toHaveBeenCalledExactlyOnceWith({
      path: '/login',
      query: { status: 'modifiedLogin' },
    })
  })

  it("reste connecté quand seul l'email change", async () => {
    const vue = await ouvrir()

    await vue.get('#email').setValue('nouveau@dramatoons.test')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(useAuthStore().userId).toBe(12)
    expect(router.push).not.toHaveBeenCalled()
    expect(vue.text()).toContain('Profil mis à jour avec succès !')
  })

  it("reste connecté et affiche l'erreur quand l'API refuse le changement de mot de passe", async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockRejectedValue(
      Object.assign(new Error('422'), { isAxiosError: true, response: { status: 422 } }),
    )

    await vue.get('#newPassword').setValue('nouveau mot de passe')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(useAuthStore().userId).toBe(12)
    expect(router.push).not.toHaveBeenCalled()
    expect(vue.text()).toContain('Une erreur est survenue lors de la mise à jour.')
  })

  it('une adresse déjà validée par un autre compte est refusée avec le message de l’API sous le champ de l’email', async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockRejectedValue(
      refus(422, {
        violations: [{ propertyPath: 'email', message: 'Cette adresse email est déjà utilisée.' }],
      }),
    )

    expect(vue.find('#email-erreur').exists()).toBe(false)
    await vue.get('#email').setValue('pris@dramatoons.test')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(vue.get('#email-erreur').text()).toBe('Cette adresse email est déjà utilisée.')
    expect(vue.get('#email').attributes('aria-invalid')).toBe('true')
    expect(vue.get('#email').attributes('aria-describedby')).toBe('email-aide email-erreur')
    expect(vue.text()).not.toContain('Une erreur est survenue lors de la mise à jour.')
  })

  it('affiche la règle sous le nom d’utilisateur, reliée au champ, qui s’arrête à 30 caractères', async () => {
    const vue = await ouvrir()

    expect(vue.get('#username-aide').text()).toBe(REGLE_NOM_UTILISATEUR)
    expect(vue.get('#username').attributes('aria-describedby')).toBe('username-aide')
    expect(vue.get('#username').attributes('maxlength')).toBe('30')
  })

  it('un nom hors règle est refusé avec le message de l’API sous le champ du nom, et reste connecté', async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockRejectedValue(
      refus(422, {
        violations: [
          {
            propertyPath: 'login',
            message:
              "Le nom d'utilisateur doit faire de 4 à 30 caractères : lettres sans accent, chiffres, tiret (-) et tiret bas (_).",
          },
        ],
      }),
    )

    await vue.get('#username').setValue('abc')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(vue.get('#username-erreur').text()).toBe(
      "Le nom d'utilisateur doit faire de 4 à 30 caractères : lettres sans accent, chiffres, tiret (-) et tiret bas (_).",
    )
    expect(vue.get('#username').attributes('aria-invalid')).toBe('true')
    expect(vue.get('#username').attributes('aria-describedby')).toBe(
      'username-aide username-erreur',
    )
    expect(vue.text()).not.toContain('Une erreur est survenue lors de la mise à jour.')
    expect(router.push).not.toHaveBeenCalled()
    expect(useAuthStore().user).not.toBeNull()

    vi.mocked(api.patch).mockResolvedValue({ data: PROFIL })
    await vue.get('#username').setValue('lecteur')
    await vue.get('form').trigger('submit')
    await flushPromises()
    expect(vue.find('#username-erreur').exists()).toBe(false)
  })

  it('refuse avant l’envoi un nouveau mot de passe de 14 caractères, avec le message sous le champ', async () => {
    const vue = await ouvrir()

    await vue.get('#newPassword').setValue('a'.repeat(14))
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).not.toHaveBeenCalled()
    expect(vue.get('#newPassword-erreur').text()).toBe(
      'Le mot de passe doit contenir au moins 15 caractères.',
    )
  })

  it('affiche sous le champ le refus d’un mot de passe fuité, et reste connecté', async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockRejectedValue(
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

    await vue.get('#newPassword').setValue('motdepassemotdepasse')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(vue.get('#newPassword-erreur').text()).toBe(
      'Ce mot de passe figure dans une fuite de données connue : choisissez-en un autre.',
    )
    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(useAuthStore().userId).toBe(12)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('indique au navigateur le login et un nouveau mot de passe', async () => {
    const vue = await ouvrir()

    expect(vue.get('#username').attributes('autocomplete')).toBe('username')
    expect(vue.get('#newPassword').attributes('autocomplete')).toBe('new-password')
    expect(vue.get('#currentPassword').attributes('autocomplete')).toBe('current-password')
  })

  it('place le mot de passe actuel avant le nouveau, que les gestionnaires remplissent en premier', async () => {
    const vue = await ouvrir()

    const champs = vue
      .findAll('input[autocomplete$="-password"]')
      .map((champ) => champ.attributes('id'))
    expect(champs.indexOf('currentPassword')).toBeLessThan(champs.indexOf('newPassword'))
  })

  it('dit que le mot de passe actuel sert à changer de login, d’email ou de mot de passe', async () => {
    const vue = await ouvrir()

    expect(vue.get('label[for="currentPassword"]').text()).toBe(
      "Mot de passe actuel (pour changer de login, d'email ou de mot de passe)",
    )
  })

  it('exige le mot de passe actuel pour un nouveau login, un nouvel email ou un nouveau mot de passe, pas pour un profil inchangé', async () => {
    const vue = await ouvrir()
    const exige = () => vue.get('#currentPassword').attributes('required') !== undefined

    expect(exige()).toBe(false)
    await vue.get('#username').setValue('nouveau-login')
    expect(exige()).toBe(true)
    await vue.get('#username').setValue(PROFIL.login)
    expect(exige()).toBe(false)
    await vue.get('#email').setValue('nouveau@dramatoons.test')
    expect(exige()).toBe(true)
    await vue.get('#email').setValue(PROFIL.email)
    expect(exige()).toBe(false)
    await vue.get('#newPassword').setValue('nouveau mot de passe')
    expect(exige()).toBe(true)
  })

  it('envoie le mot de passe actuel avec un nouvel email ou un nouveau login, et pas pour un profil inchangé', async () => {
    const vue = await ouvrir()

    await vue.get('#email').setValue('nouveau@dramatoons.test')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()
    expect(api.patch).toHaveBeenLastCalledWith('/users/12', {
      login: 'lecteur',
      email: 'nouveau@dramatoons.test',
      currentPassword: ACTUEL,
    })

    const autre = await ouvrir()
    vi.mocked(api.patch).mockClear()
    await autre.get('#username').setValue('nouveau-login')
    await autre.get('#currentPassword').setValue(ACTUEL)
    await autre.get('form').trigger('submit')
    await flushPromises()
    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/12', {
      login: 'nouveau-login',
      email: 'lecteur@dramatoons.test',
      currentPassword: ACTUEL,
    })

    const inchange = await ouvrir()
    vi.mocked(api.patch).mockClear()
    await inchange.get('#currentPassword').setValue(ACTUEL)
    await inchange.get('form').trigger('submit')
    await flushPromises()
    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/12', {
      login: 'lecteur',
      email: 'lecteur@dramatoons.test',
    })
  })

  it('après un nouvel email enregistré, vide le mot de passe actuel, ne le redemande plus, et le redemande pour un nouveau login', async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockResolvedValue({
      data: { ...PROFIL, email: 'nouveau@dramatoons.test' },
    })

    await vue.get('#email').setValue('nouveau@dramatoons.test')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect((vue.get('#currentPassword').element as HTMLInputElement).value).toBe('')
    expect(vue.get('#currentPassword').attributes('required')).toBeUndefined()

    vi.mocked(api.patch).mockClear()
    await vue.get('#username').setValue('nouveau-login')
    expect(vue.get('#currentPassword').attributes('required')).toBeDefined()
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()
    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/12', {
      login: 'nouveau-login',
      email: 'nouveau@dramatoons.test',
      currentPassword: ACTUEL,
    })
  })

  it('affiche sous le champ un mot de passe actuel refusé, et reste connecté', async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockRejectedValue(MOT_DE_PASSE_ACTUEL_INCORRECT)

    await vue.get('#newPassword').setValue('nouveau mot de passe')
    await vue.get('#currentPassword').setValue('faux')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(vue.get('#currentPassword-erreur').text()).toBe('Le mot de passe actuel est incorrect.')
    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(useAuthStore().userId).toBe(12)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('affiche le blocage après trop de mots de passe actuels faux', async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockRejectedValue(
      refus(429, {}, new AxiosHeaders({ 'retry-after': '60' })),
    )

    await vue.get('#email').setValue('nouveau@dramatoons.test')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(vue.get('.error-alert').text()).toBe('Trop de tentatives. Réessayez dans une minute.')
    expect(useAuthStore().userId).toBe(12)
  })

  it('affiche le refus après trop de changements du compte (429 « trop-de-modifications »), et reste connecté', async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockRejectedValue(
      refus(429, { type: 'trop-de-modifications' }, new AxiosHeaders({ 'retry-after': '1800' })),
    )

    await vue.get('#newPassword').setValue('nouveau mot de passe')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(vue.get('.error-alert').text()).toBe(
      'Trop de modifications de votre compte. Réessayez dans 30 minutes.',
    )
    expect(useAuthStore().userId).toBe(12)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('dit ce que la suppression du compte efface, et ne supprime rien si on y renonce', async () => {
    const vue = await ouvrir()
    await vue.get('.btn-danger.full-width').trigger('click')

    expect(vue.get('.modal-content p').text().replace(/\s+/g, ' ')).toBe(
      "Voulez-vous vraiment supprimer votre compte ? Vos suivis seront effacés définitivement, ainsi que les webtoons non publiés que vous avez créés et que personne d'autre ne suit.",
    )
    expect(vue.findAll('.modal-actions button').map((b) => b.text())).toEqual([
      'Annuler',
      'Supprimer mon compte',
    ])

    await vue.get('.modal-actions .btn-secondary').trigger('click')
    expect(vue.find('.modal-content').exists()).toBe(false)
    expect(api.post).not.toHaveBeenCalled()
  })

  it("supprime le compte avec le mot de passe actuel, oublie la session et mène à l'accueil", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    const vue = await ouvrir()

    await vue.get('.btn-danger.full-width').trigger('click')
    expect(vue.get('#deletePassword').attributes('required')).toBeDefined()
    expect(vue.get('#deletePassword').attributes('autocomplete')).toBe('current-password')
    await vue.get('#deletePassword').setValue(ACTUEL)
    await vue.get('.modal-content').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/12/suppression', {
      currentPassword: ACTUEL,
    })
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/')
  })

  it('garde la fenêtre de suppression ouverte et reste connecté quand le mot de passe actuel est refusé', async () => {
    vi.mocked(api.post).mockRejectedValue(MOT_DE_PASSE_ACTUEL_INCORRECT)
    const vue = await ouvrir()

    await vue.get('.btn-danger.full-width').trigger('click')
    await vue.get('#deletePassword').setValue('faux')
    await vue.get('.modal-content').trigger('submit')
    await flushPromises()

    expect(vue.get('#deletePassword-erreur').text()).toBe('Le mot de passe actuel est incorrect.')
    expect(vue.find('.modal-overlay').exists()).toBe(true)
    expect(useAuthStore().userId).toBe(12)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('affiche le blocage dans la fenêtre de suppression après trop de mots de passe actuels faux', async () => {
    vi.mocked(api.post).mockRejectedValue(refus(429, {}, new AxiosHeaders({ 'retry-after': '60' })))
    const vue = await ouvrir()

    await vue.get('.btn-danger.full-width').trigger('click')
    await vue.get('#deletePassword').setValue(ACTUEL)
    await vue.get('.modal-content').trigger('submit')
    await flushPromises()

    expect(vue.get('.modal-content .error-alert').text()).toBe(
      'Trop de tentatives. Réessayez dans une minute.',
    )
    expect(useAuthStore().userId).toBe(12)
  })

  it('donne l’attente annoncée par l’API, dans le profil comme dans la fenêtre de suppression', async () => {
    const blocage = refus(429, {}, new AxiosHeaders({ 'retry-after': '3720' }))
    const vue = await ouvrir()
    vi.mocked(api.patch).mockRejectedValue(blocage)
    vi.mocked(api.post).mockRejectedValue(blocage)

    await vue.get('#email').setValue('nouveau@dramatoons.test')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()
    expect(vue.get('.error-alert').text()).toBe('Trop de tentatives. Réessayez dans 62 minutes.')

    await vue.get('.btn-danger.full-width').trigger('click')
    await vue.get('#deletePassword').setValue(ACTUEL)
    await vue.get('.modal-content').trigger('submit')
    await flushPromises()
    expect(vue.get('.modal-content .error-alert').text()).toBe(
      'Trop de tentatives. Réessayez dans 62 minutes.',
    )
  })

  it('dit « Réessayez plus tard » quand l’API ne donne pas l’attente, dans le profil comme dans la fenêtre de suppression', async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockRejectedValue(refus(429, {}))
    vi.mocked(api.post).mockRejectedValue(refus(429, {}))

    await vue.get('#email').setValue('nouveau@dramatoons.test')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()
    expect(vue.get('.error-alert').text()).toBe('Trop de tentatives. Réessayez plus tard.')

    await vue.get('.btn-danger.full-width').trigger('click')
    await vue.get('#deletePassword').setValue(ACTUEL)
    await vue.get('.modal-content').trigger('submit')
    await flushPromises()
    expect(vue.get('.modal-content .error-alert').text()).toBe(
      'Trop de tentatives. Réessayez plus tard.',
    )
  })
})

describe('ProfileView (arrivée depuis une action qui demande un email validé)', () => {
  const MESSAGE = 'Vous devez valider votre adresse email pour effectuer cette action.'
  const NON_VALIDE = {
    id: 12,
    login: 'lecteur',
    verified: false,
    pendingEmail: 'attente@dramatoons.test',
  }

  it('affiche le message quand l’email n’est pas validé, à côté du bouton qui redemande le lien', async () => {
    route.query = { raison: 'email-a-valider' }

    const vue = await ouvrir(NON_VALIDE, false)

    expect(vue.text()).toContain(MESSAGE)
    expect(vue.text()).toContain('Renvoyer le lien de validation')
  })

  it('n’affiche pas le message quand le profil ne peut pas être lu, et ne change pas l’état retenu', async () => {
    route.query = { raison: 'email-a-valider' }
    vi.mocked(api.get).mockRejectedValue(refus(500, {}))
    useAuthStore().setUser({
      id: PROFIL.id,
      login: PROFIL.login,
      roles: ['ROLE_USER'],
      verified: false,
    })

    const vue = mount(ProfileView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()

    expect(vue.text()).toContain('Une erreur est survenue lors de la récupération du profil.')
    expect(vue.text()).not.toContain(MESSAGE)
    expect(useAuthStore().emailValide).toBe(false)
  })

  it('n’affiche pas le message sans cette raison dans l’adresse', async () => {
    expect((await ouvrir(NON_VALIDE, false)).text()).not.toContain(MESSAGE)
  })

  it('validé depuis l’ouverture de l’onglet : n’affiche pas le message, et le site retient que l’email est validé', async () => {
    route.query = { raison: 'email-a-valider' }

    const vue = await ouvrir(PROFIL, false)

    expect(vue.text()).not.toContain(MESSAGE)
    expect(useAuthStore().emailValide).toBe(true)
  })

  it('retient qu’une nouvelle adresse n’est pas validée, après un changement d’email', async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockResolvedValue({
      data: { ...NON_VALIDE, email: 'nouvelle@dramatoons.test' },
    })

    await vue.get('#email').setValue('nouvelle@dramatoons.test')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(useAuthStore().emailValide).toBe(false)
  })
})

describe('ProfileView (email facultatif)', () => {
  const SANS_EMAIL = { id: 12, login: 'lecteur', verified: false }

  it('n’affiche pas l’avertissement tant que le champ de l’email n’est pas touché', async () => {
    const vue = await ouvrir()

    expect(vue.find('#email-aide').exists()).toBe(false)
    expect(vue.get('#email').attributes('aria-describedby')).toBeUndefined()
    expect(vue.text()).not.toContain(AVERTISSEMENT_EMAIL)
  })

  it('affiche l’avertissement dès que le champ change ou est vidé, et le retire s’il revient à l’adresse enregistrée', async () => {
    const vue = await ouvrir()

    await vue.get('#email').setValue('autre@dramatoons.test')
    expect(vue.get('#email-aide').text()).toBe(AVERTISSEMENT_EMAIL)
    expect(vue.get('#email').attributes('aria-describedby')).toBe('email-aide')

    await vue.get('#email').setValue('')
    expect(vue.get('#email-aide').text()).toBe(AVERTISSEMENT_EMAIL)

    await vue.get('#email').setValue(PROFIL.email)
    expect(vue.find('#email-aide').exists()).toBe(false)
  })

  it('un compte sans email voit l’avertissement quand il commence à saisir une adresse', async () => {
    const vue = await ouvrir(SANS_EMAIL, false)

    expect(vue.find('#email-aide').exists()).toBe(false)
    await vue.get('#email').setValue('ajoute@dramatoons.test')
    expect(vue.get('#email-aide').text()).toBe(AVERTISSEMENT_EMAIL)
  })

  it('retire l’email : champ non obligatoire, envoyé null avec le mot de passe actuel, puis « Aucune adresse email » sans avertissement', async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockResolvedValue({ data: SANS_EMAIL })

    expect(vue.get('#email').attributes('required')).toBeUndefined()
    await vue.get('#email').setValue('')
    expect(vue.get('#currentPassword').attributes('required')).toBeDefined()
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/12', {
      login: 'lecteur',
      email: null,
      currentPassword: ACTUEL,
    })
    expect(vue.text()).toContain('Profil mis à jour avec succès !')
    expect(vue.text()).toContain('Aucune adresse email')
    expect(vue.find('#email-aide').exists()).toBe(false)
    expect(useAuthStore().emailValide).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('un retrait refusé pour un mot de passe actuel faux affiche le refus sous le champ et garde l’adresse affichée comme enregistrée', async () => {
    const vue = await ouvrir()
    vi.mocked(api.patch).mockRejectedValue(MOT_DE_PASSE_ACTUEL_INCORRECT)

    await vue.get('#email').setValue('')
    await vue.get('#currentPassword').setValue('faux')
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(vue.text()).toContain('Le mot de passe actuel est incorrect.')
    expect(vue.text()).toContain('Email vérifié')
    expect(vue.text()).not.toContain('Aucune adresse email')
  })

  it('un compte sans email change son login : le champ n’est pas obligatoire, et l’email est envoyé null', async () => {
    const vue = await ouvrir(SANS_EMAIL, false)
    vi.mocked(api.patch).mockResolvedValue({ data: { ...SANS_EMAIL, login: 'nouveau-login' } })

    expect(vue.get('#email').attributes('required')).toBeUndefined()
    await vue.get('#username').setValue('nouveau-login')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/12', {
      login: 'nouveau-login',
      email: null,
      currentPassword: ACTUEL,
    })
  })

  it('un compte sans email affiche « Aucune adresse email », sans bouton pour renvoyer le lien de validation', async () => {
    const vue = await ouvrir(SANS_EMAIL, false)

    expect(vue.text()).toContain('Aucune adresse email')
    expect(vue.text()).not.toContain('Email non vérifié')
    expect(vue.text()).not.toContain('Renvoyer le lien de validation')
    expect((vue.get('#email').element as HTMLInputElement).value).toBe('')
  })

  it('un compte sans email qui ajoute une adresse l’envoie avec le mot de passe actuel', async () => {
    const vue = await ouvrir(SANS_EMAIL, false)

    await vue.get('#email').setValue('ajoute@dramatoons.test')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/users/12', {
      login: 'lecteur',
      email: 'ajoute@dramatoons.test',
      currentPassword: ACTUEL,
    })
  })

  it('un compte sans email renvoyé au profil lit qu’il doit ajouter une adresse, puis la valider', async () => {
    route.query = { raison: 'email-a-valider' }

    const vue = await ouvrir(SANS_EMAIL, false)

    expect(vue.text()).toContain(
      'Ajoutez une adresse email, puis validez-la, pour effectuer cette action.',
    )
    expect(vue.text()).not.toContain(
      'Vous devez valider votre adresse email pour effectuer cette action.',
    )
  })
})

describe('ProfileView (adresse en attente de validation)', () => {
  const EN_ATTENTE = { ...PROFIL, pendingEmail: 'attente@dramatoons.test' }

  function boutonsRenvoi(vue: Awaited<ReturnType<typeof ouvrir>>) {
    return vue
      .findAll('button')
      .filter((bouton) => bouton.text() === 'Renvoyer le lien de validation')
  }

  it('affiche l’adresse en attente avec sa mention, à part de l’email validé du compte', async () => {
    const vue = await ouvrir(EN_ATTENTE)

    expect(vue.get('.adresse-en-attente').text()).toContain('En attente de validation')
    expect(vue.get('.adresse-en-attente').text()).toContain('attente@dramatoons.test')
    expect(vue.text()).toContain('✓ Email vérifié')
    expect((vue.get('#email').element as HTMLInputElement).value).toBe('lecteur@dramatoons.test')
  })

  it('redemande le lien pour l’adresse en attente', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    const vue = await ouvrir(EN_ATTENTE)

    await vue.get('.adresse-en-attente button').trigger('click')
    await flushPromises()

    // Sans adresse : l'API renvoie le lien à l'adresse en attente du compte connecté
    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/resend-verification')
    expect(vue.text()).toContain(
      'Un nouveau lien de validation a été envoyé sur votre adresse email.',
    )
  })

  it('donne l’attente quand l’adresse en attente a déjà reçu ses liens (429), sans dire qu’un lien est parti', async () => {
    vi.mocked(api.post).mockRejectedValue(
      refus(429, { type: 'lien-deja-envoye' }, new AxiosHeaders({ 'retry-after': '900' })),
    )
    const vue = await ouvrir(EN_ATTENTE)

    await vue.get('.adresse-en-attente button').trigger('click')
    await flushPromises()

    expect(vue.get('.error-alert').text()).toBe(
      'Un lien a déjà été envoyé récemment à cette adresse. Réessayez dans 15 minutes.',
    )
    expect(vue.text()).not.toContain('Un nouveau lien de validation a été envoyé')
  })

  it('donne l’attente quand le site a envoyé trop de liens (429 « trop-de-liens »), sans dire qu’un lien est parti', async () => {
    vi.mocked(api.post).mockRejectedValue(
      refus(429, { type: 'trop-de-liens' }, new AxiosHeaders({ 'retry-after': '700' })),
    )
    const vue = await ouvrir(EN_ATTENTE)

    await vue.get('.adresse-en-attente button').trigger('click')
    await flushPromises()

    expect(vue.get('.error-alert').text()).toBe(
      'Trop de demandes en ce moment. Réessayez dans 12 minutes.',
    )
    expect(vue.text()).not.toContain('Un nouveau lien de validation a été envoyé')
  })

  it('un compte sans email affiche « Aucune adresse email » et l’adresse en attente, avec un seul bouton de renvoi', async () => {
    const vue = await ouvrir(
      { id: 12, login: 'lecteur', verified: false, pendingEmail: 'attente@dramatoons.test' },
      false,
    )

    expect(vue.text()).toContain('Aucune adresse email')
    expect(vue.get('.adresse-en-attente').text()).toContain('attente@dramatoons.test')
    expect(boutonsRenvoi(vue)).toHaveLength(1)
  })

  it('le bouton « Annuler » annule l’adresse en attente, sans mot de passe actuel, et la retire de la page', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })
    const vue = await ouvrir(EN_ATTENTE)

    const annuler = vue
      .findAll('.adresse-en-attente button')
      .find((bouton) => bouton.text() === 'Annuler')
    await annuler!.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/12/annulation-adresse')
    expect(vue.find('.adresse-en-attente').exists()).toBe(false)
    expect(vue.text()).toContain("L'adresse en attente a été annulée.")
    expect(vue.text()).toContain('✓ Email vérifié')
  })

  it('une annulation refusée par l’API le dit et garde l’adresse en attente', async () => {
    vi.mocked(api.post).mockRejectedValue(refus(500, {}))
    const vue = await ouvrir(EN_ATTENTE)

    const annuler = vue
      .findAll('.adresse-en-attente button')
      .find((bouton) => bouton.text() === 'Annuler')
    await annuler!.trigger('click')
    await flushPromises()

    expect(vue.text()).toContain("Une erreur est survenue lors de l'annulation.")
    expect(vue.get('.adresse-en-attente').text()).toContain('attente@dramatoons.test')
  })

  it('une annulation sans réponse du serveur le dit et garde l’adresse en attente', async () => {
    vi.mocked(api.post).mockRejectedValue(new AxiosError('Network Error'))
    const vue = await ouvrir(EN_ATTENTE)

    const annuler = vue
      .findAll('.adresse-en-attente button')
      .find((bouton) => bouton.text() === 'Annuler')
    await annuler!.trigger('click')
    await flushPromises()

    expect(vue.text()).toContain('Impossible de joindre le serveur.')
    expect(vue.get('.adresse-en-attente').text()).toContain('attente@dramatoons.test')
  })

  it('pendant une annulation ou un renvoi du lien, les deux boutons de l’adresse en attente sont grisés', async () => {
    const vue = await ouvrir(EN_ATTENTE)
    const boutons = () => vue.findAll('.adresse-en-attente button')
    let terminer: (valeur: unknown) => void = () => {}
    vi.mocked(api.post).mockReturnValue(new Promise((resolve) => (terminer = resolve)))

    await boutons()[1]!.trigger('click')
    expect(boutons().map((bouton) => bouton.attributes('disabled'))).toEqual(['', ''])
    terminer({ data: null })
    await flushPromises()

    const autre = await ouvrir(EN_ATTENTE)
    vi.mocked(api.post).mockReturnValue(new Promise((resolve) => (terminer = resolve)))
    await autre.findAll('.adresse-en-attente button')[0]!.trigger('click')
    expect(
      autre.findAll('.adresse-en-attente button').map((bouton) => bouton.attributes('disabled')),
    ).toEqual(['', ''])
    terminer({ data: null })
    await flushPromises()
  })

  it('un email du compte n’a jamais de badge « non vérifié » ni de bouton de renvoi à part : il est toujours validé', async () => {
    const vue = await ouvrir(EN_ATTENTE)

    expect(vue.text()).not.toContain('Email non vérifié')
    expect(boutonsRenvoi(vue)).toHaveLength(1)
  })

  it('un compte sans email mais avec une adresse en attente, renvoyé au profil, lit qu’il doit valider son adresse', async () => {
    route.query = { raison: 'email-a-valider' }

    const vue = await ouvrir(
      { id: 12, login: 'lecteur', verified: false, pendingEmail: 'attente@dramatoons.test' },
      false,
    )

    expect(vue.text()).toContain(
      'Vous devez valider votre adresse email pour effectuer cette action.',
    )
    expect(vue.text()).not.toContain('Ajoutez une adresse email')
  })

  it('n’affiche rien de plus sans adresse en attente', async () => {
    const vue = await ouvrir()

    expect(vue.find('.adresse-en-attente').exists()).toBe(false)
    expect(vue.text()).not.toContain('En attente de validation')
  })

  it('après l’enregistrement d’une nouvelle adresse, le champ revient à l’email du compte, la nouvelle adresse s’affiche en attente et le message annonce le lien envoyé', async () => {
    const vue = await ouvrir(EN_ATTENTE)
    vi.mocked(api.patch).mockResolvedValue({
      data: { ...PROFIL, pendingEmail: 'nouvelle@dramatoons.test' },
    })

    await vue.get('#email').setValue('nouvelle@dramatoons.test')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect((vue.get('#email').element as HTMLInputElement).value).toBe('lecteur@dramatoons.test')
    expect(vue.get('.adresse-en-attente').text()).toContain('nouvelle@dramatoons.test')
    expect(vue.text()).not.toContain('attente@dramatoons.test')
    expect(vue.find('#email-aide').exists()).toBe(false)
    expect(vue.text()).toContain(
      'Profil mis à jour. Un lien de validation a été envoyé à la nouvelle adresse, qui reste en attente jusqu’à sa validation.',
    )
  })

  it('après le retrait de l’adresse, l’API ne renvoie plus d’adresse en attente : la page affiche « Aucune adresse email » et rien en attente', async () => {
    const vue = await ouvrir(EN_ATTENTE)
    vi.mocked(api.patch).mockResolvedValue({ data: { id: 12, login: 'lecteur', verified: false } })

    await vue.get('#email').setValue('')
    await vue.get('#currentPassword').setValue(ACTUEL)
    await vue.get('form').trigger('submit')
    await flushPromises()

    expect(vue.find('.adresse-en-attente').exists()).toBe(false)
    expect(vue.text()).toContain('Aucune adresse email')
  })
})
