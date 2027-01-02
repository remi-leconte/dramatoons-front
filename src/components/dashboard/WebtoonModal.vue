// Gère la modale d'édition/création/suppression
<script setup lang="ts">
import type { Progress, Webtoon, WebtoonPayload, WebtoonTitle } from '@/types'
import api from '../../services/api.ts'
import { coverUrl } from '../../services/cover'
import { ref, computed, watch, nextTick, type PropType } from 'vue'
import { NavigationFailureType, isNavigationFailure, useRouter } from 'vue-router'
import { isAxiosError } from 'axios'
import { useAuthStore } from '../../stores/auth.ts'
import { useWebtoonsStore } from '@/stores/webtoons'
import { useEmailValide } from '@/composables/useEmailValide'
import { createDefaultProgress, isEmptyProgress } from '@/types/progress'
import {
  saveProgress,
  confirmLeaving,
  leavesUnpublished,
  losesAccessWithoutProgress,
} from '@/composables/dashboard/useWebtoonProgress'
import { createDefaultWebtoon } from '@/types/webtoon'
import WebtoonCoverUploader from './../modal/WebtoonCoverUploader.vue'
import WebtoonUserProgressForm from './../modal/WebtoonUserProgressForm.vue'
import { confirmer } from '@/services/confirmation'
import { signalerErreur } from '@/services/suiviErreurs'
import { messageDuChamp } from '@/services/validation'

const props = defineProps({
  webtoon: {
    type: Object as PropType<Webtoon | null>,
    default: null,
  },
  // Page d'accueil : la fenêtre se manipule comme pour un simple lecteur connecté, sans rien enregistrer
  demo: {
    type: Boolean,
    default: false,
  },
  // Couverture d'exemple, qui ne vient pas de l'API
  cover: {
    type: String as PropType<string | null>,
    default: null,
  },
})
// `saved` : seulement en démo. Hors démo, la fenêtre écrit elle-même dans le store ce que l'API a accepté : fermée avant
// la réponse, ses événements ne seraient plus transmis
const emit = defineEmits(['close', 'saved', 'created'])
const authStore = useAuthStore()
const echange = useWebtoonsStore().commencerEchange()
const router = useRouter()

const localWebtoon = ref<Webtoon | null>(null)
const isEditMode = computed(() => !!localWebtoon.value?.id)
const loading = ref(false)
const isSaving = ref(false)
const isCreating = computed(() => isSaving.value && !isEditMode.value)
const errorMessage = ref('')
const selectedFile = ref<File | null>(null)
const coverUploader = ref<InstanceType<typeof WebtoonCoverUploader> | null>(null)
const isEditingTitle = ref(false)
const titleInputRef = ref<HTMLInputElement | null>(null)

// Gestion des titres secondaires
const newSecondaryTitle = ref('')
const editingSecondaryId = ref<number | null>(null)
const editingSecondaryText = ref('')
const isAddingSecondaryTitle = ref(false)
const isSendingSecondaryTitle = ref(false)
const canAddSecondaryTitle = computed(() => !isCreating.value && !isSendingSecondaryTitle.value)
const addSecondaryInputRef = ref<HTMLInputElement | null>(null)

let debounceTimer: ReturnType<typeof setTimeout> | null = null
// Suite des enregistrements automatiques en cours
let currentSave: Promise<void> | null = null
let changedDuringSave = false
// Rendu quand le lecteur renonce à arrêter de suivre un webtoon auquel il n'aurait plus accès
let savedProgress: Progress = createDefaultProgress()

const bannerUrl = computed(
  () => props.cover ?? coverUrl(localWebtoon.value?.image, localWebtoon.value?.updated),
)
const isModo = computed(() => !props.demo && authStore.isModo)
const showProgress = computed(() => props.demo || authStore.isAuthenticated)
const hasBannerError = ref(false)
watch(bannerUrl, () => {
  hasBannerError.value = false
})

// Calculé par l'API, qui voit tous les suivis (« Pas intéressé » compris), contrairement à readersCount
const canEdit = computed(() => !isEditMode.value || localWebtoon.value?.canEdit === true)
const canDelete = computed(
  () =>
    isEditMode.value && canEdit.value && (!localWebtoon.value?.coverBlockedAt || authStore.isAdmin),
)
const canAdminister = computed(() => isModo.value && !!localWebtoon.value?.id)

