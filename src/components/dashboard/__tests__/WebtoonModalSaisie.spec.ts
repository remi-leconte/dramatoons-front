import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { computed, defineComponent, h, ref } from 'vue'
import api from '@/services/api'
import { confirmer } from '@/services/confirmation'
import { useAuthStore } from '@/stores/auth'
import { useWebtoonsStore } from '@/stores/webtoons'
import WebtoonModal from '@/components/dashboard/WebtoonModal.vue'
import WebtoonCoverUploader from '@/components/modal/WebtoonCoverUploader.vue'
import type { Webtoon } from '@/types'

type AppelApi = (...args: unknown[]) => Promise<unknown>

// Les tests ne contactent jamais l'API
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn<() => void>() }) }))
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

const CREATEUR = 7
const TITRE_OBLIGATOIRE = 'Le titre est obligatoire.'

function webtoon(champs: Partial<Webtoon> = {}): Webtoon {
  return {
    id: 1,
    title: { '@id': '/webtoon_titles/10', id: 10, title: 'Solo' },
    secondaryTitles: [],
    status: 'ongoing',
    publish: false,
    canEdit: true,
    creator: { id: CREATEUR },
    userProgress: { id: 3, state: 'reading', bookmark: 5, rate: 8 },
    ...champs,
  } as Webtoon
}

// Comme la page : la fenêtre affiche l'exemplaire du store
function afficher(contenu: Webtoon | null, utilisateur = CREATEUR) {
  useAuthStore().setUser({
    id: utilisateur,
    login: 'lecteur',
    roles: ['ROLE_USER'],
    verified: true,
  })
  const webtoons = useWebtoonsStore()
  const affiche = ref<number>()
  const recevoir = (recu: Webtoon) => {
    webtoons.ajouter(recu)
    affiche.value = recu.id
  }
  if (contenu) recevoir(contenu)
  const lu = computed(() => (affiche.value === undefined ? null : webtoons.lire(affiche.value)))
  const page = mount(
    defineComponent(() => () => h(WebtoonModal, { webtoon: lu.value, onCreated: recevoir })),
  )
  return page.getComponent(WebtoonModal)
}
type Fenetre = ReturnType<typeof afficher>

function retenir() {
  let repondre: (data: unknown) => void = () => {}
  let echouer: () => void = () => {}
  const promesse = new Promise<unknown>((resolve, reject) => {
    repondre = (data) => resolve({ data })
    echouer = () => reject({ isAxiosError: true, response: { status: 500 } })
  })
  return { promesse, repondre, echouer }
}

const appels = (methode: 'post' | 'patch' | 'delete', adresse: string) => {
  const espion = vi.mocked(api[methode])
  return espion.mock.calls.filter(([url]) => url === adresse)
}

async function pause() {
  await vi.advanceTimersByTimeAsync(500)
  await flushPromises()
}

const champTitre = (vue: Fenetre) => vue.get<HTMLInputElement>('#webtoon-title')
const chapitre = (vue: Fenetre) => vue.get<HTMLInputElement>('#progress-bookmark')

async function taperUnTitreAlternatif(vue: Fenetre, titre: string) {
  await vue.get('.clickable-placeholder').trigger('click')
  await vue.get('.chip-input').setValue(titre)
}

async function ajouterUnTitreAlternatif(vue: Fenetre, titre: string) {
  await taperUnTitreAlternatif(vue, titre)
  await vue.get('.chip-input').trigger('keyup.enter')
}

async function choisirUneCouverture(vue: Fenetre, nom = 'a.jpg') {
  const fichier = new File(['x'], nom, { type: 'image/jpeg' })
  const champ = vue.getComponent(WebtoonCoverUploader).get('input[type="file"]')
  Object.defineProperty(champ.element, 'files', { value: [fichier], configurable: true })
  await champ.trigger('change')
  return fichier
}

