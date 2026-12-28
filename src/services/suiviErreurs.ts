import { watch, type App } from 'vue'
import { isAxiosError } from 'axios'
import {
  browserApiErrorsIntegration,
  captureException,
  dedupeIntegration,
  eventFiltersIntegration,
  functionToStringIntegration,
  globalHandlersIntegration,
  httpContextIntegration,
  init,
  linkedErrorsIntegration,
  setContext,
  setUser,
  vueIntegration,
  type BrowserOptions,
  type ErrorEvent,
} from '@sentry/vue'
import type { SessionUser } from '@/types'

// Refus d'une demande que la page a mal construite ; les autres réponses de l'API sont des refus normaux, ou des
// erreurs qu'elle signale elle-même
const DEMANDE_MAL_CONSTRUITE = [400, 405, 415]

const fichiersIntrouvables = new WeakSet<object>()
let siteEnRechargement = false

function estAttendue(erreur: unknown): boolean {
  if (siteEnRechargement) return true
  if (typeof erreur === 'object' && erreur !== null && fichiersIntrouvables.has(erreur)) return true
  return isAxiosError(erreur) && !DEMANDE_MAL_CONSTRUITE.includes(erreur.response?.status ?? 0)
}

// Après « ? » ou « # » : une recherche, ou le code d'un lien reçu par mail
const sansParametres = (texte: string) => texte.replace(/(\/[^\s?#"']*)[?#][^\s"']*/g, '$1')

function preparer(evenement: ErrorEvent, erreur: unknown): ErrorEvent | null {
  if (estAttendue(erreur)) return null

  const navigateur = evenement.request?.headers?.['User-Agent']
  evenement.request = {
    url: sansParametres(evenement.request?.url ?? window.location.href),
    ...(navigateur && { headers: { 'User-Agent': navigateur } }),
  }
  const messages: string[] = []
  for (const exception of evenement.exception?.values ?? []) {
    messages.push(`${exception.type} : ${sansParametres(exception.value ?? '')}`)
    // GlitchTip en ferait le titre du mail d'alerte, alors qu'il peut contenir une donnée du lecteur
    exception.value = ''
    for (const appel of exception.stacktrace?.frames ?? []) {
      appel.filename = sansParametres(appel.filename ?? '')
    }
  }
  const message = messages.join('\n')
  evenement.contexts = { ...evenement.contexts, erreur: { message } }
  // Sans son message, deux erreurs différentes du même type au même endroit feraient un seul problème
  evenement.fingerprint = ['{{ default }}', message]
  // Ce que contient un objet, ou un texte, lancé à la place d'une erreur
  delete evenement.extra
  delete evenement.message
  if (isAxiosError(erreur)) {
    const demande = {
      code: erreur.response?.status,
      methode: erreur.config?.method,
      adresse: sansParametres(erreur.config?.url ?? ''),
    }
    evenement.contexts = { ...evenement.contexts, demande }
    // Axios donne à toutes le même titre et le même endroit du code : GlitchTip en ferait un seul problème
    evenement.fingerprint = [
      'demande-refusee',
      String(demande.code),
      String(demande.methode),
      demande.adresse.replace(/\d+/g, 'n'),
    ]
  }
  return evenement
}

/**
 * Sans adresse d'envoi (dev, ou réglage vide), rien n'est envoyé.
 */
export function demarrerSuiviErreurs(app: App, options: Pick<BrowserOptions, 'transport'> = {}) {
  const { erreursDsn, environnement } = window.APP_CONFIG
  if (!erreursDsn) return

  init({
    dsn: erreursDsn,
    environment: environnement,
    release: __APP_VERSION__,
    // Seulement la capture des erreurs : ni fil des actions du lecteur, ni sessions, ni mesures
    defaultIntegrations: [
      eventFiltersIntegration(),
      functionToStringIntegration(),
      browserApiErrorsIntegration(),
      globalHandlersIntegration(),
      linkedErrorsIntegration(),
      dedupeIntegration(),
      httpContextIntegration(),
      // Une propriété d'un composant peut contenir une saisie du lecteur
      vueIntegration({ app, attachProps: false }),
    ],
    dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false },
    sendClientReports: false,
    // L'adresse de réception refuse un envoi trop gros
    maxValueLength: 2000,
    beforeSend: (evenement, { originalException }) => preparer(evenement, originalException),
    ...options,
  })
}

/**
 * Pour tout `catch` qui peut recevoir autre chose qu'un échec attendu. `codesAttendus` : ceux de
 * DEMANDE_MAL_CONSTRUITE que la page sait expliquer au lecteur.
 */
export function signalerErreur(erreur: unknown, codesAttendus: number[] = []) {
  console.error(erreur)
  if (isAxiosError(erreur) && codesAttendus.includes(erreur.response?.status ?? 0)) return
  captureException(erreur)
}

export function ignorerFichierIntrouvable(erreur: unknown) {
  if (typeof erreur === 'object' && erreur !== null) fichiersIntrouvables.add(erreur)
}

/**
 * Le site se recharge après une mise en production : ce qui échoue d'ici là vient de l'ancienne version.
 */
export function ignorerErreursAvantRechargement() {
  siteEnRechargement = true
}

/**
 * Le login va dans un contexte à part : GlitchTip garde sans limite de durée ce qu'il lit dans l'utilisateur d'un événement.
 */
export function suivreCompte(compte: () => SessionUser | null) {
  watch(
    compte,
    (utilisateur) => {
      setUser(utilisateur && { id: String(utilisateur.id) })
      setContext(
        'compte',
        utilisateur && {
          login: utilisateur.login,
          fiche: `${window.location.origin}/admin/users/${utilisateur.id}`,
        },
      )
    },
    { immediate: true, flush: 'sync' },
  )
}