const { exigerEmailValide } = useEmailValide()
// Les commandes de modification restent affichées sans email validé, mais mènent au profil
const emailAValider = computed(() => isEditMode.value && canEdit.value && !authStore.emailValide)
const redirigerSiEmailAValider = (): boolean => {
  if (!emailAValider.value) return false
  exigerEmailValide()
  emit('close')
  return true
}
// Pour les commandes qui agissent dès le clic (case à cocher, choix d'un fichier)
const bloquerSansEmailValide = (event: Event) => {
  if (!emailAValider.value) return
  event.preventDefault()
  event.stopPropagation()
  redirigerSiEmailAValider()
}

const copyOf = <T,>(value: T): T => JSON.parse(JSON.stringify(value))

const takeComputedFields = (target: Webtoon, source: Webtoon) => {
  target.image = source.image
  target.coverBlockedAt = source.coverBlockedAt
  target.updated = source.updated
  target.averageRating = source.averageRating
  target.readersCount = source.readersCount
  target.canEdit = source.canEdit
  target.creator = source.creator
  target.publish = source.publish
}

watch(
  () => props.webtoon,
  (newWebtoon) => {
    // Exemplaire du store remplacé (enregistrement de cette fenêtre, réponse d'une liste) : la saisie en cours est gardée
    if (newWebtoon?.id && newWebtoon.id === localWebtoon.value?.id) {
      takeComputedFields(localWebtoon.value, newWebtoon)
      return
    }

    if (newWebtoon) {
      // Limite acceptée : un changement pas encore écrit dans le store (autre fenêtre avant la réponse de l'API, chapitre
      // de la vignette avant son envoi) manque à cette copie, qui renverra l'ancienne valeur au prochain enregistrement
      const cloned = copyOf(newWebtoon)
      if (!cloned.userProgress) {
        cloned.userProgress = createDefaultProgress()
      }
      if (!cloned.secondaryTitles) {
        cloned.secondaryTitles = []
      } else if (!Array.isArray(cloned.secondaryTitles)) {
        cloned.secondaryTitles = Object.values(cloned.secondaryTitles)
      }
      localWebtoon.value = cloned
    } else {
      localWebtoon.value = createDefaultWebtoon()
      isEditingTitle.value = true
    }

    savedProgress = copyOf(localWebtoon.value.userProgress ?? createDefaultProgress())
    errorMessage.value = ''
    selectedFile.value = null
    newSecondaryTitle.value = ''
    editingSecondaryId.value = null
    isAddingSecondaryTitle.value = false
  },
  { immediate: true },
)

const onTitleInput = () => {
  // Entrée pendant la création a pu demander sa fermeture, qui couperait la frappe reprise depuis
  isEditingTitle.value = true
  onFieldChanged()
}

const startEditingTitle = () => {
  if (redirigerSiEmailAValider()) return
  isEditingTitle.value = true
  nextTick(() => {
    titleInputRef.value?.focus()
  })
}

const startAddingSecondaryTitle = () => {
  if (redirigerSiEmailAValider()) return
  isAddingSecondaryTitle.value = true
  nextTick(() => {
    addSecondaryInputRef.value?.focus()
  })
}

const cancelAddingSecondaryTitle = () => {
  isAddingSecondaryTitle.value = false
  newSecondaryTitle.value = ''
}

const isTitleMissing = () => !localWebtoon.value?.title.title?.trim()

const warnIfTitleMissing = () => {
  if (isTitleMissing()) errorMessage.value = 'Le titre est obligatoire.'
}

const transmettreTitresSecondaires = () => {
  const { id, secondaryTitles } = localWebtoon.value ?? {}
  if (id !== undefined && secondaryTitles) {
    echange.modifier(id, { secondaryTitles: copyOf(secondaryTitles) })
  }
}

