import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'
import { AxiosError, CanceledError, type AxiosResponse } from 'axios'
import {
  captureException,
  createTransport,
  flush,
  getClient,
  getCurrentScope,
  setContext,
  setUser,
} from '@sentry/vue'
import type { SessionUser } from '@/types'

interface Evenement {
  environment?: string
  release?: string
  request?: { url?: string; headers?: Record<string, string> }
  user?: Record<string, unknown>
  contexts?: Record<string, Record<string, unknown>>
  extra?: unknown
  fingerprint?: string[]
  message?: string
  breadcrumbs?: unknown
  exception?: { values: { type: string; value: string }[] }
}

const LECTEUR: SessionUser = { id: 7, login: 'lecteur', roles: ['ROLE_USER'], verified: true }

let envois: { type: string; contenu: Evenement; brut: string | Uint8Array }[]
let suivi: typeof import('@/services/suiviErreurs')

function transport(options: Parameters<typeof createTransport>[0]) {
  return createTransport(options, async ({ body }) => {
    const lignes = String(body).split('\n')
    for (let i = 1; i + 1 < lignes.length; i += 2) {
      envois.push({
        type: JSON.parse(lignes[i]!).type,
        contenu: JSON.parse(lignes[i + 1]!),
        brut: body,
      })
    }
    return { statusCode: 200 }
  })
}

async function demarrer(
  config: Partial<Window['APP_CONFIG']> = {},
  app = createApp({ render: () => null }),
) {
  window.APP_CONFIG = {
    apiUrl: 'https://api.test',
    erreursDsn: 'https://cle@erreurs.test/2',
    environnement: 'recette',
    ...config,
  }
  suivi.demarrerSuiviErreurs(app, { transport })
  return app
}

async function envoyes() {
  await flush(1000)
  return envois.map(({ contenu }) => contenu)
}

function refus(status: number, url = '/webtoons?title=saisie') {
  return new AxiosError(
    `Request failed with status code ${status}`,
    AxiosError.ERR_BAD_REQUEST,
    { url, method: 'get', data: '{"password":"secret"}' } as never,
    null,
    { status, data: { detail: 'secret' } } as AxiosResponse,
  )
}

beforeEach(async () => {
  envois = []
  // L'état du module (rechargement lancé) ne doit pas passer d'un test à l'autre
  vi.resetModules()
  suivi = await import('@/services/suiviErreurs')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(async () => {
  await getClient()?.close()
  setUser(null)
  setContext('compte', null)
  getCurrentScope().setClient(undefined)
  history.replaceState(null, '', '/')
  vi.restoreAllMocks()
})

describe('suivi des erreurs (envoi)', () => {
  it("envoie une erreur attrapée par une page, avec la version et l'environnement, son message hors du titre du mail, et l'écrit dans la console", async () => {
    await demarrer()
    const erreur = new TypeError('data.member is undefined')

    suivi.signalerErreur(erreur)

    const [evenement, ...autres] = await envoyes()
    expect(autres).toEqual([])
    expect(evenement).toMatchObject({
      environment: 'recette',
      release: __APP_VERSION__,
      exception: { values: [{ type: 'TypeError', value: '' }] },
      contexts: { erreur: { message: 'TypeError : data.member is undefined' } },
    })
    expect(console.error).toHaveBeenCalledExactlyOnceWith(erreur)
  })

  it("envoie une erreur que personne n'attrape, dans la page comme dans un composant", async () => {
    const app = await demarrer(
      {},
      createApp({
        render: () => h('p'),
        mounted: () => {
          throw new Error('dans un composant')
        },
      }),
    )
    // En dev, Vue relance l'erreur ; en production, il l'écrit seulement dans la console
    expect(() => app.mount(document.createElement('div'))).toThrow('dans un composant')
    await new Promise((resolve) => setTimeout(resolve, 5))
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('hors composant') }))
    window.dispatchEvent(
      Object.assign(new Event('unhandledrejection'), { reason: new Error('promesse') }),
    )

    const evenements = await envoyes()
    expect(evenements.map((e) => e.contexts?.erreur?.message)).toEqual([
      'Error : dans un composant',
      'Error : hors composant',
      'Error : promesse',
    ])
    expect(new Set(evenements.map((e) => String(e.fingerprint))).size).toBe(3)
  })

  it.each([
    ['vide', ''],
    ['absente', undefined],
  ])("sans adresse d'envoi (%s), n'envoie rien, mais écrit dans la console", async (_, dsn) => {
    await demarrer({ erreursDsn: dsn })

    suivi.signalerErreur(new Error('panne'))

    expect(getClient()).toBeUndefined()
    expect(await envoyes()).toEqual([])
    expect(console.error).toHaveBeenCalledOnce()
  })

  it("un outil injoignable ne gêne pas la page : l'échec de l'envoi ne remonte pas", async () => {
    window.APP_CONFIG = { apiUrl: '', erreursDsn: 'https://cle@erreurs.test/2' }
    const envoi = vi.fn<() => Promise<never>>(() => Promise.reject(new Error('bloqué')))
    suivi.demarrerSuiviErreurs(createApp({}), {
      transport: (options) => createTransport(options, envoi),
    })

    expect(() => suivi.signalerErreur(new Error('panne'))).not.toThrow()
    await flush(1000)

    expect(envoi).toHaveBeenCalledOnce()
  })
})

