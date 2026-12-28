/// <reference types="vite/client" />

declare const __APP_VERSION__: string

interface Window {
  APP_CONFIG: {
    apiUrl: string
    // Vides en dev, où aucune erreur n'est envoyée
    erreursDsn?: string
    environnement?: string
  }
}