// Ajouter un titre secondaire
const addSecondaryTitle = async () => {
  const titleVal = newSecondaryTitle.value.trim()
  if (!titleVal || !localWebtoon.value || !canAddSecondaryTitle.value) return

  if (!Array.isArray(localWebtoon.value.secondaryTitles)) {
    localWebtoon.value.secondaryTitles = localWebtoon.value.secondaryTitles
      ? Object.values(localWebtoon.value.secondaryTitles)
      : []
  }

  if (!isEditMode.value) {
    localWebtoon.value.secondaryTitles.push({ title: titleVal })
    newSecondaryTitle.value = ''
    isAddingSecondaryTitle.value = false
    warnIfTitleMissing()
    return
  }

  errorMessage.value = ''
  isSendingSecondaryTitle.value = true
  isSaving.value = true
  try {
    const response = await api.post<WebtoonTitle>('/webtoon_titles', {
      title: titleVal,
      webtoon: `/webtoons/${localWebtoon.value.id}`,
    })
    localWebtoon.value.secondaryTitles.push(response.data)
    if (newSecondaryTitle.value.trim() === titleVal) {
      newSecondaryTitle.value = ''
      isAddingSecondaryTitle.value = false
    }
    transmettreTitresSecondaires()
  } catch (err) {
    signalerErreur(err)
    errorMessage.value = "Erreur lors de l'ajout du titre secondaire."
  } finally {
    isSendingSecondaryTitle.value = false
    isSaving.value = false
  }
}

// Édition d'un titre secondaire
const startEditingSecondary = (st: WebtoonTitle) => {
  if (redirigerSiEmailAValider()) return
  if (!st.id) return
  editingSecondaryId.value = st.id
  editingSecondaryText.value = st.title
}

const saveSecondaryTitle = async (st: WebtoonTitle) => {
  const sentText = editingSecondaryText.value
  if (!sentText.trim() || !st.id) return

  errorMessage.value = ''
  isSaving.value = true
  try {
    const response = await api.patch<WebtoonTitle>(`/webtoon_titles/${st.id}`, {
      title: sentText.trim(),
    })
    st.title = response.data.title
    if (editingSecondaryId.value === st.id && editingSecondaryText.value === sentText) {
      editingSecondaryId.value = null
    }
    transmettreTitresSecondaires()
  } catch (err) {
    signalerErreur(err)
    errorMessage.value = 'Erreur lors de la modification du titre.'
  } finally {
    isSaving.value = false
  }
}

// Suppression d'un titre secondaire
const removeSecondaryTitle = async (st: WebtoonTitle) => {
  if (!localWebtoon.value || redirigerSiEmailAValider()) return

  if (!Array.isArray(localWebtoon.value.secondaryTitles)) {
    localWebtoon.value.secondaryTitles = localWebtoon.value.secondaryTitles
      ? Object.values(localWebtoon.value.secondaryTitles)
      : []
  }

  if (isEditMode.value && st.id) {
    errorMessage.value = ''
    isSaving.value = true
    try {
      await api.delete(`/webtoon_titles/${st.id}`, { responseType: 'text' })
      localWebtoon.value.secondaryTitles = localWebtoon.value.secondaryTitles.filter(
        (title) => title.id !== st.id,
      )
      transmettreTitresSecondaires()
    } catch (err) {
      signalerErreur(err)
      errorMessage.value = 'Erreur lors de la suppression du titre.'
    } finally {
      isSaving.value = false
    }
  } else {
    localWebtoon.value.secondaryTitles.splice(localWebtoon.value.secondaryTitles.indexOf(st), 1)
  }
}

const validateInputs = () => {
  if (!localWebtoon.value?.userProgress) return
  const progress = localWebtoon.value.userProgress

  if (progress.rate !== null && progress.rate !== undefined) {
    if (isNaN(progress.rate)) progress.rate = null
    else progress.rate = Math.min(10, Math.max(0, progress.rate))
  }
}