const couverturesEnvoyees = () =>
  appels('post', '/webtoons/1/cover').map(([, corps]) => {
    const fichier = (corps as FormData).get('file') as File
    return fichier.name
  })

// Réponses de l'API à une création ; celles données remplacent les réponses immédiates
function repondreAuxCreations(retenues: Record<string, Promise<unknown>> = {}) {
  let titres = 20
  vi.mocked(api.post).mockImplementation((adresse, corps) => {
    const url = adresse as string
    if (retenues[url]) return retenues[url]
    if (url === '/webtoon_titles') {
      titres += 1
      return Promise.resolve({ data: { id: titres, title: (corps as { title: string }).title } })
    }
    if (url.endsWith('/cover')) return Promise.resolve({ data: { image: 'recue.jpg' } })
    if (url === '/webtoon_users') return Promise.resolve({ data: { id: 30 } })
    return Promise.resolve({ data: cree() })
  })
}
const cree = () => webtoon({ userProgress: undefined })

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  setActivePinia(createPinia())
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:apercu' }))
  vi.mocked(api.get).mockImplementation(() => Promise.resolve({ data: webtoon() }))
  vi.mocked(api.patch).mockResolvedValue({ data: {} })
  vi.mocked(api.delete).mockResolvedValue({ data: '' })
  repondreAuxCreations()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('WebtoonModal (saisie pendant un enregistrement)', () => {
  it('à la création, garde le titre tapé et ne crée qu’un webtoon, même après une autre pause', async () => {
    const creation = retenir()
    repondreAuxCreations({ '/webtoons': creation.promesse })
    const vue = afficher(null)

    await champTitre(vue).setValue('So')
    await pause()
    await champTitre(vue).setValue('Solo Lev')
    await pause()
    await champTitre(vue).setValue('Solo Leveling')
    await pause()
    creation.repondre(cree())
    await flushPromises()

    expect(champTitre(vue).element.value).toBe('Solo Leveling')
    expect(appels('post', '/webtoons')).toHaveLength(1)
    // Avec l'identifiant reçu : sans lui, l'API ajouterait un nouveau titre
    expect(appels('patch', '/webtoons/1')).toEqual([
      [
        '/webtoons/1',
        {
          title: { '@id': '/webtoon_titles/10', id: 10, title: 'Solo Leveling' },
          status: 'ongoing',
        },
      ],
    ])
  })

  it('à la création, le champ du titre reste ouvert si le lecteur reprend sa frappe après Entrée', async () => {
    const creation = retenir()
    repondreAuxCreations({ '/webtoons': creation.promesse })
    const vue = afficher(null)

    await champTitre(vue).setValue('Solo')
    await champTitre(vue).trigger('keyup.enter')
    await pause()
    await champTitre(vue).setValue('Solo Lev')
    creation.repondre(cree())
    await flushPromises()

    expect(champTitre(vue).element.value).toBe('Solo Lev')
  })

  it('sur un webtoon existant, garde le titre tapé et l’enregistre après l’enregistrement en cours', async () => {
    const enCours = retenir()
    vi.mocked(api.patch).mockImplementation((adresse) =>
      adresse === '/webtoons/1' && appels('patch', '/webtoons/1').length === 1
        ? enCours.promesse
        : Promise.resolve({ data: {} }),
    )
    const vue = afficher(webtoon())

    await vue.get('.btn-edit-title').trigger('click')
    await champTitre(vue).setValue('Solo Lev')
    await pause()
    await champTitre(vue).setValue('Solo Leveling')
    await pause()
    expect(appels('patch', '/webtoons/1')).toHaveLength(1)

    enCours.repondre({})
    await flushPromises()

    expect(champTitre(vue).element.value).toBe('Solo Leveling')
    const envois = appels('patch', '/webtoons/1').map(
      ([, corps]) => (corps as Pick<Webtoon, 'title'>).title.title,
    )
    expect(envois).toEqual(['Solo Lev', 'Solo Leveling'])
  })

  it('garde le chapitre, la note, l’état, « Série terminée » et le titre alternatif saisis pendant l’enregistrement', async () => {
    const relecture = retenir()
    vi.mocked(api.get).mockReturnValueOnce(relecture.promesse as never)
    const vue = afficher(webtoon())

    await chapitre(vue).setValue(6)
    await pause()
    await chapitre(vue).setValue(7)
    await vue.get('#progress-rate').setValue(9)
    await vue.get('.pill-pause').trigger('click')
    await vue.get('label.switch input').trigger('change')
    await taperUnTitreAlternatif(vue, 'Na honja')
    relecture.repondre(webtoon({ readersCount: 4 }))
    await flushPromises()

    expect(chapitre(vue).element.value).toBe('7')
    expect(vue.get('.rating-display').text()).toBe('9.0')
    expect(vue.get('.pill-pause').classes()).toContain('active')
    expect(vue.get<HTMLInputElement>('label.switch input').element.checked).toBe(true)
    expect(vue.get<HTMLInputElement>('.chip-input').element.value).toBe('Na honja')
    // Ce que l'API calcule est bien repris
    expect(vue.text()).toContain('Lecteurs : 4')

    await pause()
    expect(appels('patch', '/webtoon_users/3').slice(-1)[0]?.[1]).toEqual({
      state: 'pause',
      rate: 9,
      bookmark: 7,
    })
    expect(appels('patch', '/webtoons/1').slice(-1)[0]?.[1]).toMatchObject({ status: 'completed' })
  })

  it('un suivi créé avec le webtoon puis changé est modifié, pas créé deux fois', async () => {
    const suivi = retenir()
    repondreAuxCreations({ '/webtoon_users': suivi.promesse })
    const vue = afficher(null)

    await champTitre(vue).setValue('Solo')
    await chapitre(vue).setValue(5)
    await pause()
    await chapitre(vue).setValue(6)
    await pause()
    suivi.repondre({ id: 30 })
    await flushPromises()

    expect(chapitre(vue).element.value).toBe('6')
    expect(appels('post', '/webtoon_users')).toHaveLength(1)
    expect(appels('patch', '/webtoon_users/30')[0]?.[1]).toMatchObject({ bookmark: 6 })
  })

  it('pendant la création, les boutons du titre alternatif et de la couverture sont grisés, puis se réactivent', async () => {
    const creation = retenir()
    repondreAuxCreations({ '/webtoons': creation.promesse })
    const vue = afficher(null)
    const choixDuFichier = vi.spyOn(HTMLInputElement.prototype, 'click')

    await ajouterUnTitreAlternatif(vue, 'Déjà ajouté')
    await champTitre(vue).setValue('Solo')
    await pause()
    await taperUnTitreAlternatif(vue, 'Na honja')
    const ajouter = () => vue.get<HTMLButtonElement>('[title="Ajouter"]')
    const supprimer = () => vue.get<HTMLButtonElement>('.btn-delete-chip')
    expect(ajouter().element.disabled).toBe(true)
    expect(supprimer().element.disabled).toBe(true)
    expect(vue.get('.image-container').classes()).toContain('is-disabled')

    await vue.get('.chip-input').trigger('keyup.enter')
    await vue.get('.image-container').trigger('click')
    expect(vue.get<HTMLInputElement>('.chip-input').element.value).toBe('Na honja')
    expect(choixDuFichier).not.toHaveBeenCalled()

    creation.repondre(cree())
    await flushPromises()
    expect(appels('post', '/webtoon_titles')).toHaveLength(1)
    expect(vue.get<HTMLInputElement>('.chip-input').element.value).toBe('Na honja')
    expect(ajouter().element.disabled).toBe(false)
    expect(supprimer().element.disabled).toBe(false)
    expect(vue.get('.image-container').classes()).not.toContain('is-disabled')

    await vue.get('.image-container').trigger('click')
    expect(choixDuFichier).toHaveBeenCalledTimes(1)
    await ajouter().trigger('click')
    await flushPromises()
    expect(appels('post', '/webtoon_titles').slice(-1)).toEqual([
      ['/webtoon_titles', { title: 'Na honja', webtoon: '/webtoons/1' }],
    ])
    choixDuFichier.mockRestore()
  })

  it('après une création en échec, rien ne repart sans un nouveau changement', async () => {
    const creation = retenir()
    repondreAuxCreations({ '/webtoons': creation.promesse })
    const vue = afficher(null)

    await champTitre(vue).setValue('So')
    await pause()
    await champTitre(vue).setValue('Solo')
    await pause()
    await champTitre(vue).setValue('Solo Leveling')
    creation.echouer()
    await flushPromises()
    await pause()

    expect(api.post).toHaveBeenCalledTimes(1)
    expect(champTitre(vue).element.value).toBe('Solo Leveling')
    expect(vue.get('.error-alert').text()).toBe('Une erreur est survenue lors de la sauvegarde.')

    repondreAuxCreations()
    await champTitre(vue).setValue('Solo Leveling !')
    await pause()
    expect(appels('post', '/webtoons')).toHaveLength(2)
  })
})

