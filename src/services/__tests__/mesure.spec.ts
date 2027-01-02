// @vitest-environment-options { "url": "https://dramatoons.test/" }
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router, type RouteRecordRaw } from 'vue-router'
import routeurDuSite from '@/router'
import { useAuthStore } from '@/stores/auth'
import type { Webtoon } from '@/types'

vi.mock('@/services/api', () => ({ default: {}, COVER_BASE_URL: '' }))
const signaler = vi.hoisted(() => vi.fn<(erreur: unknown) => void>())
vi.mock('@/services/suiviErreurs', () => ({ signalerErreur: signaler }))

const COUNT_JS = readFileSync('src/vendor/goatcounter/count.js', 'utf8')
const WEBTOON = { id: 12, title: { title: 'Solo' }, publish: true } as Webtoon

const sendBeacon = vi.fn<(adresse: string) => boolean>()
let router: Router
let mesure: typeof import('@/services/mesure')

const scripts = () => [...document.head.querySelectorAll('script')]

// jsdom ne charge pas les scripts : le vrai count.js est exécuté à sa place
async function repondreAuChargement(evenement: 'load' | 'error' = 'load') {
  await flushPromises()
  const script = scripts().find(({ dataset }) => !dataset.repondu)
  if (!script) return
  script.dataset.repondu = 'oui'
  if (evenement === 'load') window.eval(COUNT_JS)
  script.dispatchEvent(new Event(evenement))
  await flushPromises()
}

function envois() {
  return sendBeacon.mock.calls.map(([adresse]) => {
    const { pathname, searchParams } = new URL(adresse, window.location.href)
    expect(pathname).toBe('/mesure')
    return Object.fromEntries(searchParams)
  })
}

const chemins = () => envois().map(({ p }) => p)

async function ouvrir(adresse: string) {
  window.history.replaceState({}, '', adresse)
  await router.push(adresse)
  await repondreAuChargement()
}

function connecter() {
  useAuthStore().setUser({ id: 7, login: 'lecteur', roles: ['ROLE_ADMIN'], verified: true })
}

function venirDe(adresse: string, type = 'navigate') {
  vi.spyOn(document, 'referrer', 'get').mockReturnValue(adresse)
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
    { type } as unknown as PerformanceEntry,
  ])
}

function sansLesVues(routes: readonly RouteRecordRaw[]): RouteRecordRaw[] {
  return routes.map(
    (route) =>
      ({
        ...route,
        component: { render: () => null },
        children: route.children && sansLesVues(route.children),
      }) as RouteRecordRaw,
  )
}

// Un nouveau chargement : le service repart de zéro, le navigateur garde son stockage
async function chargerLeSite() {
  vi.resetModules()
  document.head.innerHTML = ''
  delete window.goatcounter
  sendBeacon.mockClear()
  setActivePinia(createPinia())
  mesure = await import('@/services/mesure')
  router = createRouter({
    history: createMemoryHistory(),
    routes: sansLesVues(routeurDuSite.options.routes),
  })
  mesure.demarrerMesure(router)
}