const createWebtoon = async (webtoon: Webtoon) => {
  const webtoonPayload: Omit<WebtoonPayload, 'publish'> = {
    title: { ...webtoon.title },
    status: webtoon.status,
  }

  const { data: createdWebtoon } = await api.post<Webtoon>('/webtoons', webtoonPayload)

  const createdTitles: WebtoonTitle[] = []
  for (const sec of webtoon.secondaryTitles ?? []) {
    const { data } = await api.post<WebtoonTitle>('/webtoon_titles', {
      title: sec.title,
      webtoon: `/webtoons/${createdWebtoon.id}`,
    })
    createdTitles.push(data)
  }

  if (selectedFile.value) {
    const formData = new FormData()
    formData.append('file', selectedFile.value)
    const coverResponse = await api.post(`/webtoons/${createdWebtoon.id}/cover`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    createdWebtoon.image = coverResponse.data.image || createdWebtoon.image
  }

  if (authStore.isAuthenticated && webtoon.userProgress && !isEmptyProgress(webtoon.userProgress)) {
    const progress = { ...webtoon.userProgress }
    await saveProgress(createdWebtoon.id, progress)
    createdWebtoon.userProgress = progress
    webtoon.userProgress.id = progress.id
    savedProgress = { ...progress }
  }

  createdWebtoon.secondaryTitles = createdTitles

  // La fenêtre devient celle d'un webtoon existant, en gardant ce qui a été saisi pendant la création
  webtoon.id = createdWebtoon.id
  webtoon.title = { ...createdWebtoon.title, title: webtoon.title.title }
  webtoon.secondaryTitles = copyOf(createdTitles)
  takeComputedFields(webtoon, createdWebtoon)

  emit('created', copyOf(createdWebtoon))
}

// Renvoie faux si aucun autre enregistrement ne doit suivre celui-ci
const performAutoSave = async (): Promise<boolean> => {
  const webtoon = localWebtoon.value
  if (!webtoon) return false

  validateInputs()
  errorMessage.value = ''

  if (canEdit.value && isTitleMissing()) {
    warnIfTitleMissing()
    return true
  }

  if (props.demo) {
    emit('saved', copyOf(webtoon))
    return true
  }

  isSaving.value = true
  const isCreation = !isEditMode.value

  try {
    if (isCreation) {
      await createWebtoon(webtoon)
      return true
    }

    const progress = (webtoon.userProgress ||= createDefaultProgress())

    if (leavesUnpublished(webtoon, progress) && !(await confirmLeaving())) {
      webtoon.userProgress = { ...savedProgress }
      return true
    }

    const sentProgress = { ...progress }
    await saveProgress(webtoon.id, progress)
    savedProgress = { ...sentProgress, id: progress.id }
    if (webtoon.id !== undefined) echange.accepterSuivi(webtoon.id, savedProgress)

    // Sans email validé, l'API refuserait : titre et statut n'ont pas pu changer
    if (canEdit.value && !emailAValider.value) {
      // Sans la publication, qui ne se gère que dans l'administration : la valeur gardée par la fenêtre
      // y annulerait une publication faite entre-temps
      const webtoonPayload: Omit<WebtoonPayload, 'publish'> = {
        title: { ...webtoon.title },
        status: webtoon.status,
      }

      await api.patch(`/webtoons/${webtoon.id}`, webtoonPayload)
    }

    if (webtoon.id !== undefined && !progress.id && losesAccessWithoutProgress(webtoon)) {
      echange.retirer(webtoon.id)
      emit('close')
      return false
    }

    const refreshedResponse = await api.get<Webtoon>(`/webtoons/${webtoon.id}`)
    echange.remplacer(refreshedResponse.data)
    return true
  } catch (error) {
    signalerErreur(error)
    if (isAxiosError(error)) {
      errorMessage.value = error.response
        ? 'Une erreur est survenue lors de la sauvegarde.'
        : 'Impossible de joindre le serveur.'
    }
    return !isCreation
  } finally {
    isSaving.value = false
  }
}

const onFieldChanged = () => {
  // En démo, rien ne part vers l'API : pas de délai, sinon un changement suivi d'une fermeture rapide serait perdu
  if (props.demo) {
    performAutoSave()
    return
  }
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    saveNow()
  }, 500)
}

// Un enregistrement à la fois : sinon une pause dans la saisie pendant la création crée un second webtoon
const saveNow = () => {
  if (currentSave) {
    changedDuringSave = true
    return
  }
  currentSave = saveUntilUpToDate().finally(() => {
    currentSave = null
  })
}

const saveUntilUpToDate = async () => {
  let canContinue: boolean
  do {
    changedDuringSave = false
    canContinue = await performAutoSave()
  } while (canContinue && changedDuringSave)

  if (!canContinue && debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
}

// Limite acceptée : seule la sauvegarde automatique (suivi, titre principal, statut) est attendue ; un envoi de
// couverture ou de titre secondaire encore en cours peut manquer dans la fiche, et son échec n'est pas affiché
const openAdministration = async () => {
  const id = localWebtoon.value?.id
  if (!id) return

  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
    saveNow()
  }
  // Sinon l'administration relirait le webtoon d'avant
  if (currentSave) {
    await currentSave
    // Rester sur la fenêtre, qui affiche l'erreur de l'enregistrement
    if (errorMessage.value) return
  }

  const failure = await router.push({ name: 'admin-webtoon-detail', params: { id } })
  // Navigation refusée (session impossible à charger) : le modérateur reste sur sa page, la fenêtre aussi.
  // Déjà sur cette fiche (fenêtre rouverte par la recherche du bandeau) : elle est affichée, la fenêtre se ferme
  if (failure && !isNavigationFailure(failure, NavigationFailureType.duplicated)) return
  // Sur cette même fiche, la page ne change pas : rien d'autre ne fermerait la fenêtre
  emit('close')
}