describe('WebtoonModal (création dont une partie échoue)', () => {
  it('ajouter ensuite une couverture ou un titre alternatif ne relance pas la création', async () => {
    const couverture = retenir()
    repondreAuxCreations({ '/webtoons/1/cover': couverture.promesse })
    const vue = afficher(null)

    await choisirUneCouverture(vue)
    await champTitre(vue).setValue('Solo')
    await pause()
    couverture.echouer()
    await flushPromises()
    await choisirUneCouverture(vue, 'autre.jpg')
    await ajouterUnTitreAlternatif(vue, 'Na honja')
    await pause()

    expect(appels('post', '/webtoons')).toHaveLength(1)
    expect(vue.get('.error-alert').text()).toBe('Une erreur est survenue lors de la sauvegarde.')
  })
})

describe('WebtoonModal (webtoon existant : envois directs et retour de la page)', () => {
  const ERREUR_AJOUT = "Erreur lors de l'ajout du titre secondaire."

  // Laisse le message d'un ajout de titre alternatif refusé, avec le titre dans son champ
  async function afficherUneErreur(vue: Fenetre) {
    vi.mocked(api.post).mockRejectedValueOnce({ isAxiosError: true, response: { status: 500 } })
    await ajouterUnTitreAlternatif(vue, 'Na honja')
    await flushPromises()
    expect(vue.get('.error-alert').text()).toBe(ERREUR_AJOUT)
  }

  it('un titre alternatif validé part aussitôt, même pendant un enregistrement, et efface l’erreur précédente', async () => {
    const relecture = retenir()
    vi.mocked(api.get).mockReturnValueOnce(relecture.promesse as never)
    const vue = afficher(webtoon())
    await chapitre(vue).setValue(6)
    await pause()
    await afficherUneErreur(vue)

    const ajout = retenir()
    vi.mocked(api.post).mockReturnValueOnce(ajout.promesse as never)
    await vue.get('.chip-input').trigger('keyup.enter')
    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(api.post).toHaveBeenLastCalledWith('/webtoon_titles', {
      title: 'Na honja',
      webtoon: '/webtoons/1',
    })

    ajout.repondre({ id: 21, title: 'Na honja' })
    await flushPromises()
    relecture.repondre(webtoon())
    await flushPromises()

    expect(vue.find('.chip-input').exists()).toBe(false)
    expect(vue.text()).toContain('Na honja')
  })

  it('pendant l’envoi d’un titre alternatif, son bouton est grisé et la frappe suivante est gardée', async () => {
    const premier = retenir()
    const vue = afficher(webtoon())
    vi.mocked(api.post).mockReturnValueOnce(premier.promesse as never)

    await ajouterUnTitreAlternatif(vue, 'Un')
    await vue.get('.chip-input').setValue('Deux')
    await vue.get('.chip-input').trigger('keyup.enter')
    expect(vue.get<HTMLButtonElement>('[title="Ajouter"]').element.disabled).toBe(true)
    premier.repondre({ id: 40, title: 'Un' })
    await flushPromises()

    expect(appels('post', '/webtoon_titles')).toHaveLength(1)
    expect(vue.get<HTMLInputElement>('.chip-input').element.value).toBe('Deux')
    expect(vue.get<HTMLButtonElement>('[title="Ajouter"]').element.disabled).toBe(false)
  })

  it('une couverture part aussitôt et efface l’erreur précédente', async () => {
    const vue = afficher(webtoon())
    await afficherUneErreur(vue)

    await choisirUneCouverture(vue)

    expect(couverturesEnvoyees()).toEqual(['a.jpg'])
    expect(vue.find('.error-alert').exists()).toBe(false)
  })

  it('modifier ou supprimer un titre alternatif efface l’erreur précédente', async () => {
    const vue = afficher(webtoon({ secondaryTitles: [{ id: 20, title: 'Alternatif' }] }))
    vi.mocked(api.patch).mockResolvedValue({ data: { id: 20, title: 'Corrigé' } })
    await afficherUneErreur(vue)

    await vue.get('[title="Éditer"]').trigger('click')
    await vue.get('.chip-input').setValue('Corrigé')
    await vue.get('.chip-input').trigger('keyup.enter')
    await flushPromises()
    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(vue.text()).toContain('Corrigé')

    vi.mocked(api.post).mockRejectedValueOnce({ isAxiosError: true, response: { status: 500 } })
    await vue.get('.chip-input').trigger('keyup.enter')
    await flushPromises()
    expect(vue.get('.error-alert').text()).toBe(ERREUR_AJOUT)

    await vue.get('.btn-delete-chip').trigger('click')
    await flushPromises()
    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(vue.text()).not.toContain('Corrigé')
  })

  it('la fin de la correction d’un titre alternatif ne ferme pas la correction d’un autre', async () => {
    const correction = retenir()
    vi.mocked(api.patch).mockReturnValueOnce(correction.promesse as never)
    const vue = afficher(
      webtoon({
        secondaryTitles: [
          { id: 20, title: 'Un' },
          { id: 21, title: 'Deux' },
        ],
      }),
    )

    await vue.get('[title="Éditer"]').trigger('click')
    await vue.get('.chip-input').setValue('Un corrigé')
    await vue.get('.chip-input').trigger('keyup.enter')
    await vue.get('[title="Éditer"]').trigger('click')
    await vue.get('.chip-input').setValue('Deux corr')
    correction.repondre({ id: 20, title: 'Un corrigé' })
    await flushPromises()

    expect(vue.text()).toContain('Un corrigé')
    expect(vue.get<HTMLInputElement>('.chip-input').element.value).toBe('Deux corr')
  })

  it('deux titres alternatifs supprimés coup sur coup : le troisième reste affiché', async () => {
    const suppressions = [retenir(), retenir()]
    for (const { promesse } of suppressions)
      vi.mocked(api.delete).mockReturnValueOnce(promesse as never)
    const vue = afficher(
      webtoon({
        secondaryTitles: [
          { id: 20, title: 'Un' },
          { id: 21, title: 'Deux' },
          { id: 22, title: 'Trois' },
        ],
      }),
    )

    const croix = vue.findAll('.btn-delete-chip')
    await croix[0]!.trigger('click')
    await croix[1]!.trigger('click')
    for (const { repondre } of suppressions) {
      repondre('')
      await flushPromises()
    }

    const affiches = vue.findAll('.secondary-title-chip > span:not(.clickable-placeholder)')
    expect(affiches.map((titre) => titre.text())).toEqual(['Trois'])
  })

  it('un autre webtoon remplace tout le contenu de la fenêtre', async () => {
    useAuthStore().setUser({ id: CREATEUR, login: 'lecteur', roles: ['ROLE_USER'], verified: true })
    const vue = mount(WebtoonModal, { props: { webtoon: webtoon() } })
    await afficherUneErreur(vue)

    await vue.setProps({
      webtoon: webtoon({
        id: 2,
        title: { id: 11, title: 'Autre' },
        userProgress: { id: 4, state: 'pause', bookmark: 40 },
      }),
    })

    expect(vue.get('h2').text()).toBe('Autre')
    expect(chapitre(vue).element.value).toBe('40')
    expect(vue.find('.chip-input').exists()).toBe(false)
    expect(vue.find('.error-alert').exists()).toBe(false)

    await chapitre(vue).setValue(41)
    await pause()
    expect(appels('patch', '/webtoon_users/4')).toHaveLength(1)
    expect(appels('patch', '/webtoons/2')).toHaveLength(1)
    expect(appels('patch', '/webtoons/1')).toHaveLength(0)
  })

  it('la page ne reçoit que des copies : une saisie ne change pas ce qu’elle a reçu', async () => {
    const vue = afficher(null)
    await champTitre(vue).setValue('Solo')
    await chapitre(vue).setValue(5)
    await pause()
    const [cree] = vue.emitted('created')![0] as [Webtoon]

    await ajouterUnTitreAlternatif(vue, 'Na honja')
    await flushPromises()
    const enregistre = useWebtoonsStore().lire(1)!
    expect(enregistre.secondaryTitles).toHaveLength(1)

    await champTitre(vue).setValue('Solo Leveling')
    await chapitre(vue).setValue(6)

    for (const recu of [cree, enregistre]) {
      expect(recu.title.title).toBe('Solo')
      expect(recu.userProgress?.bookmark).toBe(5)
    }
    expect(cree.secondaryTitles).toEqual([])
  })
})

