/// <reference types="vite/client" />

declare const __APP_VERSION__: string

interface Window {
  APP_CONFIG: {
    apiUrl: string
    // Absents en dev, vides si le suivi des erreurs n'est pas réglé : aucune erreur n'est alors envoyée
    erreursDsn?: string
    environnement?: string
    // Absente en dev, vide si la mesure de la fréquentation n'est pas réglée : rien n'est alors compté
    mesureUrl?: string
  }
  // src/vendor/goatcounter/count.js, chargé par src/services/mesure.ts
  goatcounter?: {
    endpoint: string
    no_onload: boolean
    count?: (mesure: {
      path: string
      title?: string
      event?: boolean
      referrer?: string
    }) => void
  }
}
