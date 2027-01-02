<script setup lang="ts">
import type { Webtoon, WebtoonPayload, Progress, HydraCollection } from '@/types'
import { createDefaultWebtoon } from '@/types'
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import api from '../../services/api'
import { coverUrl } from '../../services/cover'
import { useAuthStore } from '@/stores/auth'
import WebtoonCoverUploader from '../../components/modal/WebtoonCoverUploader.vue'
import { confirmer } from '@/services/confirmation'
import { signalerErreur } from '@/services/suiviErreurs'
import { messageDuChamp } from '@/services/validation'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
// La vue est réutilisée quand seul l'id change (bouton « Administrer le webtoon » de la recherche du bandeau) :
// sans relecture de la route, la fiche garderait l'autre webtoon et l'enregistrerait à sa place
const webtoonId = computed(() => String(route.params.id))

const webtoon = ref<Webtoon>({
  ...createDefaultWebtoon(),
  id: Number(webtoonId.value),
})

const suivis = ref<HydraCollection<Progress>>({ member: [], totalItems: 0 })
const pageSuivis = ref(1)
const chargementSuivis = ref(false)
const echecSuivis = ref(false)
const loading = ref(true)
const loadError = ref(false)
const actionEnCours = ref(false)
const messageEchec = ref('')
const selectedFile = ref<File | null>(null)
const coverUploader = ref<InstanceType<typeof WebtoonCoverUploader> | null>(null)
const homonymes = ref<Pick<Webtoon, 'id' | 'title'>[]>([])
const echecHomonymes = ref(false)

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

const chargerSuivis = async (page: number) => {
  const id = webtoonId.value
  echecSuivis.value = false
  const { data } = await api.get<HydraCollection<Progress>>(
    `/webtoon_users?webtoon=/webtoons/${id}&page=${page}`,
  )
  if (id !== webtoonId.value) return
  suivis.value = data
  pageSuivis.value = page
}

const chargerHomonymes = async () => {
  const id = webtoonId.value
  homonymes.value = []
  echecHomonymes.value = false
  try {
    const { data } = await api.get<HydraCollection<Pick<Webtoon, 'id' | 'title'>>>(
      `/webtoons/${id}/homonymes`,
    )
    if (id === webtoonId.value) homonymes.value = data.member
  } catch (error) {
    signalerErreur(error)
    if (id === webtoonId.value) echecHomonymes.value = true
  }
}

const oublierCouvertureChoisie = () => {
  selectedFile.value = null
  coverUploader.value?.oublierFichier()
}

const changerPage = async (page: number) => {
  const id = webtoonId.value
  chargementSuivis.value = true
  try {
    await chargerSuivis(page)
  } catch (error) {
    signalerErreur(error)
    if (id === webtoonId.value) echecSuivis.value = true
  } finally {
    if (id === webtoonId.value) chargementSuivis.value = false
  }
}

const fetchData = async () => {
  // Une réponse arrivée après un changement d'id est ignorée : elle afficherait l'autre webtoon sous ce nouvel id
  const id = webtoonId.value
  loading.value = true
  loadError.value = false
  try {
    const webtoonRes = await api.get<Webtoon>(`/webtoons/${id}`)
    if (id !== webtoonId.value) return
    webtoon.value = {
      ...webtoonRes.data,
      status: webtoonRes.data.status || 'ongoing',
    }

    chargerHomonymes()
    await chargerSuivis(1)
  } catch (error) {
    signalerErreur(error)
    if (id !== webtoonId.value) return
    loadError.value = true
  } finally {
    if (id === webtoonId.value) loading.value = false
  }
}