describe('WebtoonModal (création sans titre)', () => {
  it('ajouter un titre alternatif affiche que le titre est obligatoire, puis il est enregistré avec le titre', async () => {
    const vue = afficher(null)

    await ajouterUnTitreAlternatif(vue, 'Na honja')
    await pause()

    expect(vue.get('.error-alert').text()).toBe(TITRE_OBLIGATOIRE)
    expect(vue.text()).toContain('Na honja')
    expect(api.post).not.toHaveBeenCalled()

    await champTitre(vue).setValue('Solo')
    await pause()

    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(vue.text()).toContain('Na honja')
    expect(appels('post', '/webtoon_titles')).toEqual([
      ['/webtoon_titles', { title: 'Na honja', webtoon: '/webtoons/1' }],
    ])
  })

  it('un titre alternatif retiré avant le titre n’est pas enregistré, les autres le sont', async () => {
    const vue = afficher(null)

    await ajouterUnTitreAlternatif(vue, 'Un')
    await ajouterUnTitreAlternatif(vue, 'Deux')
    await vue.get('.btn-delete-chip').trigger('click')
    expect(vue.findAll('.btn-delete-chip')).toHaveLength(1)
    expect(vue.text()).toContain('Deux')

    await champTitre(vue).setValue('Solo')
    await pause()

    expect(api.delete).not.toHaveBeenCalled()
    expect(appels('post', '/webtoon_titles')).toEqual([
      ['/webtoon_titles', { title: 'Deux', webtoon: '/webtoons/1' }],
    ])
  })

  it('choisir une couverture affiche que le titre est obligatoire, puis elle est enregistrée avec le titre', async () => {
    const vue = afficher(null)

    const fichier = await choisirUneCouverture(vue)
    await pause()

    expect(vue.get('.error-alert').text()).toBe(TITRE_OBLIGATOIRE)
    expect(vue.get('.image-container img').attributes('src')).toBe('blob:apercu')
    expect(api.post).not.toHaveBeenCalled()

    await champTitre(vue).setValue('Solo')
    await pause()

    expect(vue.find('.error-alert').exists()).toBe(false)
    expect(vue.get('.image-container img').attributes('src')).toBe('blob:apercu')
    expect(couverturesEnvoyees()).toEqual([fichier.name])
  })
})

