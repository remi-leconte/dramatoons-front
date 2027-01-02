import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, type AxiosResponse } from 'axios'
import api from '@/services/api'
import { confirmer } from '@/services/confirmation'
import { useAuthStore } from '@/stores/auth'
import { useWebtoonsStore } from '@/stores/webtoons'
import { saveProgress } from '@/composables/dashboard/useWebtoonProgress'
import WebtoonModal from '@/components/dashboard/WebtoonModal.vue'
import WebtoonCoverUploader from '@/components/modal/WebtoonCoverUploader.vue'
import WebtoonUserProgressForm from '@/components/modal/WebtoonUserProgressForm.vue'
import type { Webtoon } from '@/types'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API
vi.mock('@/services/api', () => ({
  default: {
    get: vi.fn<AppelApi>(),
    post: vi.fn<AppelApi>(),
    patch: vi.fn<AppelApi>(),
    delete: vi.fn<AppelApi>(),
  },
  COVER_BASE_URL: 'https://api.test/upload/cover/',
}))
vi.mock('@/services/confirmation', async (original) => ({
  ...(await original<typeof import('@/services/confirmation')>()),
  confirmer: vi.fn<typeof confirmer>(),
}))
vi.mock('@/composables/dashboard/useWebtoonProgress', async (original) => ({
  ...(await original<typeof import('@/composables/dashboard/useWebtoonProgress')>()),
  saveProgress: vi.fn<AppelApi>(),
  leavesUnpublished: () => false,
}))
const router = vi.hoisted(() => ({ push: vi.fn<(destination: unknown) => Promise<unknown>>() }))
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRouter: () => router,
}))

const CREATEUR = 7
const AUTRE = 99

const RIEN = {
  titre: false,
  ajout: false,
  modificationOuSuppression: false,
  couverture: false,
  serieTerminee: false,
  suppression: false,
}
const TOUT = {
  titre: true,
  ajout: true,
  modificationOuSuppression: true,
  couverture: true,
  serieTerminee: true,
  suppression: true,
}

// canEdit vient de l'API : la fenêtre ne recalcule pas ce droit
function webtoon(champs: Partial<Webtoon>): Webtoon {
  return {
    id: 1,
    title: { title: 'Solo' },
    secondaryTitles: [{ id: 10, title: 'Solo alternatif' }],
    status: 'ongoing',
    publish: false,
    readersCount: 0,
    canEdit: false,
    creator: { id: CREATEUR },
    userProgress: { id: 3, state: 'reading' },
    ...champs,
  } as Webtoon
}

function afficher(
  contenu: Webtoon | null,
  utilisateur = CREATEUR,
  roles = ['ROLE_USER'],
  verified = true,
) {
  useAuthStore().setUser({ id: utilisateur, login: 'lecteur', roles, verified })
  return mount(WebtoonModal, { props: { webtoon: contenu } })
}

type Fenetre = ReturnType<typeof afficher>

function interrupteur(vue: Fenetre, libelle: string) {
  return vue
    .findAll('.toggle-row')
    .some((ligne) => ligne.text().includes(libelle) && ligne.find('label.switch').exists())
}

function boutonAdministrer(vue: Fenetre) {
  return vue.findAll('.modal-actions button').find((b) => b.text() === 'Administrer le webtoon')
}

// Un vrai échec de Vue Router : navigation arrêtée par une garde, ou vers la page déjà affichée
async function echecDeNavigation(refusee: boolean) {
  const { createMemoryHistory, createRouter } =
    await vi.importActual<typeof import('vue-router')>('vue-router')
  const vrai = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/admin/webtoons/:id', name: 'admin-webtoon-detail', component: {} }],
  })
  const destination = { name: 'admin-webtoon-detail', params: { id: 1 } }
  if (refusee) vrai.beforeEach(() => false)
  else await vrai.push(destination)
  return vrai.push(destination)
}

