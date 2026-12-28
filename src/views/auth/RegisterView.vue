<template>
  <div class="auth-container">
    <div class="auth-card">
      <h2>Créer un compte</h2>

      <div v-if="successMessage" class="alert-success">
        {{ successMessage }}
      </div>

      <div v-if="errorMessage" class="alert-error">
        {{ errorMessage }}
      </div>

      <form @submit.prevent="handleRegister">
        <div class="input-group">
          <label for="username">Nom d'utilisateur</label>
          <input
            id="username"
            v-model="form.username"
            type="text"
            autocomplete="username"
            placeholder="Votre pseudo"
            required
            :maxlength="LONGUEUR_MAX_NOM_UTILISATEUR"
            :disabled="loading"
            :aria-invalid="loginError ? 'true' : undefined"
            :aria-describedby="loginError ? 'username-aide username-erreur' : 'username-aide'"
          />
          <p id="username-aide" class="aide">{{ REGLE_NOM_UTILISATEUR }}</p>
          <p v-if="loginError" id="username-erreur" class="erreur">{{ loginError }}</p>
        </div>

        <div class="input-group">
          <label for="email">Adresse Email</label>
          <input
            id="email"
            v-model="form.email"
            type="email"
            autocomplete="email"
            placeholder="votre@email.com"
            :disabled="loading"
            :aria-invalid="emailError ? 'true' : undefined"
            :aria-describedby="emailError ? 'email-aide email-erreur' : 'email-aide'"
          />
          <p id="email-aide" class="aide">{{ AVERTISSEMENT_EMAIL }}</p>
          <p v-if="emailError" id="email-erreur" class="erreur">{{ emailError }}</p>
        </div>

        <div class="input-group">
          <label for="password">Mot de passe</label>
          <ChampMotDePasse
            id="password"
            v-model="form.password"
            autocomplete="new-password"
            required
            :disabled="loading"
            :erreur="passwordError"
          />
        </div>

        <button type="submit" class="btn-primary full-width" :disabled="loading">
          {{ loading ? 'Création en cours...' : "S'inscrire" }}
        </button>
      </form>

      <div class="auth-footer">
        <p>Déjà un compte ? <router-link to="/login">Connectez-vous</router-link></p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { RegisterPayload, User } from '@/types'
import { ref } from 'vue'
import { isAxiosError } from 'axios'
import { useRouter } from 'vue-router'
import api from '../../services/api'
import ChampMotDePasse from '@/components/ChampMotDePasse.vue'
import { erreurDeLongueur } from '@/services/motDePasse'
import { messageDuChamp, refusHorsDesChamps } from '@/services/validation'
import { AVERTISSEMENT_EMAIL, adresseOuNull } from '@/services/email'
import { LONGUEUR_MAX_NOM_UTILISATEUR, REGLE_NOM_UTILISATEUR } from '@/services/nomUtilisateur'
import { tropDInscriptions } from '@/services/tentatives'
import { signalerErreur } from '@/services/suiviErreurs'

const router = useRouter()
const loading = ref(false)
const errorMessage = ref('')
const successMessage = ref('')
const loginError = ref('')
const emailError = ref('')
const passwordError = ref('')

interface RegisterForm {
  username: string
  email: string
  password: string
}

const form = ref<RegisterForm>({
  username: '',
  email: '',
  password: '',
})

const handleRegister = async () => {
  errorMessage.value = ''
  successMessage.value = ''
  loginError.value = ''
  emailError.value = ''
  passwordError.value = erreurDeLongueur(form.value.password)
  if (passwordError.value) return

  loading.value = true

  try {
    const payload: RegisterPayload = {
      email: adresseOuNull(form.value.email),
      plainPassword: form.value.password,
      login: form.value.username,
    }

    await api.post<User>('/users', payload)
    // Sans adresse, aucun lien de vérification n'est envoyé
    const status = payload.email ? 'registered' : 'registeredWithoutEmail'
    router.push({ path: '/login', query: { status } })
  } catch (error) {
    signalerErreur(error)
    loginError.value = messageDuChamp(error, 'login')
    emailError.value = messageDuChamp(error, 'email')
    passwordError.value = messageDuChamp(error, 'plainPassword')
    const refusDeChamp = loginError.value || emailError.value || passwordError.value
    if (refusDeChamp && !refusHorsDesChamps(error, ['login', 'email', 'plainPassword'])) return

    if (isAxiosError(error) && error.response?.status === 429) {
      errorMessage.value = tropDInscriptions(error.response)
    } else if (isAxiosError(error) && error.response) {
      errorMessage.value = "Une erreur est survenue lors de l'inscription."
    } else {
      errorMessage.value = 'Impossible de joindre le serveur.'
    }
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.auth-card h2 {
  margin-bottom: 2rem;
  font-size: 1.8rem;
  font-weight: 800;
}

/* Styles pour les messages de confirmation et d'erreur */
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

.alert-error {
  background-color: rgba(229, 9, 20, 0.1);
  border: 1px solid #e50914;
  color: #e50914;
  padding: 12px;
  border-radius: 4px;
  margin-bottom: 1.5rem;
  font-size: 0.95rem;
  text-align: left;
  white-space: pre-line;
}

.input-group {
  margin-bottom: 1.2rem;
  text-align: left;
}

.input-group label {
  display: block;
  font-size: 0.8rem;
  color: #aaa;
  margin-bottom: 5px;
  margin-left: 2px;
}

.input-group input {
  width: 100%;
  padding: 12px 15px;
  background: #2a2a2a;
  border: 1px solid #444;
  border-radius: 4px;
  color: white;
  font-size: 1rem;
  box-sizing: border-box;
  transition: border-color 0.2s;
}

.input-group input:focus {
  outline: none;
  border-color: #e50914;
}

.input-group input[aria-invalid='true'] {
  border-color: #e50914;
}

.aide {
  margin: 6px 0 0 2px;
  color: #aaa;
  font-size: 0.85rem;
  text-align: left;
}

.erreur {
  margin: 6px 0 0 2px;
  color: #e50914;
  font-size: 0.85rem;
  text-align: left;
}

.full-width {
  width: 100%;
  margin-top: 1rem;
  padding: 12px;
}

.auth-footer {
  margin-top: 2rem;
  text-align: center;
  font-size: 0.9rem;
  color: #888;
}

.auth-footer a {
  color: #fff;
  text-decoration: none;
  font-weight: bold;
}

.auth-footer a:hover {
  text-decoration: underline;
  color: #e50914;
}
</style>