const handleCoverSelected = async (file: File) => {
  selectedFile.value = file
  if (!isEditMode.value) warnIfTitleMissing()
  if (isEditMode.value && localWebtoon.value?.id) {
    errorMessage.value = ''
    isSaving.value = true
    try {
      const formData = new FormData()
      formData.append('file', file)
      const coverResponse = await api.post(`/webtoons/${localWebtoon.value.id}/cover`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      localWebtoon.value.image = coverResponse.data.image || localWebtoon.value.image
      localWebtoon.value.updated = new Date().toISOString()
      const { id, image, updated } = localWebtoon.value
      if (id !== undefined) echange.modifier(id, { image, updated })
    } catch (e) {
      signalerErreur(e)
      coverUploader.value?.oublierFichier()
      errorMessage.value = messageDuChamp(e, 'file') || "Erreur lors de l'envoi de l'image."
    } finally {
      isSaving.value = false
    }
  }
}

const deleteWebtoon = async () => {
  if (redirigerSiEmailAValider()) return
  const accepte = await confirmer({
    question:
      'Voulez-vous vraiment supprimer ce webtoon ? Il sera effacé définitivement, avec sa couverture et votre suivi.',
    bouton: 'Supprimer le webtoon',
  })
  if (!accepte) return

  errorMessage.value = ''
  loading.value = true

  try {
    const id = localWebtoon.value?.id
    await api.delete(`/webtoons/${id}`)
    if (id !== undefined) echange.retirer(id)
    emit('close')
  } catch (error) {
    signalerErreur(error)
    if (isAxiosError(error)) {
      errorMessage.value = error.response
        ? 'Une erreur est survenue.'
        : 'Impossible de joindre le serveur.'
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="modal-overlay" @click="emit('close')">
    <div class="modal-container modal-has-banner" @click.stop>
      <div v-if="bannerUrl && !hasBannerError" class="modal-banner">
        <img :src="bannerUrl" alt="" @error="hasBannerError = true" />
        <div class="banner-gradient"></div>
      </div>

      <span v-if="isSaving" class="saving-indicator">Sauvegarde...</span>
      <button class="modal-close" @click="emit('close')">&times;</button>

      <div v-if="localWebtoon" class="modal-content">
        <WebtoonCoverUploader
          ref="coverUploader"
          :image-url="bannerUrl"
          :blocked-at="localWebtoon.coverBlockedAt"
          :title="localWebtoon.title.title"
          :is-editable="canEdit"
          :disabled="isCreating"
          @click.capture="bloquerSansEmailValide"
          @file-selected="handleCoverSelected"
        />

        <div class="modal-right-info">
          <div v-if="errorMessage" class="error-alert">{{ errorMessage }}</div>

          <div class="title-container">
            <div v-if="isEditingTitle || !isEditMode" class="modal-form form-group">
              <div class="field-with-check">
                <input
                  ref="titleInputRef"
                  id="webtoon-title"
                  type="text"
                  v-model="localWebtoon.title.title"
                  placeholder="Titre du webtoon"
                  class="app-input-field input-title-full"
                  @input="onTitleInput"
                  @keyup.enter="isEditingTitle = false"
                />
                <button
                  v-if="isEditMode"
                  type="button"
                  class="btn-confirm-title"
                  title="Valider le titre"
                  @click="isEditingTitle = false"
                >
                  ✓
                </button>
              </div>
            </div>
            <div v-else class="title-display">
              <h2>{{ localWebtoon.title.title }}</h2>
              <button
                v-if="canEdit"
                type="button"
                class="btn-edit-title"
                title="Modifier le titre"
                @click="startEditingTitle"
              >
                Modifier
              </button>
            </div>
          </div>

          <div
            v-if="localWebtoon.secondaryTitles?.length !== 0 || canEdit"
            class="secondary-titles-section"
          >
            <span v-if="localWebtoon.secondaryTitles?.length !== 0" class="section-subtitle"
              >Titres alternatifs :</span
            >
            <div class="titles-list">
              <div
                v-for="(st, idx) in localWebtoon.secondaryTitles"
                :key="st.id || idx"
                class="secondary-title-chip"
              >
                <template v-if="editingSecondaryId === st.id">
                  <input
                    type="text"
                    v-model="editingSecondaryText"
                    class="app-input-field chip-input"
                    @keyup.enter="saveSecondaryTitle(st)"
                  />
                  <button type="button" class="btn-chip-action" @click="saveSecondaryTitle(st)">
                    ✓
                  </button>
                  <button type="button" class="btn-chip-action" @click="editingSecondaryId = null">
                    ✕
                  </button>
                </template>
                <template v-else>
                  <span>{{ st.title }}</span>
                  <button
                    v-if="canEdit && st.id"
                    type="button"
                    class="btn-chip-action"
                    title="Éditer"
                    @click="startEditingSecondary(st)"
                  >
                    ✎
                  </button>
                  <button
                    v-if="canEdit"
                    type="button"
                    class="btn-chip-action btn-delete-chip"
                    title="Supprimer"
                    :disabled="isCreating"
                    @click="removeSecondaryTitle(st)"
                  >
                    ×
                  </button>
                </template>
              </div>

              <div v-if="canEdit" class="secondary-title-chip">
                <template v-if="isAddingSecondaryTitle">
                  <input
                    ref="addSecondaryInputRef"
                    type="text"
                    v-model="newSecondaryTitle"
                    placeholder="Ajouter un titre alternatif..."
                    class="app-input-field chip-input"
                    @keyup.enter="addSecondaryTitle"
                  />
                  <button
                    type="button"
                    class="btn-chip-action"
                    title="Ajouter"
                    :disabled="!canAddSecondaryTitle"
                    @click="addSecondaryTitle"
                  >
                    ✓
                  </button>
                  <button type="button" class="btn-chip-action" @click="cancelAddingSecondaryTitle">
                    ✕
                  </button>
                </template>
                <template v-else>
                  <span class="clickable-placeholder" @click="startAddingSecondaryTitle">
                    Ajouter un titre alternatif...
                  </span>
                </template>
              </div>
            </div>
          </div>

          <div v-if="localWebtoon.status === 'completed' || canEdit" class="toggles-section">
            <div class="toggle-row">
              <span class="toggle-label">
                <span
                  class="status-indicator"
                  :class="{ 'is-completed': localWebtoon.status === 'completed' }"
                ></span>
                Série terminée
              </span>
              <label v-if="canEdit" class="switch" @click.capture="bloquerSansEmailValide">
                <input
                  type="checkbox"
                  :checked="localWebtoon?.status === 'completed'"
                  @change="
                    () => {
                      if (localWebtoon) {
                        localWebtoon.status =
                          localWebtoon.status === 'completed' ? 'ongoing' : 'completed'
                        onFieldChanged()
                      }
                    }
                  "
                />
                <span class="slider round"></span>
              </label>
            </div>
          </div>

          <div
            v-if="isEditMode && localWebtoon.readersCount !== 0 && localWebtoon.readersCount !== 1"
            class="modal-stats"
          >
            <span>⭐ Note Globale : {{ localWebtoon.averageRating || '-' }}</span>
            <span>👤 Lecteurs : {{ localWebtoon.readersCount || 0 }}</span>
          </div>

          <hr class="modal-separator" />

          <WebtoonUserProgressForm
            v-if="showProgress"
            v-model:progress="localWebtoon.userProgress"
            :loading="loading"
            :can-delete="canDelete"
            :can-administer="canAdminister"
            @change="onFieldChanged"
            @delete="deleteWebtoon"
            @administer="openAdministration"
            @validate="validateInputs"
          />
          <div v-else class="modal-auth-notice">
            Connectez-vous pour renseigner votre progression sur ce webtoon.
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-has-banner {
  overflow: hidden;
  padding-top: 0;
}

.modal-banner {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 160px;
  overflow: hidden;
  z-index: 0;
}

.modal-banner img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(20px) brightness(0.6);
  transform: scale(1.2);
}

.banner-gradient {
  position: absolute;
  inset: 0;
  background: linear-gradient(to bottom, rgba(24, 24, 24, 0.2) 0%, var(--bg-dark) 100%);
}

.saving-indicator {
  position: absolute;
  top: 12px;
  left: 15px;
  font-size: 0.8rem;
  color: var(--text-muted);
  font-style: italic;
  z-index: 10;
  background: rgba(0, 0, 0, 0.4);
  padding: 2px 8px;
  border-radius: var(--radius-sm);
}

.modal-close {
  position: absolute;
  top: 8px;
  right: 12px;
  background: rgba(0, 0, 0, 0.4);
  border: none;
  color: #fff;
  font-size: 1.8rem;
  cursor: pointer;
  z-index: 10;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}

.modal-content {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-top: 50px;
}

.modal-right-info {
  flex: 1;
}
.modal-right-info h2 {
  margin: 0 0 8px 0;
  font-size: 1.4rem;
  text-shadow: 0 2px 4px rgba(0, 0, 0, 0.8);
}
.modal-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 15px;
  font-size: 0.85rem;
  color: #ddd;
  margin-top: 10px;
}
.modal-separator {
  border: 0;
  border-top: 1px solid var(--border-color);
  margin: 15px 0;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 18px;
}

.field-with-check {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.input-title-full {
  flex: 1;
  padding: 0 12px;
}

.btn-confirm-title {
  background: transparent;
  border: none;
  color: #4caf50;
  cursor: pointer;
  font-size: 1.2rem;
  font-weight: bold;
  padding: 0 6px;
}

/* Titres secondaires */
.secondary-titles-section {
  margin-bottom: 15px;
}

.section-subtitle {
  font-size: 0.8rem;
  color: var(--text-muted);
  display: block;
  margin-bottom: 6px;
}

.titles-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}

.secondary-title-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid var(--border-input);
  border-radius: 12px;
  padding: 2px 8px;
  font-size: 0.8rem;
}

.chip-input {
  padding: 1px 6px;
  font-size: 0.8rem;
  height: 24px;
}

.clickable-placeholder {
  cursor: pointer;
  color: var(--text-muted);
  font-style: italic;
}

.clickable-placeholder:hover {
  color: var(--text-main);
}

.btn-chip-action {
  background: none;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  font-size: 0.75rem;
  padding: 0 2px;
}

.btn-chip-action:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.btn-chip-action:hover:not(:disabled) {
  color: #fff;
}

.btn-delete-chip:hover:not(:disabled) {
  color: var(--primary-red);
}

.no-titles {
  font-size: 0.8rem;
  color: var(--text-muted);
  font-style: italic;
}

/* Conteneur des Toggles */
.toggles-section {
  display: flex;
  gap: 15px;
  flex-wrap: wrap;
  background-color: rgba(255, 255, 255, 0.03);
  padding: 10px 14px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-input);
  margin-bottom: 15px;
}

