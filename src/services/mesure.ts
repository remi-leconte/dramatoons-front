import type { RouteLocationNormalized, Router } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import type { Webtoon } from '@/types'
// Par son adresse, et non par import() : l'échec d'un import(), un bloqueur par exemple, recharge le site (main.ts)
import adresseDuScript from '@/vendor/goatcounter/count.js?url&no-inline'

interface Mesure {
  path: string
  title?: string
  event?: boolean
  referrer?: string
}

// Lue aussi par count.js, qui n'envoie rien quand elle vaut « t »
const CLE_REFUS = 'skipgc'

// Encodé dans une adresse, un titre coréen prend neuf fois sa longueur, et le serveur ne garde pas un titre trop long
const LONGUEUR_MAX_TITRE = 100

let router: Router | undefined
let chargement: Promise<boolean> | undefined
let refusPourCetteVisite = false
let provenanceEnvoyee = false

export function mesureRefusee(): boolean {
  if (refusPourCetteVisite) return true
  try {
    return localStorage.getItem(CLE_REFUS) === 't'
    // eslint-disable-next-line no-restricted-syntax -- stockage indisponible, propre à ce navigateur
  } catch {
    return false
  }
}

/**
 * Rend faux si le navigateur n'a pas pu retenir le choix : il ne vaut alors que jusqu'au prochain chargement.
 */
export function choisirMesure(refusee: boolean): boolean {
  refusPourCetteVisite = refusee
  try {
    if (refusee) localStorage.setItem(CLE_REFUS, 't')
    else localStorage.removeItem(CLE_REFUS)
    return true
    // eslint-disable-next-line no-restricted-syntax -- stockage indisponible, propre à ce navigateur
  } catch {
    return false
  }
}

function charger(endpoint: string): Promise<boolean> {
  window.goatcounter = { endpoint, no_onload: true }
  return new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = adresseDuScript
    script.addEventListener('load', () => resolve(true))
    script.addEventListener('error', () => resolve(false))
    document.head.append(script)
  })
}

// Le site d'où vient le visiteur, sans la page exacte. Après un rechargement ou « Précédent », le navigateur
// redonne celui de la première arrivée
function provenance(): string {
  const [navigation] = performance.getEntriesByType('navigation')
  const type = (navigation as PerformanceNavigationTiming | undefined)?.type
  if (type === 'reload' || type === 'back_forward') return ''
  if (!document.referrer) return ''

  const { protocol, host } = new URL(document.referrer)
  return host === window.location.host ? '' : `${protocol}//${host}`
}

// count.js recopie les paramètres de l'adresse, donc le code d'un lien reçu par mail
function estMesuree(page: RouteLocationNormalized): boolean {
  return page.matched.length > 0 && !page.meta.sansMesure && !page.meta.lienDeMail
}

function envoiPermis(): boolean {
  return router !== undefined && estMesuree(router.currentRoute.value) && !mesureRefusee()
}

async function envoyer(mesure: Mesure) {
  if (!envoiPermis()) return
  const endpoint = window.APP_CONFIG.mesureUrl
  if (!endpoint) return

  chargement ??= charger(endpoint)
  // La page ou le choix ont pu changer pendant le chargement
  if (!(await chargement) || !envoiPermis()) return

  try {
    const referrer = provenanceEnvoyee ? '' : provenance()
    provenanceEnvoyee = true
    window.goatcounter?.count?.({ path: 'visite', title: '', event: true, referrer })
    window.goatcounter?.count?.({ title: '', referrer: '', ...mesure })
    // eslint-disable-next-line no-restricted-syntax -- une mesure perdue ne gêne personne et n'est pas une panne du site
  } catch (error) {
    console.error(error)
  }
}

export function compterOnglet(onglet: 'bibliotheque' | 'catalogue') {
  void envoyer({ path: `/${onglet}` })
}

// Un webtoon dépublié n'est visible que de quelques personnes : son compteur pourrait en désigner une
export function compterWebtoon(webtoon: Webtoon) {
  if (webtoon.id === undefined || !webtoon.publish) return
  void envoyer({
    path: `webtoon-${webtoon.id}`,
    title: Array.from(webtoon.title.title).slice(0, LONGUEUR_MAX_TITRE).join(''),
    event: true,
  })
}

/**
 * Sans adresse de mesure (dev, ou réglage vide), rien n'est chargé ni envoyé.
 */
export function demarrerMesure(routeur: Router) {
  router = routeur
  routeur.afterEach((to, _from, echec) => {
    const chemin = to.matched[to.matched.length - 1]?.path
    // Une déconnexion sur l'accueil mène à la même adresse, donc en échec ici : elle n'ouvre pas une page
    if (echec || chemin === undefined) return
    if (to.name === 'home' && useAuthStore().isAuthenticated) compterOnglet('bibliotheque')
    else void envoyer({ path: chemin })
  })
}