describe('suivi des erreurs (échecs attendus)', () => {
  const sansReponse = () => new AxiosError('Network Error', AxiosError.ERR_NETWORK)

  it.each([
    ['401', () => refus(401)],
    ['403', () => refus(403)],
    ['404', () => refus(404)],
    ['409', () => refus(409)],
    ['422', () => refus(422)],
    ['429', () => refus(429)],
    ["500, que l'API signale elle-même", () => refus(500)],
    ['502', () => refus(502)],
    ['absence de réponse', sansReponse],
    ['demande annulée par la page', () => new CanceledError()],
  ])("n'envoie pas : %s, attrapé par la page ou non", async (_, erreur) => {
    await demarrer()

    suivi.signalerErreur(erreur())
    captureException(erreur())

    expect(await envoyes()).toEqual([])
  })

  it.each([400, 405, 415])('envoie une demande mal construite par la page (%i)', async (code) => {
    await demarrer()

    suivi.signalerErreur(refus(code))

    const [evenement] = await envoyes()
    expect(evenement?.contexts?.demande).toEqual({
      code,
      methode: 'get',
      adresse: '/webtoons',
    })
  })

  it('sépare les demandes refusées par adresse, sans tenir compte des numéros', async () => {
    await demarrer()

    // Pas dans une boucle : la bibliothèque n'envoie qu'une fois deux erreurs de suite venues de la même ligne
    suivi.signalerErreur(refus(400, '/webtoons/12'))
    suivi.signalerErreur(refus(400, '/webtoons/345?title=saisie'))
    suivi.signalerErreur(refus(400, '/webtoon_users/12'))

    const [premier, memeAdresse, autreAdresse] = (await envoyes()).map((e) => e.fingerprint)
    expect(premier).toEqual(['demande-refusee', '400', 'get', '/webtoons/n'])
    expect(memeAdresse).toEqual(premier)
    expect(autreAdresse).toEqual(['demande-refusee', '400', 'get', '/webtoon_users/n'])
  })

  it("n'envoie pas un 400 que la page attend, mais envoie toujours les autres codes", async () => {
    await demarrer()

    suivi.signalerErreur(refus(400), [400])
    expect(await envoyes()).toEqual([])

    suivi.signalerErreur(refus(415), [400])
    expect(await envoyes()).toHaveLength(1)
  })

  it("n'envoie pas un fichier du site qui ne se charge pas, mais envoie les autres erreurs", async () => {
    await demarrer()
    const fichier = new TypeError('Failed to fetch dynamically imported module')

    suivi.ignorerFichierIntrouvable(fichier)
    suivi.signalerErreur(fichier)
    suivi.signalerErreur(new Error('panne'))

    expect((await envoyes()).map((e) => e.contexts?.erreur?.message)).toEqual(['Error : panne'])
  })

  it("n'envoie plus rien une fois lancé le rechargement après une mise en production", async () => {
    await demarrer()

    suivi.ignorerErreursAvantRechargement()
    suivi.signalerErreur(new Error('ancienne version'))

    expect(await envoyes()).toEqual([])
  })
})

