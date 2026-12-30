<template>
  <div class="auth-container">
    <div class="auth-card">
      <h2>Connexion</h2>

      <div v-if="infoMessage" class="alert-success">
        {{ infoMessage }}
      </div>

      <div v-if="errorMessage" class="error-alert">
        {{ errorMessage }}
      </div>

      <form v-if="motDePasseFuite" @submit.prevent="changerMotDePasse">
        <div class="alert-fuite">
          Votre mot de passe figure dans une fuite de données connue. Choisissez-en un nouveau pour
          protéger votre compte.
        </div>

        <div class="input-group">
          <label for="nouveauMotDePasse">Nouveau mot de passe</label>
          <ChampMotDePasse
            id="nouveauMotDePasse"
            v-model="nouveauMotDePasse"
            autocomplete="new-password"
            required
            :disabled="loading"
            :erreur="erreurNouveauMotDePasse"
          />
        </div>

        <div class="input-group">
          <label for="confirmation">Confirmez le mot de passe</label>
          <ChampMotDePasse
            id="confirmation"
            v-model="confirmation"
            autocomplete="new-password"
            required
            :disabled="loading"
          />
        </div>

        <button type="submit" class="btn-primary full-width" :disabled="loading">
          {{ loading ? 'Modification...' : 'Changer le mot de passe' }}
        </button>
      </form>

      <form v-else @submit.prevent="handleLogin">
        <div class="input-group">
          <label for="identifier">Nom d'utilisateur</label>
          <input
            id="identifier"
            v-model="form.identifier"
            type="text"
            autocomplete="username"
            placeholder="login"
            required
            :disabled="loading"
          />
        </div>

        <div class="input-group">
          <div class="label-wrapper">
            <label for="password">Mot de passe</label>
            <router-link to="/forgot-password" class="forgot-link"
              >Mot de passe oublié ?</router-link
            >
          </div>
          <ChampMotDePasse
            id="password"
            v-model="form.password"
            autocomplete="current-password"
            required
            :disabled="loading"
          />
        </div>

        <button type="submit" class="btn-primary full-width" :disabled="loading">
          {{ loading ? 'Connexion en cours...' : 'Se connecter' }}
        </button>
      </form>

      <div class="auth-footer">
        <p>Nouveau sur Dramatoons ? <router-link to="/register">Créer un compte</router-link></p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { LoginPayload, LoginResponse, MotDePasseFuitePayload } from '@/types'
import { ref, watch } from 'vue'
import { isAxiosError } from 'axios'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '../../stores/auth'
import api from '../../services/api'
import ChampMotDePasse from '@/components/ChampMotDePasse.vue'
import { changementImposeRefuse, tropDeTentativesDeConnexion } from '@/services/tentatives'
import { erreurDeLongueur } from '@/services/motDePasse'
import { messageDuChamp } from '@/services/validation'
import { signalerErreur } from '@/services/suiviErreurs'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

// Identifiants des refus : un 403 seul peut venir d'un autre contrôle de l'API, un 401 seul d'identifiants faux
const MOT_DE_PASSE_FUITE = 'mot-de-passe-fuite'
const COMPTE_DESACTIVE = 'compte-desactive'

const loading = ref(false)
const motDePasseFuite = ref(false)
const nouveauMotDePasse = ref('')
const confirmation = ref('')
const erreurNouveauMotDePasse = ref('')
const errorMessage = ref('')
const infoMessage = ref('')

interface LoginForm {
  identifier: string
  password: string
}

const form = ref<LoginForm>({
  identifier: '',
  password: '',
})

type AuthStatusQuery =
  | 'registered'
  | 'registeredWithoutEmail'
  | 'verified'
  | 'modifiedLogin'
  | 'modifiedPassword'
  | 'resetPassword'

watch(
  () => route?.query?.status as AuthStatusQuery | undefined,
  (newStatus) => {
    if (newStatus === 'registered') {
      infoMessage.value =
        'Votre compte a bien été créé ! Un e-mail de vérification vous a été envoyé. Vous pouvez vous connecter.'
    } else if (newStatus === 'registeredWithoutEmail') {
      infoMessage.value = 'Votre compte a bien été créé ! Vous pouvez vous connecter.'
    } else if (newStatus === 'verified') {
      infoMessage.value =
        'Votre adresse e-mail a été validée avec succès ! Vous pouvez maintenant vous connecter.'
    } else if (newStatus === 'modifiedLogin') {
      infoMessage.value = "Votre nom d'utilisateur a changé. Veuillez vous reconnecter."
    } else if (newStatus === 'modifiedPassword') {
      infoMessage.value = 'Votre mot de passe a changé. Veuillez vous reconnecter.'
    } else if (newStatus === 'resetPassword') {
      infoMessage.value = 'Votre mot de passe a été modifié avec succès.'
    }
  },
  { immediate: true },
)