function modifiable(vue: Fenetre) {
  return {
    titre: vue.find('.btn-edit-title').exists() || vue.find('#webtoon-title').exists(),
    ajout: vue.find('.clickable-placeholder').exists(),
    modificationOuSuppression: vue.find('.btn-chip-action').exists(),
    couverture: vue.getComponent(WebtoonCoverUploader).props('isEditable'),
    serieTerminee: interrupteur(vue, 'Série terminée'),
    suppression: vue.getComponent(WebtoonUserProgressForm).props('canDelete'),
  }
}

async function enregistrerLeSuivi(vue: Fenetre) {
  vue.getComponent(WebtoonUserProgressForm).vm.$emit('change')
  await vi.advanceTimersByTimeAsync(500)
  await flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  setActivePinia(createPinia())
  vi.mocked(api.get).mockResolvedValue({ data: webtoon({ publish: true }) })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('WebtoonModal (droits de modification du webtoon)', () => {
  it('un webtoon que l’API dit non modifiable ne propose de modifier ni ses titres, ni sa couverture, ni son statut, ni de le supprimer', () => {
    const vue = afficher(webtoon({ publish: true }))

    expect(modifiable(vue)).toEqual(RIEN)
    expect(vue.text()).toContain('Solo alternatif')
  })

  it('le nombre de lecteurs ne compte pas : un webtoon sans lecteur compté reste non modifiable si l’API le dit', () => {
    // Cas d'un autre utilisateur « Pas intéressé » : il suit le webtoon sans compter dans readersCount
    expect(modifiable(afficher(webtoon({ readersCount: 0, canEdit: false })))).toEqual(RIEN)
  })

  it('un webtoon que l’API dit modifiable propose de tout modifier', () => {
    expect(modifiable(afficher(webtoon({ canEdit: true })))).toEqual(TOUT)
  })

  it('noter le webtoon dans la fenêtre ne le rend pas modifiable', async () => {
    const vue = afficher(webtoon({ readersCount: 1, userProgress: undefined }))

    await vue.getComponent(WebtoonUserProgressForm).vm.$emit('update:progress', { rate: 8 })

    expect(modifiable(vue)).toEqual(RIEN)
  })

  it('à la création d’un webtoon, tout est modifiable', () => {
    // Aucun titre facultatif n'existe encore : seul l'ajout est proposé
    // Rien à supprimer non plus
    expect(modifiable(afficher(null))).toEqual({
      ...TOUT,
      modificationOuSuppression: false,
      suppression: false,
    })
  })

  it('le suivi d’un webtoon non modifiable est enregistré sans modifier le webtoon', async () => {
    const vue = afficher(webtoon({ publish: true }))

    await enregistrerLeSuivi(vue)

    expect(saveProgress).toHaveBeenCalledWith(1, expect.anything())
    expect(api.patch).not.toHaveBeenCalled()
    expect(vue.text()).not.toContain('Une erreur est survenue')
  })

  it('le suivi d’un webtoon modifiable enregistre aussi le webtoon', async () => {
    const vue = afficher(webtoon({ canEdit: true }))

    await enregistrerLeSuivi(vue)

    // Égalité exacte : la publication n'est jamais envoyée depuis la fenêtre
    expect(api.patch).toHaveBeenCalledWith('/webtoons/1', {
      title: { title: 'Solo' },
      status: 'ongoing',
    })
  })

  it('un modérateur qui peut modifier le webtoon l’enregistre sans sa publication', async () => {
    const vue = afficher(webtoon({ canEdit: true, publish: true }), CREATEUR, ['ROLE_MODO'])

    await enregistrerLeSuivi(vue)

    expect(api.patch).toHaveBeenCalledWith('/webtoons/1', {
      title: { title: 'Solo' },
      status: 'ongoing',
    })
  })

  it('un modérateur crée un webtoon sans envoyer de publication : il est créé dépublié', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: webtoon({ id: 5 }) })
    const vue = afficher(null, CREATEUR, ['ROLE_MODO'])

    await vue.find('#webtoon-title').setValue('Nouveau')
    await vi.advanceTimersByTimeAsync(500)
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/webtoons', {
      title: { title: 'Nouveau' },
      status: 'ongoing',
    })
  })

  it('un lecteur qui n’est pas le créateur ne modifie rien, et son suivi est enregistré seul', async () => {
    const vue = afficher(webtoon({ publish: true }), AUTRE)

    expect(modifiable(vue)).toEqual(RIEN)
    expect(interrupteur(vue, 'Publier au catalogue')).toBe(false)

    await enregistrerLeSuivi(vue)
    expect(saveProgress).toHaveBeenCalledWith(1, expect.anything())
    expect(api.patch).not.toHaveBeenCalled()
  })

  it.each([
    ['un modérateur qui n’en est pas le créateur', AUTRE, 'ROLE_MODO'],
    ['un modérateur qui en est le créateur', CREATEUR, 'ROLE_MODO'],
    ['un administrateur', AUTRE, 'ROLE_ADMIN'],
  ])(
    '%s ne modifie rien d’un webtoon publié dans la fenêtre, pas même sa publication',
    async (_cas, utilisateur, role) => {
      const vue = afficher(webtoon({ publish: true }), utilisateur, [role])

      expect(modifiable(vue)).toEqual(RIEN)
      expect(vue.text()).not.toContain('Publier au catalogue')

      await enregistrerLeSuivi(vue)
      expect(saveProgress).toHaveBeenCalledWith(1, expect.anything())
      expect(api.patch).not.toHaveBeenCalled()
    },
  )

  it('un modérateur ne voit la ligne « Série terminée » d’un webtoon non modifiable que si la série est terminée', () => {
    expect(afficher(webtoon({}), AUTRE, ['ROLE_MODO']).text()).not.toContain('Série terminée')

    const terminee = afficher(webtoon({ status: 'completed' }), AUTRE, ['ROLE_MODO'])
    expect(terminee.text()).toContain('Série terminée')
    expect(interrupteur(terminee, 'Série terminée')).toBe(false)
  })
})