beforeEach(async () => {
  signaler.mockClear()
  sendBeacon.mockReturnValue(true)
  vi.stubGlobal('APP_CONFIG', { apiUrl: '', mesureUrl: '/mesure' })
  Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true })
  localStorage.clear()
  await chargerLeSite()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('mesure (pages)', () => {
  it('compte la visite avec le seul nom du site d’origine, et la page sans provenance', async () => {
    venirDe('https://www.example.org/forum/sujet?id=3')

    await ouvrir('/mentions-legales')

    const [visite, page, ...suite] = envois()
    expect(visite).toMatchObject({ p: 'visite', e: 'true', r: 'https://www.example.org' })
    expect(page).toMatchObject({ p: '/mentions-legales' })
    expect(page).not.toHaveProperty('r')
    expect(page).not.toHaveProperty('e')
    expect(suite).toEqual([])
  })

  it('compte une page sans les paramètres de son adresse', async () => {
    await ouvrir('/mentions-legales?source=essai#partie')

    expect(chemins()).toEqual(['visite', '/mentions-legales'])
  })

  it('garde le nom d’une application Android d’où vient le visiteur', async () => {
    venirDe('android-app://com.example.app/')

    await ouvrir('/')

    expect(envois()[0]).toMatchObject({ r: 'android-app://com.example.app' })
  })

  it('ne redonne pas la provenance aux pages suivantes, et ne charge le script qu’une fois', async () => {
    venirDe('https://www.example.org/')
    await ouvrir('/')
    sendBeacon.mockClear()

    await ouvrir('/mentions-legales')

    expect(chemins()).toEqual(['visite', '/mentions-legales'])
    expect(envois().some((envoi) => 'r' in envoi)).toBe(false)
    expect(scripts()).toHaveLength(1)
  })

  it.each([
    ['le site lui-même', 'https://dramatoons.test/privacy', 'navigate'],
    ['un rechargement', 'https://www.example.org/', 'reload'],
    ['un retour par l’historique', 'https://www.example.org/', 'back_forward'],
    ['une arrivée directe', '', 'navigate'],
  ])('ne donne aucune provenance pour %s', async (_, adresse, type) => {
    venirDe(adresse, type)

    await ouvrir('/')

    expect(chemins()).toEqual(['visite', '/'])
    expect(envois().some((envoi) => 'r' in envoi)).toBe(false)
  })

  it('distingue l’accueil d’un visiteur, la bibliothèque et le catalogue', async () => {
    await ouvrir('/')
    expect(chemins()).toEqual(['visite', '/'])

    await ouvrir('/login')
    connecter()
    sendBeacon.mockClear()
    await ouvrir('/')
    expect(chemins()).toEqual(['visite', '/bibliotheque'])

    sendBeacon.mockClear()
    mesure.compterOnglet('catalogue')
    await flushPromises()
    expect(chemins()).toEqual(['visite', '/catalogue'])
  })

  it.each([
    ['la bibliothèque', '/', []],
    ['une autre page', '/profile', ['visite', '/']],
  ])('à la déconnexion depuis %s, compte l’accueil ou non', async (_, page, attendus) => {
    connecter()
    await ouvrir(page)
    sendBeacon.mockClear()

    useAuthStore().clear()
    await ouvrir('/')

    expect(chemins()).toEqual(attendus)
  })

  it('ne compte pas l’accueil qui remplace la bibliothèque quand la session prend fin toute seule', async () => {
    connecter()
    await ouvrir('/')
    sendBeacon.mockClear()

    useAuthStore().clear()
    await flushPromises()

    expect(chemins()).toEqual([])
  })

  it('ne compte pas une navigation refusée', async () => {
    router.beforeEach((to) => to.name !== 'profile')

    await ouvrir('/profile')

    expect(scripts()).toEqual([])
  })

  it.each([
    '/admin/webtoons',
    '/admin/users/4',
    '/adresse-inconnue',
    '/verify#id=4&token=secret',
    '/verify?id=4&token=secret',
    '/verify',
    '/reset-password#token=secret',
    '/reset-password?token=secret',
  ])('n’envoie rien depuis %s, même en y ouvrant un webtoon', async (adresse) => {
    await ouvrir('/')
    sendBeacon.mockClear()

    await ouvrir(adresse)
    mesure.compterWebtoon(WEBTOON)
    await flushPromises()

    expect(sendBeacon).not.toHaveBeenCalled()
  })

  it('n’envoie rien si une page non mesurée s’ouvre pendant le chargement du script', async () => {
    await router.push('/')
    await ouvrir('/reset-password?token=secret')

    expect(scripts()).toHaveLength(1)
    expect(sendBeacon).not.toHaveBeenCalled()
  })
})