describe('WebtoonModal (arrêt du suivi d’un webtoon dépublié)', () => {
  async function retirerLeSuivi(vue: Fenetre) {
    await vue.get('.pill-reading').trigger('click')
    await vue.get('.btn-reset-rate').trigger('click')
    await chapitre(vue).setValue(0)
    await pause()
  }

  it('y renoncer rend le dernier suivi enregistré et laisse la fenêtre ouverte', async () => {
    vi.mocked(confirmer).mockResolvedValue(false)
    vi.mocked(api.get).mockResolvedValue({ data: webtoon({ canEdit: false }) })
    const vue = afficher(webtoon({ canEdit: false }), 99)

    await chapitre(vue).setValue(6)
    await pause()
    await retirerLeSuivi(vue)

    expect(confirmer).toHaveBeenCalledExactlyOnceWith({
      question:
        "Voulez-vous vraiment arrêter de suivre ce webtoon ? Il n'est plus au catalogue : vous n'y aurez plus accès.",
      bouton: 'Arrêter de suivre',
    })
    expect(api.delete).not.toHaveBeenCalled()
    expect(vue.emitted('close')).toBeUndefined()
    expect(chapitre(vue).element.value).toBe('6')
    expect(vue.get('.pill-reading').classes()).toContain('active')
    expect(vue.get('.rating-display').text()).toBe('8.0')
  })

  it('l’accepter ferme la fenêtre, sans autre enregistrement', async () => {
    vi.mocked(confirmer).mockResolvedValue(true)
    const suppression = retenir()
    vi.mocked(api.delete).mockReturnValue(suppression.promesse as never)
    const vue = afficher(webtoon({ canEdit: false }), 99)

    await retirerLeSuivi(vue)
    await chapitre(vue).setValue(9)
    await pause()
    suppression.repondre('')
    await flushPromises()
    await pause()

    expect(useWebtoonsStore().lire(1)).toBeUndefined()
    expect(vue.emitted('close')).toHaveLength(1)
    expect(api.get).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
  })
})

