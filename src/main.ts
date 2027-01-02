//import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'

import '@fontsource-variable/inter'
import './assets/base.css'
import {
  chargerPage,
  createPreloadErrorHandler,
  trackRequestedPath,
} from './services/reloadOnUpdate'
import {
  demarrerSuiviErreurs,
  ignorerErreursAvantRechargement,
  ignorerFichierIntrouvable,
  suivreCompte,
} from './services/suiviErreurs'
import { demarrerMesure } from './services/mesure'
import { useAuthStore } from './stores/auth'

const app = createApp(App)
demarrerSuiviErreurs(app)

app.use(createPinia())
suivreCompte(() => useAuthStore().user)
demarrerMesure(router)
app.use(router)

const requestedPath = trackRequestedPath(
  router,
  window.location.pathname + window.location.search + window.location.hash,
)
window.addEventListener('vite:preloadError', (event) => ignorerFichierIntrouvable(event.payload))
window.addEventListener(
  'vite:preloadError',
  createPreloadErrorHandler(() => {
    ignorerErreursAvantRechargement()
    chargerPage(requestedPath())
  }),
)

app.mount('#app')