describe('mesure (webtoons)', () => {
  beforeEach(async () => {
    connecter()
    await ouvrir('/')
    sendBeacon.mockClear()
  })

  it('compte un webtoon publié avec son titre', async () => {
    mesure.compterWebtoon(WEBTOON)
    await flushPromises()

    const [visite, webtoon, ...suite] = envois()
    expect(visite).toMatchObject({ p: 'visite', e: 'true' })
    expect(webtoon).toMatchObject({ p: 'webtoon-12', t: 'Solo', e: 'true' })
    expect(webtoon).not.toHaveProperty('r')
    expect(suite).toEqual([])
  })

  it('raccourcit un titre très long', async () => {
    mesure.compterWebtoon({ ...WEBTOON, title: { title: '나'.repeat(255) } } as Webtoon)
    await flushPromises()

    expect(envois()[1]!.t).toBe('나'.repeat(100))
  })

  it.each([false, undefined])('ne compte pas un webtoon dont publish vaut %s', async (publish) => {
    mesure.compterWebtoon({ ...WEBTOON, publish } as Webtoon)
    await flushPromises()

    expect(sendBeacon).not.toHaveBeenCalled()
  })
})

describe('mesure (refus)', () => {
  it('n’envoie plus rien, connecté ou non, ni au chargement suivant, jusqu’à un nouveau choix', async () => {
    await ouvrir('/')
    sendBeacon.mockClear()

    expect(mesure.choisirMesure(true)).toBe(true)
    await ouvrir('/mentions-legales')
    connecter()
    await ouvrir('/')
    mesure.compterWebtoon(WEBTOON)
    useAuthStore().clear()
    await ouvrir('/privacy')
    expect(sendBeacon).not.toHaveBeenCalled()

    await chargerLeSite()
    expect(mesure.mesureRefusee()).toBe(true)
    await ouvrir('/')
    expect(scripts()).toEqual([])

    expect(mesure.choisirMesure(false)).toBe(true)
    await ouvrir('/mentions-legales')
    expect(mesure.mesureRefusee()).toBe(false)
    expect(chemins()).toEqual(['visite', '/mentions-legales'])
  })

  it('n’envoie rien si le visiteur refuse pendant le chargement du script', async () => {
    // Sans stockage, count.js ne connaît pas ce refus et ne bloque rien lui-même
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('refusé', 'SecurityError')
    })
    await router.push('/')
    mesure.choisirMesure(true)
    await repondreAuChargement()

    expect(scripts()).toHaveLength(1)
    expect(sendBeacon).not.toHaveBeenCalled()
  })

  it('sans stockage, dit que le choix n’est pas retenu et le garde jusqu’au prochain chargement', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('refusé', 'SecurityError')
    })

    expect(mesure.choisirMesure(true)).toBe(false)
    await ouvrir('/')

    expect(mesure.mesureRefusee()).toBe(true)
    expect(scripts()).toEqual([])
    await chargerLeSite()
    expect(mesure.mesureRefusee()).toBe(false)
  })

  it('ne lève pas d’erreur quand le stockage est illisible', async () => {
    vi.spyOn(console, 'error').mockReturnValue()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('refusé', 'SecurityError')
    })

    await ouvrir('/')

    expect(mesure.mesureRefusee()).toBe(false)
    expect(sendBeacon).not.toHaveBeenCalled()
  })
})

describe('mesure (absente ou bloquée)', () => {
  it.each([undefined, ''])('ne charge rien quand son adresse vaut « %s »', async (mesureUrl) => {
    vi.stubGlobal('APP_CONFIG', { apiUrl: '', mesureUrl })

    await ouvrir('/')

    expect(scripts()).toEqual([])
  })

  it('laisse le site fonctionner quand le script est bloqué, sans le signaler au suivi des erreurs', async () => {
    await router.push('/')
    await repondreAuChargement('error')

    await ouvrir('/mentions-legales')

    expect(router.currentRoute.value.name).toBe('legal-notice')
    expect(scripts()).toHaveLength(1)
    expect(sendBeacon).not.toHaveBeenCalled()
    expect(signaler).not.toHaveBeenCalled()
  })

  it('laisse le site fonctionner quand l’envoi échoue, sans le signaler au suivi des erreurs', async () => {
    const erreur = vi.spyOn(console, 'error').mockReturnValue()
    sendBeacon.mockImplementation(() => {
      throw new TypeError('bloqué')
    })

    await ouvrir('/')

    expect(router.currentRoute.value.name).toBe('home')
    expect(erreur).toHaveBeenCalledOnce()
    expect(signaler).not.toHaveBeenCalled()
  })
})