describe('WebtoonModal (saisie du chapitre lu)', () => {
  it('un caractère refusé ne demande aucun enregistrement', async () => {
    const vue = afficher(webtoon())

    await chapitre(vue).setValue('5,')
    await pause()

    expect(chapitre(vue).element.value).toBe('5')
    expect(api.patch).not.toHaveBeenCalled()
  })

  it.each([
    ['12', 12],
    ['', null],
  ])('« %s » est enregistré comme %s', async (saisie, bookmark) => {
    vi.mocked(api.get).mockResolvedValue({ data: webtoon() })
    const vue = afficher(webtoon())

    await chapitre(vue).setValue(saisie)
    await pause()

    expect(chapitre(vue).element.value).toBe(saisie)
    expect(appels('patch', '/webtoon_users/3').map(([, corps]) => corps)).toEqual([
      { state: 'reading', rate: 8, bookmark },
    ])
  })

  it.each([
    ['+1 chapitre', 6],
    ['-1 chapitre', 4],
  ])('le bouton « %s » change le champ et enregistre une seule fois', async (bouton, bookmark) => {
    vi.mocked(api.get).mockResolvedValue({ data: webtoon() })
    const vue = afficher(webtoon())

    await vue.get(`button[title="${bouton}"]`).trigger('click')
    await pause()

    expect(chapitre(vue).element.value).toBe(String(bookmark))
    expect(appels('patch', '/webtoon_users/3').map(([, corps]) => corps)).toEqual([
      { state: 'reading', rate: 8, bookmark },
    ])
  })
})
