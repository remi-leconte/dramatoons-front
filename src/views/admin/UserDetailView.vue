<script setup lang="ts">
import type { User, Progress, HydraCollection } from '@/types'
import { ref, computed, onMounted } from 'vue'
import { isAxiosError } from 'axios'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../../stores/auth.ts'
import api from '../../services/api'
import { messageDuChamp } from '@/services/validation'
import { adresseOuNull } from '@/services/email'
import { LONGUEUR_MAX_NOM_UTILISATEUR, REGLE_NOM_UTILISATEUR } from '@/services/nomUtilisateur'
import { confirmer } from '@/services/confirmation'
import { signalerErreur } from '@/services/suiviErreurs'

const route = useRoute()
const router = useRouter()
const userId = route.params.id

const user = ref<User>({
  id: Number(userId),
  login: '',
  email: '',
  roles: [],
  verified: false,
  publish: false,
  lastLogin: null,
})

const initialEmail = ref('')
const selectedRole = ref<string>('ROLE_USER')
const suivis = ref<HydraCollection<Progress>>({ member: [], totalItems: 0 })
const pageSuivis = ref(1)
const chargementSuivis = ref(false)
const echecSuivis = ref(false)
const loading = ref(true)
const loadError = ref(false)
const actionEnCours = ref(false)
const messageEchec = ref('')

const authStore = useAuthStore()
const isAdmin = computed(() => authStore.isAdmin)
const estSonCompte = computed(() => authStore.userId === Number(userId))
const formatDate = (dateString?: string | null): string => {
  if (!dateString) return '-'
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(dateString))
}

const getPrimaryRole = (roles: string[] = []): string => {
  if (roles.includes('ROLE_ADMIN')) return 'ROLE_ADMIN'
  if (roles.includes('ROLE_MODO')) return 'ROLE_MODO'
  return 'ROLE_USER'
}

const chargerSuivis = async (page: number) => {
  echecSuivis.value = false
  const { data } = await api.get<HydraCollection<Progress>>(
    `/webtoon_users?reader=/users/${userId}&page=${page}`,
  )
  suivis.value = data
  pageSuivis.value = page
}

const changerPage = async (page: number) => {
  chargementSuivis.value = true
  try {
    await chargerSuivis(page)
  } catch (error) {
    signalerErreur(error)
    echecSuivis.value = true
  } finally {
    chargementSuivis.value = false
  }
}

const fetchData = async () => {
  loading.value = true
  try {
    const userRes = await api.get<User>(`/users/${userId}`)
    user.value = userRes.data
    initialEmail.value = userRes.data.email ?? ''
    selectedRole.value = getPrimaryRole(userRes.data.roles)

    await chargerSuivis(1)
  } catch (error) {
    signalerErreur(error)
    loadError.value = true
  } finally {
    loading.value = false
  }
}

const handleUpdate = async () => {
  messageEchec.value = ''
  actionEnCours.value = true
  try {
    const email = adresseOuNull(user.value.email)
    const emailChanged = (email ?? '') !== initialEmail.value

    const payload: Partial<User> = {
      login: user.value.login,
      email,
    }

    if (isAdmin.value && !estSonCompte.value) {
      payload.roles = [selectedRole.value]
    }

    const { data } = await api.patch<User>(`/users/${userId}`, payload)
    // Une nouvelle adresse attend sa validation : l'email du compte reste l'ancien
    user.value.email = data.email ?? ''
    user.value.pendingEmail = data.pendingEmail ?? null

    initialEmail.value = data.email ?? ''
    if (email && data.pendingEmail === email && emailChanged) {
      alert(
        'Modifications enregistrées. Un e-mail de vérification a été envoyé à la nouvelle adresse, qui attend sa validation.',
      )
    } else if (!email && emailChanged) {
      alert("Modifications enregistrées. Le compte n'a plus d'adresse e-mail.")
    } else {
      alert('Modifications enregistrées.')
    }
  } catch (error) {
    signalerErreur(error)
    // Son propre login ou email se change depuis le profil, avec le mot de passe actuel
    messageEchec.value = messageDuChamp(error, 'currentPassword')
      ? 'Pour changer votre propre login ou email, passez par votre profil.'
      : messageDuChamp(error, 'login') || 'Une erreur est survenue lors de la mise à jour.'
  } finally {
    actionEnCours.value = false
  }
}

const handleDelete = async () => {
  const accepte = await confirmer({
    question:
      "Voulez-vous vraiment supprimer ce compte ? Ses suivis seront effacés définitivement, ainsi que les webtoons non publiés qu'il a créés et que personne d'autre ne suit.",
    bouton: 'Supprimer le compte',
  })
  if (!accepte) return
  messageEchec.value = ''
  actionEnCours.value = true
  try {
    await api.delete(`/users/${userId}`)
    router.push('/admin/users')
  } catch (error) {
    signalerErreur(error)
    // Son propre compte se supprime depuis le profil : l'API le dit
    const detail =
      isAxiosError<{ detail?: string }>(error) && error.response?.status === 403
        ? error.response.data?.detail
        : undefined
    messageEchec.value = detail ?? 'Une erreur est survenue lors de la suppression.'
  } finally {
    actionEnCours.value = false
  }
}

onMounted(() => fetchData())
</script>

