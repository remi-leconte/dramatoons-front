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

      <form @submit.prevent="handleLogin">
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
import type { LoginPayload, LoginResponse } from '@/types'
import { ref, watch } from 'vue'
import { isAxiosError } from 'axios'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '../../stores/auth'
import api from '../../services/api'
import ChampMotDePasse from '@/components/ChampMotDePasse.vue'
import { tropDeTentativesDeConnexion } from '@/services/tentatives'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

const loading = ref(false)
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

const handleLogin = async () => {
  loading.value = true
  errorMessage.value = ''

  try {
    const response = await api.post<LoginResponse>(
      '/session/login',
      {
        login: form.value.identifier,
        password: form.value.password,
      } satisfies LoginPayload,
      {
        headers: { 'Content-Type': 'application/json' },
      },
    )
    authStore.setUser(response.data.user)
    router.push('/')
  } catch (error) {
    if (isAxiosError(error) && error.response) {
      if (error.response.status === 401) {
        errorMessage.value = 'Identifiants incorrects. Veuillez réessayer.'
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