.toggle-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.toggle-label {
  font-size: 0.85rem;
  color: #ddd;
  display: flex;
  align-items: center;
  gap: 8px;
}

.status-indicator {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: var(--status-reading);
  display: inline-block;
}

.status-indicator.is-completed {
  background-color: #4caf50;
}

/* Interrupteur On/Off (Switch) */
.switch {
  position: relative;
  display: inline-block;
  width: 38px;
  height: 20px;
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
  background-color: #555555;
  transition: 0.3s;
}

.slider:before {
  position: absolute;
  content: '';
  height: 14px;
  width: 14px;
  left: 3px;
  bottom: 3px;
  background-color: white;
  transition: 0.3s;
}

input:checked + .slider {
  background-color: #4caf50;
}

input:focus + .slider {
  box-shadow: 0 0 1px #4caf50;
}

input:checked + .slider:before {
  transform: translateX(18px);
}

.slider.round {
  border-radius: 20px;
}

.slider.round:before {
  border-radius: 50%;
}

.title-container {
  margin-bottom: 10px;
}

.title-display {
  display: flex;
  align-items: center;
  gap: 10px;
}

.title-display h2 {
  margin: 0;
}

.btn-edit-title {
  background: transparent;
  border: 1px solid var(--border-input);
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  cursor: pointer;
  font-size: 0.75rem;
  padding: 3px 8px;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.btn-edit-title:hover {
  color: var(--text-main);
  background-color: var(--bg-card);
}

@media (min-width: 576px) {
  .modal-content {
    flex-direction: row;
    align-items: flex-start;
    gap: 30px;
  }
}
</style>