describe('suivi des erreurs (données jointes)', () => {
  it("n'envoie ni paramètre ni code d'un lien, dans l'adresse de la page comme dans le message", async () => {
    history.replaceState(null, '', '/reset-password?token=secret1#token=secret2')
    await demarrer()

    suivi.signalerErreur(
      new Error('Échec sur https://site.test/verify?token=secret3 et /a#secret4'),
    )
    await envoyes()

    expect(envois[0]?.contenu.request?.url).toBe(`${window.location.origin}/reset-password`)
    expect(envois[0]?.contenu.contexts?.erreur?.message).toBe(
      'Error : Échec sur https://site.test/verify et /a',
    )
    expect(String(envois[0]?.brut)).not.toContain('secret')
  })

  it("n'envoie qu'une fois, hors du titre du mail et sans paramètre, un texte lancé à la place d'une erreur", async () => {
    await demarrer()

    suivi.signalerErreur('Échec sur /verify?token=secret')

    const [evenement] = await envoyes()
    expect(evenement?.message).toBeUndefined()
    expect(evenement?.exception?.values[0]?.value).toBe('')
    expect(evenement?.contexts?.erreur?.message).toContain('Échec sur /verify')
    expect(String(envois[0]?.brut)).not.toContain('secret')
  })

  it("n'envoie ni contenu saisi, ni réponse de l'API, ni fil d'actions, ni adresse IP", async () => {
    await demarrer()

    suivi.signalerErreur(refus(400))
    suivi.signalerErreur({ password: 'secret' })
    await envoyes()

    expect(envois).toHaveLength(2)
    for (const { brut, contenu } of envois) {
      expect(String(brut)).not.toMatch(/secret|saisie/)
      expect(String(brut)).not.toContain('{{auto}}')
      expect(contenu.extra).toBeUndefined()
      expect(contenu.breadcrumbs).toBeUndefined()
      expect(Object.keys(contenu.request?.headers ?? {})).toEqual(['User-Agent'])
    }
  })

  it("n'envoie que des erreurs : ni session, ni mesure, ni compte rendu", async () => {
    await demarrer()

    suivi.signalerErreur(refus(404))
    suivi.signalerErreur(new Error('panne'))
    await getClient()?.close(1000)

    expect(envois.map(({ type }) => type)).toEqual(['event'])
  })

  it("garde un envoi sous 100 Ko et sans compression, même pour un message et une cascade d'erreurs démesurés", async () => {
    await demarrer()
    let erreur = new Error('x'.repeat(500_000))
    for (let i = 0; i < 10; i++) {
      erreur = Object.assign(new Error('y'.repeat(500_000)), { cause: erreur })
    }

    suivi.signalerErreur(erreur)
    await envoyes()

    expect(envois).toHaveLength(1)
    expect(typeof envois[0]?.brut).toBe('string')
    expect(envois[0]?.brut.length).toBeLessThan(100_000)
  })
})

describe('suivi des erreurs (compte connecté)', () => {
  it('suit la connexion, un changement de compte et la fin de la session', async () => {
    await demarrer()
    const compte = ref<SessionUser | null>(null)
    suivi.suivreCompte(() => compte.value)

    suivi.signalerErreur(new Error('visiteur'))
    compte.value = LECTEUR
    suivi.signalerErreur(new Error('connecté'))
    compte.value = { ...LECTEUR, id: 8, login: 'autre' }
    suivi.signalerErreur(new Error('autre compte'))
    compte.value = null
    await nextTick()
    suivi.signalerErreur(new Error('déconnecté'))

    const [visiteur, connecte, autre, deconnecte] = await envoyes()
    expect(visiteur?.user?.id).toBeUndefined()
    expect(visiteur?.contexts?.compte).toBeUndefined()
    // Le login reste hors de l'utilisateur, que GlitchTip garde sans limite de durée
    expect(connecte?.user).toEqual({ id: '7' })
    expect(connecte?.contexts?.compte).toEqual({
      login: 'lecteur',
      fiche: `${window.location.origin}/admin/users/7`,
    })
    expect(autre?.user).toEqual({ id: '8' })
    expect(autre?.contexts?.compte?.login).toBe('autre')
    expect(deconnecte?.user?.id).toBeUndefined()
    expect(deconnecte?.contexts?.compte).toBeUndefined()
  })

  it('connaît une session retrouvée avant le début du suivi', async () => {
    await demarrer()
    suivi.suivreCompte(() => LECTEUR)

    suivi.signalerErreur(new Error('panne'))

    expect((await envoyes())[0]?.user).toEqual({ id: '7' })
  })
})
