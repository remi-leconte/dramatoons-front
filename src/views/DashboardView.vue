<script setup lang="ts">
import { lockScroll, unlockScroll } from '@/services/scrollLock'
import type { Webtoon, HydraCollection } from '@/types'
import { computed, ref, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import api from '../services/api'
import { useAuthStore } from '../stores/auth'
import { useWebtoonsStore } from '../stores/webtoons'
import { useEmailValide } from '../composables/useEmailValide'

import { useWebtoonSearch } from '../composables/dashboard/useWebtoonSearch.ts'
import { useWebtoonProgress } from '../composables/dashboard/useWebtoonProgress.ts'

import WebtoonCard from '../components/dashboard/WebtoonCard.vue'
import WebtoonModal from '../components/dashboard/WebtoonModal.vue'
import DashboardHeader from '../components/dashboard/DashboardHeader.vue'
import DashboardFilterBar from '../components/dashboard/DashboardFilterBar.vue'
import ScrollToTopButton from '../components/dashboard/ScrollToTopButton.vue'
import { compterOnglet, compterWebtoon } from '@/services/mesure'
import { signalerErreur } from '@/services/suiviErreurs'

const route = useRoute()
const authStore = useAuthStore()
const webtoonsStore = useWebtoonsStore()

const {
  activeTab,
  title,
  includedStatuses,
  excludedStatuses,
  sortBy,
  sortOrder,
  isFilterVisible,
  currentSortOptions,
  cycleStatusFilter,
  toggleSort,
  toggleFilterVisibility,
  buildQueryUrl,
} = useWebtoonSearch()

const { changeStatus, changeBookmark } = useWebtoonProgress()

const webtoonIds = ref<number[]>([])
const webtoons = computed(() => webtoonsStore.lireListe(webtoonIds.value))
const loading = ref(false)
const nextPageUrl = ref<string | null>('/webtoons')
const premierePageRecue = ref(false)
const echec = ref(false)
const observerTarget = ref<HTMLElement | null>(null)
const isCreating = ref(false)
const selectedId = ref<number | null>(null)
const selectedWebtoon = computed(() =>
  selectedId.value === null ? undefined : webtoonsStore.lire(selectedId.value),
)
const isModalOpen = computed(() => isCreating.value || selectedWebtoon.value !== undefined)
let demande = new AbortController()

const fetchWebtoons = async () => {
  if (loading.value || !nextPageUrl.value) return
  loading.value = true
  echec.value = false
  const { signal } = demande
  const echange = webtoonsStore.commencerEchange()
  try {
    const { data } = await api.get<HydraCollection<Webtoon>>(nextPageUrl.value, { signal })
    webtoonIds.value.push(...echange.recevoirListe(data.member))
    nextPageUrl.value = data.view?.next ?? null
    premierePageRecue.value = true
  } catch (error) {
    signalerErreur(error)
    if (!signal.aborted) echec.value = true
  } finally {
    if (!signal.aborted) {
      loading.value = false
      checkAndLoadMore()
    }
  }
}

const resetAndFetchWebtoons = async () => {
  demande.abort()
  demande = new AbortController()
  loading.value = false
  webtoonIds.value = []
  premierePageRecue.value = false
  nextPageUrl.value = buildQueryUrl()
  await fetchWebtoons()
}

// Sans première page, la liste repart de zéro : un webtoon créé depuis l'échec y serait sinon en double
const reessayer = () => (premierePageRecue.value ? fetchWebtoons() : resetAndFetchWebtoons())

const messageEchec = computed(() => {
  if (premierePageRecue.value) return "La suite de la liste n'a pas pu être chargée."
  return activeTab.value === 'bibliotheque'
    ? "Votre bibliothèque n'a pas pu être chargée."
    : "Le catalogue n'a pas pu être chargé."
})

const checkAndLoadMore = () => {
  if (!observerTarget.value || !nextPageUrl.value || loading.value || echec.value) return
  nextTick(() => {
    if (observerTarget.value!.getBoundingClientRect().top <= window.innerHeight) {
      fetchWebtoons()
    }
  })
}

const selectTab = (tab: 'bibliotheque' | 'catalogue') => {
  if (activeTab.value === tab) return
  activeTab.value = tab
  compterOnglet(tab)
  resetAndFetchWebtoons()
}

const { exigerEmailValide } = useEmailValide()

const openCreateModal = () => {
  if (exigerEmailValide()) isCreating.value = true
}

const ouvrirWebtoon = (webtoon: Webtoon) => {
  selectedId.value = webtoon.id ?? null
  compterWebtoon(webtoon)
}

const closeModal = () => {
  isCreating.value = false
  selectedId.value = null
}

// Se ferme aussi quand le webtoon quitte le store : suppression, accès perdu, fin de la session
watch(isModalOpen, (isOpen) => {
  if (isOpen) {
    lockScroll()
    return
  }
  closeModal()
  unlockScroll(authStore.isAuthenticated)
})

const handleWebtoonCreated = (created: Webtoon) => {
  if (created.id === undefined) return
  webtoonsStore.ajouter(created)
  webtoonIds.value.unshift(created.id)
  selectedId.value = created.id
  isCreating.value = false
}

const focusSearchInput = () => {
  const inputEl = document.querySelector('.header-search-input') as HTMLInputElement | null
  if (inputEl) {
    inputEl.focus()
  }
}

watch(
  [title, includedStatuses, excludedStatuses, sortBy, sortOrder],
  () => resetAndFetchWebtoons(),
  { deep: true },
)

watch(
  () => route.query.title,
  (newTitle) => {
    const parsed = (Array.isArray(newTitle) ? newTitle[0] : newTitle) || ''
    if (title.value !== parsed) title.value = parsed
  },
)

let observer: IntersectionObserver | null = null

onMounted(() => {
  resetAndFetchWebtoons()

  observer = new IntersectionObserver(
    ([entry]) => {
      if (entry?.isIntersecting && !echec.value) fetchWebtoons()
    },
    { threshold: 0.1 },
  )

  if (observerTarget.value) observer.observe(observerTarget.value)
})

onUnmounted(() => {
  demande.abort()
  observer?.disconnect()
  unlockScroll(false)
})
</script>

<template>
  <main class="content" :class="{ 'content-dimmed': isModalOpen }">
    <DashboardHeader
      v-if="authStore.isAuthenticated"
      :active-tab="activeTab"
      @select-tab="selectTab"
      @open-create-modal="openCreateModal"
    />

    <DashboardFilterBar
      v-if="authStore.isAuthenticated"
      v-model:title="title"
      :included-statuses="includedStatuses"
      :excluded-statuses="excludedStatuses"
      :sort-by="sortBy"
      :sort-order="sortOrder"
      :sort-options="currentSortOptions"
      :is-filter-visible="isFilterVisible"
      @cycle-status="cycleStatusFilter"
      @toggle-sort="toggleSort"
      @toggle-visibility="toggleFilterVisibility"
    />

    <div v-if="webtoons.length > 0" class="webtoon-grid">
      <WebtoonCard
        v-for="(webtoon, index) in webtoons"
        :key="webtoon.id || index"
        :webtoon="webtoon"
        :changement-refuse="webtoonsStore.changementRefuse(webtoon.id)"
        @click="ouvrirWebtoon(webtoon)"
        @status-change="(newState) => changeStatus(webtoon, newState)"
        @bookmark-change="(newBookmark) => changeBookmark(webtoon, newBookmark)"
      />
    </div>

    <div v-else-if="!loading && !echec" class="empty-library">
      <p v-if="activeTab == 'bibliotheque'">
        Votre bibliothèque est vide, vous pouvez suivre des webtoons via la
        <a href="#" @click.prevent="focusSearchInput">barre de recherche rapide</a>
        ou le
        <a href="#" @click.prevent="selectTab('catalogue')">catalogue</a>.
      </p>
      <p v-else>Aucun résultat pour votre recherche.</p>
    </div>

    <div ref="observerTarget" class="pagination-trigger">
      <div v-if="loading" class="loader-infinite">Chargement des prochains webtoons...</div>
      <div v-if="echec" class="error-alert echec-liste" role="alert">
        <span>{{ messageEchec }}</span>
        <button type="button" class="btn-secondary" @click="reessayer">Réessayer</button>
      </div>
      <p v-if="!nextPageUrl && webtoons.length > 0" class="end-message">Fin.</p>
    </div>
  </main>

  <ScrollToTopButton />

  <WebtoonModal
    v-if="isModalOpen"
    :webtoon="selectedWebtoon"
    @close="closeModal"
    @created="handleWebtoonCreated"
  />
</template>

<style scoped>
.content {
  padding: 2rem 5%;
  transition:
    filter 0.3s ease,
    opacity 0.3s ease;
}

.content-dimmed {
  filter: blur(4px);
  opacity: 0.3;
  pointer-events: none;
}

.webtoon-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 20px 12px;
}

@media (min-width: 480px) {
  .webtoon-grid {
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 25px 15px;
  }
}

.empty-library {
  text-align: center;
  padding: 3rem 1rem;
  color: var(--text-muted, #bbb);
  font-size: 1rem;
}

.empty-library a {
  color: var(--primary-red, #e50914);
  text-decoration: underline;
  cursor: pointer;
}

.empty-library a:hover {
  color: var(--primary-red-hover, #b80710);
}

.pagination-trigger {
  min-height: 100px;
  display: flex;
  justify-content: center;
  align-items: center;
  margin-top: 2rem;
}

.echec-liste {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 12px;
}

.loader-infinite,
.end-message {
  color: #666;
  font-weight: bold;
  font-size: 0.9rem;
  font-style: italic;
}
</style>
