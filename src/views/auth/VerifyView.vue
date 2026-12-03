<template>
  <div class="auth-container">
    <div class="auth-card text-center">
      <h2>Vérification de votre compte</h2>

      <div v-if="loading" class="status-container">
        <p class="loading-text">Validation du lien en cours, veuillez patienter...</p>
      </div>

      <div v-else-if="successMessage" class="status-container">
        <p class="alert-success">{{ successMessage }}</p>
        <div class="auth-footer">
          <router-link to="/login" class="btn-primary-link"
            >Aller à la page de connexion</router-link
          >
        </div>
      </div>

      <div v-else-if="errorMessage" class="status-container">
        <p class="alert-error">{{ errorMessage }}</p>
        <div class="auth-footer">
          <p>Vous pouvez redemander un lien de vérification depuis votre profil.</p>
          <router-link to="/profile">Aller à mon profil</router-link>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { isAxiosError } from 'axios'
import { useRouter, useRoute } from 'vue-router'
import api from '../../services/api'

const PARAMETRES_DU_LIEN = ['expires', 'id', 'signature', 'token']

const router = useRouter()
const route = useRoute()

const loading = ref(true)
const errorMessage = ref('')
const successMessage = ref('')

onMounted(async () => {
  // L'API a signé ces paramètres : ils lui sont renvoyés tels quels, dans l'URL
  const params: Record<string, string> = {}
  for (const nom of PARAMETRES_DU_LIEN) {
    const valeur = route.query[nom]
    if (typeof valeur === 'string' && valeur !== '') {
      params[nom] = valeur
    }
  }

  if (Object.keys(params).length !== PARAMETRES_DU_LIEN.length) {
    errorMessage.value = 'Le lien de vérification est incomplet.'
    loading.value = false
    return
  }

  try {
    await api.post('/users/verify', null, { params })

    router.push({ path: '/login', query: { status: 'verified' } })
  } catch (error) {
    if (isAxiosError(error) && error.response) {
      errorMessage.value = 'Ce lien de vérification a expiré ou n’est plus valable.'
    } else {
      errorMessage.value = 'Impossible de joindre le serveur.'
    }
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
.auth-card h2 {
  margin-bottom: 2rem;
  font-size: 1.8rem;
  font-weight: 800;
}

.text-center {
  text-align: center;
}

.status-container {
  margin: 2rem 0;
  font-size: 1.1rem;
}

.loading-text {
  color: #aaa;
}

.alert-success {
  color: #4cd137;
  font-weight: bold;
}

.alert-error {
  color: #e50914;
  font-weight: bold;
}

.btn-primary-link {
  display: inline-block;
  background: #e50914;
  color: white;
  padding: 12px 24px;
  text-decoration: none;
  border-radius: 4px;
  font-weight: bold;
  margin-top: 1rem;
}

.btn-primary-link:hover {
  background: #b80710;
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