<template>
  <div class="admin-page">
    <router-link to="/admin/users" class="back-link">← Retour à la liste</router-link>
    <h1>Détail Utilisateur #{{ userId }}</h1>

    <div v-if="loading">Chargement...</div>
    <div v-else-if="loadError" class="error-alert" role="alert">
      Impossible de charger cet utilisateur.
    </div>

    <template v-else>
      <form @submit.prevent="handleUpdate" class="detail-form">
        <div class="field">
          <label for="login">Login :</label>
          <input
            id="login"
            v-model="user.login"
            class="app-input-field"
            required
            :maxlength="LONGUEUR_MAX_NOM_UTILISATEUR"
            aria-describedby="login-aide"
          />
          <p id="login-aide" class="aide">{{ REGLE_NOM_UTILISATEUR }}</p>
        </div>
        <div class="field">
          <label>Email :</label>
          <input v-model="user.email" type="email" class="app-input-field" />
          <p v-if="user.pendingEmail" class="adresse-en-attente">
            <span class="badge-attente">En attente de validation</span> {{ user.pendingEmail }}
          </p>
        </div>

        <div v-if="isAdmin" class="field">
          <label>Rôle :</label>
          <select
            v-model="selectedRole"
            class="app-input-field"
            :disabled="estSonCompte"
            :aria-describedby="estSonCompte ? 'role-aide' : undefined"
          >
            <option value="ROLE_USER">Utilisateur</option>
            <option value="ROLE_MODO">Modérateur</option>
            <option value="ROLE_ADMIN">Administrateur</option>
          </select>
          <p v-if="estSonCompte" id="role-aide" class="aide">
            Vous ne pouvez pas changer votre propre rôle.
          </p>
        </div>

        <div class="field">
          <label>Dernière connexion :</label>
          <input :value="formatDate(user.lastLogin)" class="app-input-field" disabled />
        </div>
        <div v-if="messageEchec" class="error-alert" role="alert">{{ messageEchec }}</div>

        <div class="form-actions">
          <button type="submit" class="btn btn-primary" :disabled="actionEnCours">
            Enregistrer
          </button>
          <button
            type="button"
            class="btn btn-secondary danger"
            :disabled="actionEnCours"
            @click="handleDelete"
          >
            Supprimer
          </button>
        </div>
      </form>

      <h2>Progression des Webtoons ({{ suivis.totalItems }})</h2>
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID WebtoonUser</th>
            <th>État</th>
            <th>Note</th>
            <th>Marque-page</th>
            <th>Webtoon</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="prog in suivis.member" :key="prog.id">
            <td>{{ prog.id }}</td>
            <td>{{ prog.state || '-' }}</td>
            <td>{{ prog.rate || '-' }}</td>
            <td>{{ prog.bookmark || '-' }}</td>
            <td class="action-col">
              <router-link v-if="prog.webtoon?.id" :to="`/admin/webtoons/${prog.webtoon.id}`"
                >{{ prog.webtoon.title.title }} →</router-link
              >
            </td>
          </tr>
          <tr v-if="suivis.member.length === 0">
            <td colspan="5" class="empty">Aucune progression enregistrée.</td>
          </tr>
        </tbody>
      </table>

      <div v-if="echecSuivis" class="error-alert echec-suivis" role="alert">
        La page demandée n'a pas pu être chargée.
      </div>

      <div v-if="suivis.view?.previous || suivis.view?.next" class="pagination">
        <button
          type="button"
          :disabled="chargementSuivis || actionEnCours || !suivis.view.previous"
          @click="changerPage(pageSuivis - 1)"
        >
          Précédent
        </button>
        <span>Page {{ pageSuivis }}</span>
        <button
          type="button"
          :disabled="chargementSuivis || actionEnCours || !suivis.view.next"
          @click="changerPage(pageSuivis + 1)"
        >
          Suivant
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.admin-page {
  padding: 2rem 5%;
  color: #fff;
}
.back-link {
  color: #888;
  text-decoration: none;
  font-size: 0.9rem;
}
.detail-form {
  max-width: 400px;
  margin: 1.5rem 0 2.5rem 0;
  display: flex;
  flex-direction: column;
  gap: 15px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.field label {
  font-size: 0.85rem;
  color: #888;
}
.field input:disabled,
.field select:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.aide {
  margin: 6px 0 0;
  color: #aaa;
  font-size: 0.85rem;
}
.adresse-en-attente {
  margin: 0;
  color: #ddd;
  font-size: 0.85rem;
  overflow-wrap: anywhere;
}
.badge-attente {
  display: inline-block;
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 0.75rem;
  background: rgba(230, 126, 34, 0.15);
  color: #e67e22;
  border: 1px solid rgba(230, 126, 34, 0.3);
}
.app-input-field {
  background: #252525;
  border: 1px solid #383838;
  color: #fff;
  padding: 8px 12px;
  border-radius: 4px;
  font-size: 0.9rem;
}
.form-actions {
  display: flex;
  gap: 10px;
  margin-top: 10px;
}
.action-col {
  text-align: right;
}
.action-col a {
  color: #e50914;
  text-decoration: none;
}
.btn-secondary.danger {
  background: #8b0000;
}
.btn-secondary.danger:hover:not(:disabled) {
  background: #b20710;
}
.form-actions button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.detail-form .error-alert {
  margin-bottom: 0;
}
.echec-suivis {
  margin-top: 1rem;
}
.admin-table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 1rem;
}
.admin-table th,
.admin-table td {
  border-bottom: 1px solid #282828;
  padding: 10px;
  text-align: left;
}
.admin-table th {
  color: #888;
  font-size: 0.85rem;
}
.empty {
  text-align: center;
  color: #666;
  font-style: italic;
}

.pagination {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: center;
  margin-top: 1.5rem;
}
.pagination button {
  background: #252525;
  border: 1px solid #383838;
  color: #fff;
  padding: 6px 12px;
  border-radius: 4px;
  cursor: pointer;
}
.pagination button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