describe('WebtoonModal (couverture bloquée à la demande d’un ayant droit)', () => {
  const bloque = () => webtoon({ canEdit: true, coverBlockedAt: '2026-12-01T10:00:00+00:00' })

  it('le créateur modifie le webtoon, mais ne peut ni envoyer de couverture ni le supprimer', () => {
    const vue = afficher(bloque())

    expect(vue.text()).toContain('Couverture retirée le 01/12/2026')
    expect(vue.find('input[type="file"]').exists()).toBe(false)
    expect(modifiable(vue)).toEqual({ ...TOUT, suppression: false })
  })

  it.each([
    ['un modérateur', 'ROLE_MODO', false],
    ['un administrateur', 'ROLE_ADMIN', true],
  ])('le créateur est %s (%s) : suppression proposée, %s', (_, role, attendu) => {
    expect(modifiable(afficher(bloque(), CREATEUR, [role])).suppression).toBe(attendu)
  })

  it('une couverture bloquée pendant que la fenêtre est ouverte remplace l’envoi par le message', async () => {
    const vue = afficher(webtoon({ canEdit: true }))
    expect(vue.find('input[type="file"]').exists()).toBe(true)

    await vue.setProps({ webtoon: bloque() })

    expect(vue.text()).toContain('Couverture retirée le 01/12/2026')
    expect(vue.find('input[type="file"]').exists()).toBe(false)
  })

  it('un envoi refusé parce que la couverture vient d’être bloquée en donne la raison, et oublie l’image choisie', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:apercu' })
    const raison = 'La couverture de ce webtoon a été retirée à la demande d’un ayant droit.'
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 422,
        data: { violations: [{ propertyPath: 'file', message: raison }] },
      } as AxiosResponse),
    )
    const vue = afficher(webtoon({ canEdit: true }))
    const champ = vue.get('input[type="file"]')
    Object.defineProperty(champ.element, 'files', {
      value: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })],
    })

    await champ.trigger('change')
    await flushPromises()

    expect(vue.get('.error-alert').text()).toBe(raison)
    expect(vue.find('img[src="blob:apercu"]').exists()).toBe(false)
    vi.unstubAllGlobals()
  })
})

