<template>
  <div class="auth-container">
    <div class="auth-card profile-card">
      <h2>Mon Profil</h2>

      <div v-if="emailAValider" class="error-alert">
        {{
          emailEnregistre || adresseEnAttente
            ? 'Vous devez valider votre adresse email pour effectuer cette action.'
            : 'Ajoutez une adresse email, puis validez-la, pour effectuer cette action.'
        }}
      </div>

      <div v-if="infoMessage" class="alert-success">
        {{ infoMessage }}
      </div>

      <div v-if="errorMessage" class="error-alert">
        {{ errorMessage }}
      </div>

      <form @submit.prevent="handleUpdateProfile">
        <div class="input-group">
          <label for="username">Nom d'utilisateur</label>
          <input
            id="username"
            v-model="form.login"
            type="text"
            autocomplete="username"
            required
            :maxlength="LONGUEUR_MAX_NOM_UTILISATEUR"
            :disabled="loading || deleting"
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
            :disabled="loading || deleting"
            :aria-invalid="emailError ? 'true' : undefined"
            :aria-describedby="
              [emailModifie && 'email-aide', emailError && 'email-erreur']
                .filter(Boolean)
                .join(' ') || undefined
            "
          />
          <p v-if="emailModifie" id="email-aide" class="aide">{{ AVERTISSEMENT_EMAIL }}</p>
          <p v-if="emailError" id="email-erreur" class="erreur">{{ emailError }}</p>

          <!-- L'email du compte est toujours une adresse validée : une adresse saisie attend à part, plus bas -->
          <div class="email-status">
            <span v-if="!emailEnregistre" class="badge aucune">Aucune adresse email</span>
            <span v-else class="badge verified"> ✓ Email vérifié </span>
          </div>

          <!-- Limite acceptée : une adresse en attente validée entre-temps par un autre compte reste affichée, avec son bouton
               de renvoi qui n'envoie rien, jusqu'à son annulation ou l'enregistrement d'une autre adresse -->
          <div v-if="adresseEnAttente" class="email-status adresse-en-attente">
            <div class="unverified-container">
              <span class="badge unverified">En attente de validation</span>
              <span class="adresse">{{ adresseEnAttente }}</span>
              <button
                type="button"
                class="btn-link"
                :disabled="sendingVerification || cancelling || loading || deleting"
                @click="handleResendVerification"
              >
                {{ sendingVerification ? 'Envoi...' : 'Renvoyer le lien de validation' }}
              </button>
              <button
                type="button"
                class="btn-link"
                :disabled="cancelling || sendingVerification || loading || deleting"
                @click="handleCancelPending"
              >
                {{ cancelling ? 'Annulation...' : 'Annuler' }}
              </button>
            </div>
          </div>
        </div>

        <hr class="divider" />

        <div class="input-group">
          <label for="currentPassword"
            >Mot de passe actuel (pour changer de login, d'email ou de mot de passe)</label
          >
          <ChampMotDePasse
            id="currentPassword"
            v-model="form.currentPassword"
            autocomplete="current-password"
            :required="motDePasseActuelExige"
            :disabled="loading || deleting"
            :erreur="currentPasswordError"
          />
        </div>

        <div class="input-group">
          <label for="newPassword">Nouveau mot de passe (laisser vide pour ne pas changer)</label>
          <ChampMotDePasse
            id="newPassword"
            v-model="form.newPassword"
            autocomplete="new-password"
            :disabled="loading || deleting"
            :erreur="passwordError"
          />
        </div>

        <button type="submit" class="btn-primary full-width" :disabled="loading || deleting">
          {{ loading ? 'Enregistrement en cours...' : 'Enregistrer les modifications' }}
        </button>
      </form>

      <hr class="divider" />

      <div class="danger-zone">
        <button
          type="button"
          class="btn-danger full-width"
          :disabled="loading || deleting"
          @click="showDeleteModal = true"
        >
          Supprimer mon compte
        </button>
      </div>
    </div>

    <div v-if="showDeleteModal" class="modal-overlay" @click.self="fermerSuppression">
      <form class="modal-content" @submit.prevent="handleDeleteAccount">
        <h3>Confirmation de suppression</h3>
        <p>
          Voulez-vous vraiment supprimer votre compte ? Vos suivis seront effacés définitivement,
          ainsi que les webtoons non publiés que vous avez créés et que personne d'autre ne suit.
        </p>

        <div v-if="deleteError" class="error-alert">
          {{ deleteError }}
        </div>

        <div class="input-group">
          <label for="deletePassword">Mot de passe actuel</label>
          <ChampMotDePasse
            id="deletePassword"
            v-model="deletePassword"
            autocomplete="current-password"
            required
            :disabled="deleting"
            :erreur="deletePasswordError"
          />
        </div>

        <div class="modal-actions">
          <button
            type="button"
            class="btn-secondary"
            :disabled="deleting"
            @click="fermerSuppression"
          >
            Annuler
          </button>
          <button type="submit" class="btn-danger" :disabled="deleting">
            {{ deleting ? 'Suppression...' : 'Supprimer mon compte' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { User, UserUpdatePayload } from '@/types'
import { computed, ref, onMounted } from 'vue'
import { isAxiosError } from 'axios'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../../stores/auth'
import api from '../../services/api'
import ChampMotDePasse from '@/components/ChampMotDePasse.vue'
import { erreurDeLongueur } from '@/services/motDePasse'
import { lienRefuse, profilRefuse, tropDeTentatives } from '@/services/tentatives'
import { messageDuChamp } from '@/services/validation'
import { AVERTISSEMENT_EMAIL, adresseOuNull } from '@/services/email'
import { LONGUEUR_MAX_NOM_UTILISATEUR, REGLE_NOM_UTILISATEUR } from '@/services/nomUtilisateur'
import { signalerErreur } from '@/services/suiviErreurs'

interface ProfileForm {
  id?: number
  login: string
  email: string
  verified: boolean
  newPassword: string
  currentPassword: string
}

const authStore = useAuthStore()
const router = useRouter()
const route = useRoute()

const loading = ref(false)
const deleting = ref(false)
const showDeleteModal = ref(false)
const sendingVerification = ref(false)
const cancelling = ref(false)
const errorMessage = ref('')
const passwordError = ref('')
const currentPasswordError = ref('')
const emailError = ref('')
const loginError = ref('')
const infoMessage = ref('')
const deletePassword = ref('')
const deletePasswordError = ref('')
const deleteError = ref('')
// Email enregistré, vide s'il n'y en a pas : le changer demande le mot de passe actuel
const emailEnregistre = ref('')
// Adresse qui attend sa validation, vide s'il n'y en a pas : son lien la fera devenir l'email du compte
const adresseEnAttente = ref('')

const form = ref<ProfileForm>({
  id: undefined,
  login: '',
  email: '',
  verified: false,
  newPassword: '',
  currentPassword: '',
})

// Arrivée depuis une action refusée faute d'email validé ; rien si l'adresse l'est déjà (onglet resté ouvert pendant la validation)
const emailAValider = computed(
  () =>
    route.query.raison === 'email-a-valider' && form.value.id !== undefined && !form.value.verified,
)

// Le compte gardé en mémoire ignore une validation faite depuis son ouverture
const retenirEtatEmail = (verified: boolean) => {
  if (authStore.user) authStore.setUser({ ...authStore.user, verified })
}

const emailModifie = computed(() => form.value.email !== emailEnregistre.value)

const motDePasseActuelExige = computed(
  () => form.value.newPassword !== '' || emailModifie.value || form.value.login !== authStore.login,
)

onMounted(async () => {
  if (!authStore.userId) return

  try {
    const { data } = await api.get<User>(`/users/${authStore.userId}`)

    form.value.id = data.id
    form.value.login = data.login
    form.value.email = data.email ?? ''
    emailEnregistre.value = data.email ?? ''
    adresseEnAttente.value = data.pendingEmail ?? ''
    form.value.verified = data.verified ?? false
    retenirEtatEmail(form.value.verified)
  } catch (error) {
    signalerErreur(error)
    if (isAxiosError(error) && error.response) {
      errorMessage.value = 'Une erreur est survenue lors de la récupération du profil.'
    } else {
      errorMessage.value = 'Impossible de joindre le serveur.'
    }
  }
})

const handleUpdateProfile = async () => {
  if (!form.value.id) return

  errorMessage.value = ''
  infoMessage.value = ''
  currentPasswordError.value = ''
  emailError.value = ''
  loginError.value = ''
  passwordError.value = form.value.newPassword ? erreurDeLongueur(form.value.newPassword) : ''
  if (passwordError.value) return

  loading.value = true

  try {
    const payload: UserUpdatePayload = {
      login: form.value.login,
      email: adresseOuNull(form.value.email),
    }

    if (form.value.newPassword) {
      payload.plainPassword = form.value.newPassword
    }

    if (motDePasseActuelExige.value) {
      payload.currentPassword = form.value.currentPassword
    }

    const loginChanged = authStore.login !== form.value.login
    const passwordChanged = 'plainPassword' in payload

    const { data } = await api.patch<User>(`/users/${form.value.id}`, payload)

    form.value.verified = data.verified ?? false
    retenirEtatEmail(form.value.verified)
    form.value.login = data.login
    form.value.email = data.email ?? ''
    emailEnregistre.value = data.email ?? ''
    adresseEnAttente.value = data.pendingEmail ?? ''

    // Un nouveau mot de passe ou un nouveau login coupe la session côté API, celle-ci comprise
    if (passwordChanged) {
      authStore.clear()
      router.push({ path: '/login', query: { status: 'modifiedPassword' } })
    } else if (loginChanged) {
      authStore.clear()
      router.push({ path: '/login', query: { status: 'modifiedLogin' } })
    } else {
      infoMessage.value =
        data.pendingEmail && data.pendingEmail === payload.email
          ? 'Profil mis à jour. Un lien de validation a été envoyé à la nouvelle adresse, qui reste en attente jusqu’à sa validation.'
          : 'Profil mis à jour avec succès !'
      form.value.newPassword = ''
      form.value.currentPassword = ''
    }
  } catch (error) {
    signalerErreur(error)
    passwordError.value = messageDuChamp(error, 'plainPassword')
    currentPasswordError.value = messageDuChamp(error, 'currentPassword')
    emailError.value = messageDuChamp(error, 'email')
    loginError.value = messageDuChamp(error, 'login')
    // Limite acceptée : un autre champ refusé dans la même réponse n'apparaît qu'au renvoi suivant (front#222)
    if (passwordError.value || currentPasswordError.value || emailError.value || loginError.value)
      return

    if (isAxiosError(error) && error.response?.status === 429) {
      errorMessage.value = profilRefuse(error.response)
    } else if (isAxiosError(error) && error.response) {
      errorMessage.value = 'Une erreur est survenue lors de la mise à jour.'
    } else {
      errorMessage.value = 'Impossible de joindre le serveur.'
    }
  } finally {
    loading.value = false
  }
}

const handleResendVerification = async () => {
  sendingVerification.value = true
  errorMessage.value = ''
  infoMessage.value = ''

  try {
    await api.post('/users/resend-verification')

    infoMessage.value = 'Un nouveau lien de validation a été envoyé sur votre adresse email.'
  } catch (error) {
    signalerErreur(error)
    if (isAxiosError(error) && error.response?.status === 429) {
      errorMessage.value = lienRefuse(error.response)
    } else if (isAxiosError(error) && error.response) {
      errorMessage.value = "Une erreur est survenue lors de l'envoi."
    } else {
      errorMessage.value = 'Impossible de joindre le serveur.'
    }
  } finally {
    sendingVerification.value = false
  }
}

const handleCancelPending = async () => {
  if (!form.value.id) return

  cancelling.value = true
  errorMessage.value = ''
  infoMessage.value = ''

  try {
    await api.post(`/users/${form.value.id}/annulation-adresse`)
    adresseEnAttente.value = ''
    infoMessage.value = "L'adresse en attente a été annulée."
  } catch (error) {
    signalerErreur(error)
    if (isAxiosError(error) && error.response) {
      errorMessage.value = "Une erreur est survenue lors de l'annulation."
    } else {
      errorMessage.value = 'Impossible de joindre le serveur.'
    }
  } finally {
    cancelling.value = false
  }
}

const fermerSuppression = () => {
  showDeleteModal.value = false
  deletePassword.value = ''
  deletePasswordError.value = ''
  deleteError.value = ''
}

const handleDeleteAccount = async () => {
  if (!form.value.id) return

  deleting.value = true
  errorMessage.value = ''
  deletePasswordError.value = ''
  deleteError.value = ''

  try {
    await api.post(`/users/${form.value.id}/suppression`, { currentPassword: deletePassword.value })
    showDeleteModal.value = false
    authStore.clear()
    router.push('/')
  } catch (error) {
    signalerErreur(error)
    // Mot de passe refusé : la fenêtre reste ouverte pour le corriger
    deletePasswordError.value = messageDuChamp(error, 'currentPassword')
    if (deletePasswordError.value) return
    if (isAxiosError(error) && error.response?.status === 429) {
      deleteError.value = tropDeTentatives(error.response)
      return
    }

    fermerSuppression()
    if (isAxiosError(error) && error.response) {
      errorMessage.value = 'Erreur lors de la suppression du compte.'
    } else {
      errorMessage.value = 'Impossible de joindre le serveur.'
    }
  } finally {
    deleting.value = false
  }
}
</script>

<style scoped>
.profile-card h2 {
  margin-bottom: 2rem;
  font-size: 1.8rem;
}

.input-group {
  margin-bottom: 1.5rem;
  text-align: left;
}

.input-group label {
  font-size: 0.8rem;
  color: #aaa;
  display: block;
  margin-bottom: 8px;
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

.aide {
  margin: 6px 0 0 2px;
  color: #aaa;
  font-size: 0.85rem;
}
.erreur {
  margin: 6px 0 0 2px;
  color: #e50914;
  font-size: 0.85rem;
}

.input-group input:focus {
  outline: none;
  border-color: #e50914;
}

.divider {
  border: 0;
  border-top: 1px solid #333;
  margin: 2rem 0;
}

.full-width {
  width: 100%;
  padding: 12px;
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

.email-status {
  margin-top: 8px;
  font-size: 0.85rem;
}

.badge {
  display: inline-block;
  padding: 4px 8px;
  border-radius: 4px;
  font-weight: 500;
  font-size: 0.8rem;
}

.badge.verified {
  background: rgba(76, 209, 55, 0.1);
  color: #4cd137;
  border: 1px solid rgba(76, 209, 55, 0.3);
}

.badge.aucune {
  background: rgba(255, 255, 255, 0.05);
  color: #aaa;
  border: 1px solid #444;
}

.badge.unverified {
  background: rgba(230, 126, 34, 0.15);
  color: #e67e22;
  border: 1px solid rgba(230, 126, 34, 0.3);
}

.adresse {
  color: #ddd;
  overflow-wrap: anywhere;
}

.unverified-container {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.btn-link {
  background: none;
  border: none;
  color: #e50914;
  text-decoration: underline;
  cursor: pointer;
  padding: 0;
  font-size: 0.85rem;
  font-family: inherit;
}

.btn-link:hover:not(:disabled) {
  color: #b80710;
}

.btn-link:disabled {
  color: #666;
  text-decoration: none;
  cursor: not-allowed;
}

.error-alert {
  background-color: rgba(229, 9, 20, 0.1);
  border: 1px solid #e50914;
  color: #e50914;
  padding: 12px;
  border-radius: 4px;
  margin-bottom: 1.5rem;
  font-size: 0.95rem;
  text-align: left;
}

.danger-zone {
  margin-top: 1rem;
}

.btn-danger {
  background-color: #e50914;
  color: white;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-weight: 600;
  padding: 10px 16px;
}

.btn-danger:hover:not(:disabled) {
  background-color: #b80710;
}

.btn-danger:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-secondary {
  background-color: #444;
  color: white;
  border: none;
  border-radius: 4px;
  padding: 10px 16px;
  cursor: pointer;
  font-weight: 600;
}

.btn-secondary:hover:not(:disabled) {
  background-color: #555;
}

.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(0, 0, 0, 0.75);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.modal-content {
  background: #1f1f1f;
  padding: 2rem;
  border-radius: 8px;
  max-width: 450px;
  width: 90%;
  color: white;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5);
  text-align: left;
}

.modal-content h3 {
  margin-top: 0;
  color: #e50914;
  font-size: 1.4rem;
}

.modal-content p {
  margin: 1.5rem 0;
  color: #ccc;
  line-height: 1.4;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}
</style>
