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
          <router-link to="/profile" class="btn-primary-link">Aller à mon profil</router-link>
        </div>
      </div>

      <div v-else-if="errorMessage" class="status-container">
        <p class="alert-error">{{ errorMessage }}</p>
        <div class="auth-footer">
          <template v-if="adressePrise">
            <router-link v-if="authStore.isAuthenticated" to="/profile"
              >Aller à mon profil</router-link
            >
            <template v-else>
              <p>Connectez-vous pour choisir une autre adresse depuis votre profil.</p>
              <router-link to="/login">Se connecter</router-link>
            </template>
          </template>
          <template v-else-if="authStore.isAuthenticated">
            <p>Vous pouvez redemander un lien de vérification depuis votre profil.</p>
            <router-link to="/profile">Aller à mon profil</router-link>
          </template>
          <template v-else>
            <p>Connectez-vous, puis redemandez un lien de vérification depuis votre profil.</p>
            <router-link to="/login">Se connecter</router-link>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import { isAxiosError } from 'axios'
import { useRouter, useRoute } from 'vue-router'
import api from '../../services/api'
import { useAuthStore } from '@/stores/auth'
import { useFragmentDuLien } from '@/composables/useFragmentDuLien'
import { signalerErreur } from '@/services/suiviErreurs'

const PARAMETRES_DU_LIEN = ['expires', 'id', 'signature', 'token']

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const fragment = useFragmentDuLien()

const loading = ref(true)
const errorMessage = ref('')
const successMessage = ref('')
// Un nouveau lien n'y changerait rien : l'adresse est à un autre compte
const adressePrise = ref(false)

const verifier = async () => {
  const lien = fragment.value
  // Sans fragment, la page a été quittée : la réussite s'annonce quand même, comme pour un lien en « ? »
  const lienRemplace = () => fragment.value !== null && fragment.value !== lien
  // L'API a signé tous les paramètres du lien : ils lui sont renvoyés tels quels
  const params: Record<string, string> = {}
  for (const [nom, valeur] of lien ?? Object.entries(route.query)) {
    if (typeof valeur === 'string') {
      params[nom] = valeur
    }
  }

  loading.value = true
  errorMessage.value = ''
  successMessage.value = ''
  adressePrise.value = false

  if (PARAMETRES_DU_LIEN.some((nom) => !params[nom])) {
    errorMessage.value = 'Le lien de vérification est incomplet.'
    loading.value = false
    return
  }

  try {
    // Un lien en « ? » reste envoyé dans l'URL : une API remise à la version précédente ne lit pas le corps
    await (lien ? api.post('/users/verify', params) : api.post('/users/verify', null, { params }))

    // La page de connexion est réservée aux visiteurs : un utilisateur connecté (après un changement d'email) reste ici
    // Limite acceptée : la réponse ne dit rien du compte, donc un utilisateur connecté qui ouvre le lien d'un autre compte
    // lit tout de même « Votre adresse email est vérifiée. » et est renvoyé vers son propre profil
    if (authStore.isAuthenticated) {
      if (!lienRemplace()) successMessage.value = 'Votre adresse email est vérifiée.'
      // Sans attendre : une panne laisse seulement le compte en mémoire tel qu'avant, relu par le profil
      authStore.reloadSession().catch((error) => signalerErreur(error))
    } else if (!lienRemplace()) {
      router.push({ path: '/login', query: { status: 'verified' } })
    }
  } catch (error) {
    signalerErreur(error, [400])
    if (lienRemplace()) return

    if (isAxiosError(error) && error.response?.status === 409) {
      adressePrise.value = true
      errorMessage.value = 'Cette adresse email est déjà utilisée par un autre compte.'
    } else if (isAxiosError(error) && [400, 404].includes(error.response?.status ?? 0)) {
      errorMessage.value = 'Ce lien de vérification a expiré ou n’est plus valable.'
    } else if (isAxiosError(error) && error.response) {
      errorMessage.value = 'Une erreur est survenue, réessayez plus tard.'
    } else {
      errorMessage.value = 'Impossible de joindre le serveur.'
    }
  } finally {
    if (!lienRemplace()) loading.value = false
  }
}

onMounted(verifier)
// « post » : quand la page est quittée, elle est démontée avant, et l'adresse suivante n'est pas lue comme un lien
watch(fragment, verifier, { flush: 'post' })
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