describe('WebtoonModal (bouton « Administrer le webtoon »)', () => {
  it.each(['ROLE_MODO', 'ROLE_ADMIN'])('est proposé à un %s', (role) => {
    expect(boutonAdministrer(afficher(webtoon({}), AUTRE, [role]))).toBeDefined()
  })

  it('n’est pas proposé à un lecteur, même créateur d’un webtoon qu’il peut supprimer', () => {
    const vue = afficher(webtoon({ canEdit: true }))

    expect(boutonAdministrer(vue)).toBeUndefined()
    expect(vue.text()).toContain('Supprimer le webtoon')
  })

  it('ne dépend pas du bouton « Supprimer le webtoon »', () => {
    const seul = afficher(webtoon({ publish: true }), AUTRE, ['ROLE_MODO'])
    expect(boutonAdministrer(seul)).toBeDefined()
    expect(seul.text()).not.toContain('Supprimer le webtoon')

    const lesDeux = afficher(webtoon({ canEdit: true }), CREATEUR, ['ROLE_MODO'])
    expect(boutonAdministrer(lesDeux)).toBeDefined()
    expect(lesDeux.text()).toContain('Supprimer le webtoon')
  })

  it('apparaît dès que le webtoon en création est enregistré, sans fermer la fenêtre', async () => {
    const vue = afficher(null, CREATEUR, ['ROLE_MODO'])
    expect(boutonAdministrer(vue)).toBeUndefined()

    // La page rend à la fenêtre le webtoon créé
    await vue.setProps({ webtoon: webtoon({ id: 5, canEdit: true }) })

    expect(boutonAdministrer(vue)).toBeDefined()
  })

  it('ouvre la fiche du webtoon dans l’administration', async () => {
    const vue = afficher(webtoon({}), AUTRE, ['ROLE_MODO'])

    await boutonAdministrer(vue)!.trigger('click')
    await flushPromises()

    expect(router.push).toHaveBeenCalledWith({ name: 'admin-webtoon-detail', params: { id: 1 } })
    // La recherche du bandeau n'est pas démontée par la navigation : seule la fenêtre peut demander sa fermeture
    expect(vue.emitted('close')).toHaveLength(1)
  })

  it('reste ouverte si la navigation vers l’administration est refusée', async () => {
    router.push.mockResolvedValue(await echecDeNavigation(true))
    const vue = afficher(webtoon({}), AUTRE, ['ROLE_MODO'])

    await boutonAdministrer(vue)!.trigger('click')
    await flushPromises()

    expect(router.push).toHaveBeenCalledTimes(1)
    expect(vue.emitted('close')).toBeUndefined()
  })

  it('se ferme quand la fiche de ce webtoon est déjà affichée', async () => {
    router.push.mockResolvedValue(await echecDeNavigation(false))
    const vue = afficher(webtoon({}), AUTRE, ['ROLE_MODO'])

    await boutonAdministrer(vue)!.trigger('click')
    await flushPromises()

    expect(vue.emitted('close')).toHaveLength(1)
  })

  it('enregistre aussitôt un changement en attente avant d’ouvrir l’administration', async () => {
    const vue = afficher(webtoon({}), AUTRE, ['ROLE_MODO'])

    vue.getComponent(WebtoonUserProgressForm).vm.$emit('change')
    await boutonAdministrer(vue)!.trigger('click')
    await flushPromises()

    expect(saveProgress).toHaveBeenCalledTimes(1)
    expect(router.push).toHaveBeenCalledTimes(1)
    expect(vi.mocked(saveProgress).mock.invocationCallOrder[0]).toBeLessThan(
      router.push.mock.invocationCallOrder[0]!,
    )

    // Le délai de la sauvegarde automatique est annulé : pas de second enregistrement
    await vi.advanceTimersByTimeAsync(500)
    expect(saveProgress).toHaveBeenCalledTimes(1)
  })

  it('attend la fin d’un enregistrement déjà parti avant d’ouvrir l’administration', async () => {
    let terminer: () => void = () => {}
    vi.mocked(saveProgress).mockReturnValue(new Promise<void>((resolve) => (terminer = resolve)))
    const vue = afficher(webtoon({}), AUTRE, ['ROLE_MODO'])

    vue.getComponent(WebtoonUserProgressForm).vm.$emit('change')
    await vi.advanceTimersByTimeAsync(500)
    await boutonAdministrer(vue)!.trigger('click')
    await flushPromises()
    expect(router.push).not.toHaveBeenCalled()

    terminer()
    await flushPromises()
    expect(router.push).toHaveBeenCalledTimes(1)
  })

  it('attend aussi l’enregistrement qui suit celui en cours', async () => {
    const terminer: (() => void)[] = []
    vi.mocked(saveProgress).mockImplementation(
      () => new Promise<void>((resolve) => terminer.push(resolve)),
    )
    const vue = afficher(webtoon({}), AUTRE, ['ROLE_MODO'])

    await enregistrerLeSuivi(vue)
    await enregistrerLeSuivi(vue)
    await boutonAdministrer(vue)!.trigger('click')
    terminer[0]!()
    await flushPromises()
    expect(saveProgress).toHaveBeenCalledTimes(2)
    expect(router.push).not.toHaveBeenCalled()

    terminer[1]!()
    await flushPromises()
    expect(router.push).toHaveBeenCalledTimes(1)
  })

  it('reste sur la fenêtre, avec le message, si l’enregistrement en attente échoue', async () => {
    vi.mocked(saveProgress).mockRejectedValue({ isAxiosError: true, response: { status: 500 } })
    const vue = afficher(webtoon({}), AUTRE, ['ROLE_MODO'])

    vue.getComponent(WebtoonUserProgressForm).vm.$emit('change')
    await boutonAdministrer(vue)!.trigger('click')
    await flushPromises()

    expect(router.push).not.toHaveBeenCalled()
    expect(vue.emitted('close')).toBeUndefined()
    expect(vue.text()).toContain('Une erreur est survenue lors de la sauvegarde.')

    // L'échec est affiché : un nouveau clic, sans changement en attente, ouvre l'administration
    await boutonAdministrer(vue)!.trigger('click')
    await flushPromises()
    expect(router.push).toHaveBeenCalledTimes(1)
  })
})