const ouvrirSession = async (motDePasse: string) => {
  const response = await api.post<LoginResponse>(
    '/session/login',
    {
      login: form.value.identifier,
      password: motDePasse,
    } satisfies LoginPayload,
    {
      headers: { 'Content-Type': 'application/json' },
    },
  )
  authStore.setUser(response.data.user)
  router.push(pageDemandee())
}

// Seul un chemin du site est suivi : « //… » ou « /\… » mèneraient vers un autre site
const pageDemandee = () => {
  const redirect = route?.query?.redirect
  return typeof redirect === 'string' && /^\/(?![/\\])/.test(redirect) ? redirect : '/'
}

const handleLogin = async () => {
  loading.value = true
  errorMessage.value = ''

  try {
    await ouvrirSession(form.value.password)
  } catch (error) {
    signalerErreur(error)
    if (isAxiosError(error) && error.response) {
      if (error.response.data?.type === COMPTE_DESACTIVE) {
        errorMessage.value = error.response.data.message
      } else if (error.response.status === 401) {
        errorMessage.value = 'Identifiants incorrects. Veuillez réessayer.'
      } else if (error.response.data?.type === MOT_DE_PASSE_FUITE) {
        infoMessage.value = ''
        motDePasseFuite.value = true
      } else if (error.response.status === 429) {
        errorMessage.value = tropDeTentativesDeConnexion(error.response)
      } else {
        errorMessage.value = 'Une erreur est survenue.'
      }
    } else {
      errorMessage.value = 'Impossible de joindre le serveur.'
    }
  } finally {
    loading.value = false
  }
}

const retourALaConnexion = () => {
  motDePasseFuite.value = false
  form.value.password = ''
  nouveauMotDePasse.value = ''
  confirmation.value = ''
}

const changerMotDePasse = async () => {
  errorMessage.value = ''
  erreurNouveauMotDePasse.value = ''

  if (nouveauMotDePasse.value !== confirmation.value) {
    errorMessage.value = 'Les mots de passe ne correspondent pas.'
    return
  }

  erreurNouveauMotDePasse.value = erreurDeLongueur(nouveauMotDePasse.value)
  if (erreurNouveauMotDePasse.value) return

  loading.value = true

  try {
    await api.post('/users/mot-de-passe-fuite', {
      login: form.value.identifier,
      currentPassword: form.value.password,
      password: nouveauMotDePasse.value,
    } satisfies MotDePasseFuitePayload)
  } catch (error) {
    signalerErreur(error)
    loading.value = false
    erreurNouveauMotDePasse.value = messageDuChamp(error, 'password')
    if (erreurNouveauMotDePasse.value) return

    if (isAxiosError(error) && error.response) {
      if (error.response.status === 401) {
        retourALaConnexion()
        errorMessage.value = 'Identifiants incorrects. Veuillez réessayer.'
      } else if (error.response.status === 429) {
        errorMessage.value = changementImposeRefuse(error.response)
      } else {
        errorMessage.value = 'Une erreur est survenue.'
      }
    } else {
      errorMessage.value = 'Impossible de joindre le serveur.'
    }
    return
  }

  try {
    await ouvrirSession(nouveauMotDePasse.value)
  } catch (error) {
    signalerErreur(error)
    // Le mot de passe est changé : il ne reste qu'à se connecter avec lui
    retourALaConnexion()
    infoMessage.value = 'Votre mot de passe a été modifié avec succès.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.auth-card h2 {
  margin-bottom: 2rem;
  font-size: 1.8rem;
}

.input-group {
  margin-bottom: 1.5rem;
  text-align: left;
}

.label-wrapper {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.input-group label {
  font-size: 0.8rem;
  color: #aaa;
}

.forgot-link {
  font-size: 0.75rem;
  color: #e50914;
  text-decoration: none;
}

.forgot-link:hover {
  text-decoration: underline;
}

.input-group input {
  width: 100%;
  padding: 12px 15px;
  background: #2a2a2a;
  border: 1px solid #444;
  border-radius: 4px;
  color: white;
  box-sizing: border-box;
}

.input-group input:focus {
  outline: none;
  border-color: #e50914;
}

.full-width {
  width: 100%;
  margin-top: 1rem;
  padding: 12px;
}

.auth-footer {
  margin-top: 2rem;
  text-align: center;
  color: #888;
  font-size: 0.9rem;
}

.auth-footer a {
  color: #fff;
  text-decoration: none;
  font-weight: bold;
}

.auth-footer a:hover {
  color: #e50914;
}

.alert-fuite {
  background-color: rgba(251, 197, 49, 0.1);
  border: 1px solid #fbc531;
  color: #fbc531;
  padding: 12px;
  border-radius: 4px;
  margin-bottom: 1.5rem;
  font-size: 0.95rem;
  text-align: left;
}

.alert-success {
  background-color: rgba(76, 209, 55, 0.1);
  border: 1px solid #4cd137;
  color: #4cd137;
  padding: 12px;
  border-radius: 4px;
  margin-bottom: 1.5rem;
  font-size: 0.95rem;
  text-align: left;
}
</style>