const handleUpdate = async () => {
  // Lus avant l'envoi de la couverture : passé entre-temps à la fiche d'un autre webtoon, le modérateur
  // enregistrerait sinon ce formulaire-ci (peut-être encore vide) sur l'autre webtoon
  const id = webtoonId.value
  const file = selectedFile.value
  const payload: WebtoonPayload = {
    title: { ...webtoon.value.title },
    status: webtoon.value.status,
    publish: webtoon.value.publish,
  }

  let couvertureEnregistree = false
  messageEchec.value = ''
  actionEnCours.value = true
  try {
    if (file) {
      const formData = new FormData()
      formData.append('file', file)
      await api.post(`/webtoons/${id}/cover`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      couvertureEnregistree = true
    }

    await api.patch(`/webtoons/${id}`, payload)
    if (id !== webtoonId.value) return

    alert('Modifications enregistrées.')
    await fetchData()
    selectedFile.value = null
  } catch (error) {
    signalerErreur(error)
    if (id !== webtoonId.value) return
    const constat = couvertureEnregistree
      ? 'La couverture a été enregistrée, mais pas les autres modifications.'
      : "Les modifications n'ont pas été enregistrées."
    const refusCouverture = messageDuChamp(error, 'file')
    // Gardée, une image refusée ferait échouer tous les enregistrements suivants
    if (refusCouverture) oublierCouvertureChoisie()
    const raison = refusCouverture || messageDuChamp(error, 'title.title')
    messageEchec.value = raison ? `${constat} ${raison}` : constat
  } finally {
    actionEnCours.value = false
  }
}

const bloquerCouverture = async () => {
  const accepte = await confirmer({
    question:
      "Voulez-vous vraiment retirer la couverture à la demande d'un ayant droit ? L'image sera effacée définitivement, et aucune autre ne pourra être envoyée tant qu'un administrateur ne l'aura pas autorisé.",
    bouton: 'Retirer et bloquer la couverture',
  })
  if (!accepte) return
  const id = webtoonId.value
  messageEchec.value = ''
  actionEnCours.value = true
  try {
    const { data } = await api.post<Pick<Webtoon, 'coverBlockedAt'>>(
      `/webtoons/${id}/cover/blocage`,
    )
    if (id !== webtoonId.value) return
    oublierCouvertureChoisie()
    webtoon.value.image = null
    webtoon.value.coverBlockedAt = data.coverBlockedAt
    chargerHomonymes()
  } catch (error) {
    signalerErreur(error)
    if (id === webtoonId.value) messageEchec.value = "La couverture n'a pas été retirée."
  } finally {
    actionEnCours.value = false
  }
}

const autoriserCouverture = async () => {
  const accepte = await confirmer({
    question:
      "Voulez-vous vraiment autoriser de nouveau une couverture pour ce webtoon ? L'ancienne image ne reviendra pas.",
    bouton: 'Autoriser une couverture',
  })
  if (!accepte) return
  const id = webtoonId.value
  messageEchec.value = ''
  actionEnCours.value = true
  try {
    await api.delete(`/webtoons/${id}/cover/blocage`)
    if (id !== webtoonId.value) return
    webtoon.value.coverBlockedAt = null
    chargerHomonymes()
  } catch (error) {
    signalerErreur(error)
    if (id === webtoonId.value) messageEchec.value = 'La couverture est toujours bloquée.'
  } finally {
    actionEnCours.value = false
  }
}

const handleDelete = async () => {
  const accepte = await confirmer({
    question:
      'Voulez-vous vraiment supprimer ce webtoon ? Il sera effacé définitivement, avec sa couverture et les suivis de tous ses lecteurs.',
    bouton: 'Supprimer le webtoon',
  })
  if (!accepte) return
  const id = webtoonId.value
  messageEchec.value = ''
  actionEnCours.value = true
  try {
    await api.delete(`/webtoons/${id}`)
    router.push('/admin/webtoons')
  } catch (error) {
    signalerErreur(error)
    if (id === webtoonId.value) messageEchec.value = "Le webtoon n'a pas été supprimé."
  } finally {
    actionEnCours.value = false
  }
}

watch(
  webtoonId,
  (id) => {
    // Rien du webtoon précédent ne doit rester dans le formulaire, même si ce chargement échoue
    webtoon.value = { ...createDefaultWebtoon(), id: Number(id) }
    suivis.value = { member: [], totalItems: 0 }
    chargementSuivis.value = false
    homonymes.value = []
    echecHomonymes.value = false
    selectedFile.value = null
    messageEchec.value = ''
    fetchData()
  },
  { immediate: true },
)
</script>

<template>
  <div class="admin-page">
    <router-link to="/admin/webtoons" class="back-link">← Retour à la liste</router-link>
    <h1>Détail Webtoon #{{ webtoonId }}</h1>

    <div v-if="loading">Chargement...</div>
    <div v-else-if="loadError" class="error-alert">Impossible de charger ce webtoon.</div>

    <template v-else>
      <div v-if="homonymes.length" class="homonymes">
        <p v-if="webtoon.coverBlockedAt">
          D'autres webtoons ont un titre en commun avec celui-ci. Si c'est la même œuvre, retirez
          aussi leur couverture :
        </p>
        <p v-else>
          Un webtoon qui a un titre en commun avec celui-ci a sa couverture retirée à la demande
          d'un ayant droit. Si c'est la même œuvre, retirez aussi cette couverture :
        </p>
        <ul>
          <li v-for="homonyme in homonymes" :key="homonyme.id">
            <router-link :to="`/admin/webtoons/${homonyme.id}`">
              {{ homonyme.title.title }} (#{{ homonyme.id }})
            </router-link>
          </li>
        </ul>
      </div>
      <div v-if="echecHomonymes" class="error-alert" role="alert">
        Impossible de vérifier si d'autres webtoons ont un titre en commun avec celui-ci.
      </div>

      <form @submit.prevent="handleUpdate" class="detail-form">
        <div class="field cover-field">
          <label>Cover :</label>
          <div class="cover-container">
            <WebtoonCoverUploader
              ref="coverUploader"
              :image-url="coverUrl(webtoon.image, webtoon.updated)"
              :title="webtoon.title.title"
              :is-editable="true"
              :disabled="actionEnCours"
              :blocked-at="webtoon.coverBlockedAt"
              @file-selected="(file: File) => (selectedFile = file)"
            />
            <button
              v-if="!webtoon.coverBlockedAt || webtoon.image"
              type="button"
              class="btn btn-couverture"
              :disabled="actionEnCours"
              @click="bloquerCouverture"
            >
              Retirer et bloquer la couverture
            </button>
            <button
              v-if="webtoon.coverBlockedAt && authStore.isAdmin"
              type="button"
              class="btn btn-couverture"
              :disabled="actionEnCours"
              @click="autoriserCouverture"
            >
              Autoriser de nouveau une couverture
            </button>
          </div>
        </div>

        <div class="field">
          <label>Titre :</label>
          <input v-model="webtoon.title.title" class="app-input-field" required />
        </div>

        <div class="field toggle-row">
          <label>Terminé :</label>
          <label class="switch">
            <input
              type="checkbox"
              :checked="webtoon.status === 'completed'"
              @change="
                webtoon.status = ($event.target as HTMLInputElement).checked
                  ? 'completed'
                  : 'ongoing'
              "
            />
            <span class="slider round"></span>
          </label>
        </div>

        <div class="field toggle-row">
          <label>Publié :</label>
          <label class="switch">
            <input type="checkbox" v-model="webtoon.publish" />
            <span class="slider round"></span>
          </label>
        </div>

        <div class="field">
          <label>Dernière modification :</label>
          <input :value="formatDate(webtoon.updated)" class="app-input-field" disabled />
        </div>

        <div v-if="messageEchec" class="error-alert" role="alert">{{ messageEchec }}</div>

        <div class="form-actions">
          <button type="submit" class="btn btn-primary" :disabled="actionEnCours">
            Enregistrer
          </button>
          <button
            v-if="!webtoon.coverBlockedAt || authStore.isAdmin"
            type="button"
            class="btn btn-secondary danger"
            :disabled="actionEnCours"
            @click="handleDelete"
          >
            Supprimer
          </button>
        </div>
      </form>

      <h2>Lecteurs associés ({{ suivis.totalItems }})</h2>
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID WebtoonUser</th>
            <th>État</th>
            <th>Note</th>
            <th>Marque-page</th>
            <th>Lecteur</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="prog in suivis.member" :key="prog.id">
            <td>{{ prog.id }}</td>
            <td>{{ prog.state || '-' }}</td>
            <td>{{ prog.rate || '-' }}</td>
            <td>{{ prog.bookmark || '-' }}</td>
            <td class="action-col">
              <router-link
                v-if="prog.reader?.id && authStore.isAdmin"
                :to="`/admin/users/${prog.reader.id}`"
              >
                {{ prog.reader?.login || 'Utilisateur' }} →
              </router-link>
              <span v-else-if="prog.reader">{{ prog.reader.login || 'Utilisateur' }}</span>
              <span v-else>-</span>
            </td>
          </tr>
          <tr v-if="suivis.member.length === 0">
            <td colspan="5" class="empty">Aucun lecteur pour ce Webtoon.</td>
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
.field input:disabled {
  opacity: 0.6;
  cursor: not-allowed;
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
.btn {
  padding: 8px 16px;
  border-radius: 4px;
  border: none;
  cursor: pointer;
  font-weight: bold;
}
.btn-primary {
  background: #e50914;
  color: #fff;
}
.btn-secondary.danger {
  background: #8b0000;
  color: #fff;
}
.btn-secondary.danger:hover:not(:disabled) {
  background: #b20710;
}
.btn-couverture {
  background: #383838;
  color: #fff;
}
.homonymes {
  max-width: 400px;
  margin-top: 1.5rem;
  padding: 12px;
  border: 1px solid #b8860b;
  border-radius: 4px;
  font-size: 0.9rem;
}
.homonymes p {
  margin: 0;
}
.homonymes a {
  color: #e50914;
}
.btn-couverture:disabled,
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
.action-col {
  text-align: right;
}
.action-col a {
  color: #e50914;
  text-decoration: none;
}
.cover-field {
  margin-bottom: 10px;
}
.cover-container {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
}

.toggle-row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}
.switch {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
}
.switch input {
  opacity: 0;
  width: 0;
  height: 0;
}
.slider {
  position: absolute;
  cursor: pointer;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: #252525;
  border: 1px solid #383838;
  transition: 0.3s;
}
.slider:before {
  position: absolute;
  content: '';
  height: 16px;
  width: 16px;
  left: 3px;
  bottom: 3px;
  background-color: white;
  transition: 0.3s;
}
input:checked + .slider {
  background-color: #4caf50;
  border-color: #4caf50;
}
input:checked + .slider:before {
  transform: translateX(20px);
}
.slider.round {
  border-radius: 24px;
}
.slider.round:before {
  border-radius: 50%;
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