describe('WebtoonModal (email non validé : les commandes de modification mènent au profil)', () => {
  const PROFIL = { name: 'profile', query: { raison: 'email-a-valider' } }
  const sansEmailValide = () => afficher(webtoon({ canEdit: true }), CREATEUR, ['ROLE_USER'], false)

  function renvoyeAuProfil(vue: Fenetre) {
    expect(router.push).toHaveBeenCalledExactlyOnceWith(PROFIL)
    expect(vue.emitted('close')).toHaveLength(1)
  }

  it('les commandes restent affichées', () => {
    expect(modifiable(sansEmailValide())).toEqual(TOUT)
  })

  it('« Modifier » le titre mène au profil, sans ouvrir le champ', async () => {
    const vue = sansEmailValide()

    await vue.get('.btn-edit-title').trigger('click')

    renvoyeAuProfil(vue)
    expect(vue.find('#webtoon-title').exists()).toBe(false)
  })

  it('ajouter, éditer ou supprimer un titre alternatif mène au profil, sans rien envoyer', async () => {
    for (const selecteur of ['.clickable-placeholder', '[title="Éditer"]', '.btn-delete-chip']) {
      vi.mocked(router.push).mockClear()
      const vue = sansEmailValide()

      await vue.get(selecteur).trigger('click')

      renvoyeAuProfil(vue)
      expect(vue.find('.chip-input').exists()).toBe(false)
      expect(vue.text()).toContain('Solo alternatif')
    }
    expect(api.post).not.toHaveBeenCalled()
    expect(api.patch).not.toHaveBeenCalled()
  })

  it('l’interrupteur « Série terminée » mène au profil, sans changer le statut', async () => {
    const vue = sansEmailValide()
    const caseACocher = vue.get('label.switch input')

    await caseACocher.trigger('click')
    await vi.advanceTimersByTimeAsync(500)
    await flushPromises()

    renvoyeAuProfil(vue)
    expect((caseACocher.element as HTMLInputElement).checked).toBe(false)
    expect(api.patch).not.toHaveBeenCalled()
  })

  it('la couverture mène au profil, sans ouvrir le choix du fichier', async () => {
    const vue = sansEmailValide()
    const choix = vi.spyOn(HTMLInputElement.prototype, 'click')

    await vue.get('.image-container').trigger('click')

    renvoyeAuProfil(vue)
    expect(choix).not.toHaveBeenCalled()
    choix.mockRestore()
  })

  it('« Supprimer le webtoon » mène au profil, sans demander de confirmation ni supprimer', async () => {
    const vue = sansEmailValide()

    vue.getComponent(WebtoonUserProgressForm).vm.$emit('delete')
    await flushPromises()

    renvoyeAuProfil(vue)
    expect(confirmer).not.toHaveBeenCalled()
  })

  it('« Supprimer le webtoon » dit ce qui sera effacé, et garde la fenêtre ouverte si on y renonce', async () => {
    vi.mocked(confirmer).mockResolvedValue(false)
    const vue = afficher(webtoon({ canEdit: true }))

    vue.getComponent(WebtoonUserProgressForm).vm.$emit('delete')
    await flushPromises()

    expect(confirmer).toHaveBeenCalledExactlyOnceWith({
      question:
        'Voulez-vous vraiment supprimer ce webtoon ? Il sera effacé définitivement, avec sa couverture et votre suivi.',
      bouton: 'Supprimer le webtoon',
    })
    expect(api.delete).not.toHaveBeenCalled()
    expect(vue.emitted('close')).toBeUndefined()
  })

  it('le suivi se change sans email validé : il est enregistré sans modifier le webtoon, sans erreur', async () => {
    vi.mocked(saveProgress).mockResolvedValue(undefined)
    const vue = sansEmailValide()
    useWebtoonsStore().ajouter(webtoon({ userProgress: undefined }))

    await enregistrerLeSuivi(vue)

    expect(saveProgress).toHaveBeenCalledOnce()
    expect(api.patch).not.toHaveBeenCalled()
    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(useWebtoonsStore().lire(1)?.userProgress).toMatchObject({ id: 3 })
    expect(router.push).not.toHaveBeenCalled()
  })

  it('avec un email validé, « Modifier » ouvre le champ du titre, sans quitter la fenêtre', async () => {
    const vue = afficher(webtoon({ canEdit: true }))

    await vue.get('.btn-edit-title').trigger('click')

    expect(vue.find('#webtoon-title').exists()).toBe(true)
    expect(router.push).not.toHaveBeenCalled()
    expect(vue.emitted('close')).toBeUndefined()
  })

  it('un webtoon non modifiable reste sans commande de modification, email validé ou non', () => {
    expect(
      modifiable(afficher(webtoon({ publish: true }), CREATEUR, ['ROLE_USER'], false)),
    ).toEqual(RIEN)
  })
})
