/// <reference types="vite/client" />

declare const __APP_VERSION__: string

interface Window {
  APP_CONFIG: {
    apiUrl: string
    // Absents en dev, vides si le suivi des erreurs n'est pas réglé : aucune erreur n'est alors envoyée
    erreursDsn?: string
    environnement?: string
  }
}
