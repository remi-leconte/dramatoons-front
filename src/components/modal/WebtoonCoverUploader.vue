<script setup lang="ts">
import { ref, watch, computed, type PropType } from 'vue'

const props = defineProps({
  imageUrl: { type: String as PropType<string | null>, default: null },
  isEditable: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  title: { type: String, default: '' },
  blockedAt: { type: String as PropType<string | null>, default: null },
})

const emit = defineEmits<{
  (e: 'file-selected', file: File): void
}>()

const MAX_COVER_SIZE = 1_000_000

const fileInputRef = ref<HTMLInputElement | null>(null)
const previewImage = ref<string | null>(null)
const hasImageError = ref(false)

watch(
  () => props.imageUrl,
  () => {
    hasImageError.value = false
  },
)

const canUpload = computed(() => props.isEditable && !props.blockedAt)
const blockedDate = computed(() =>
  props.blockedAt ? new Intl.DateTimeFormat('fr-FR').format(new Date(props.blockedAt)) : '',
)

const currentImageUrl = computed(() => {
  if (previewImage.value) return previewImage.value
  return props.imageUrl
})

const handleClick = () => {
  if (canUpload.value && !props.disabled && fileInputRef.value) {
    fileInputRef.value.click()
  }
}

const handleFileChange = (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (file && (file.type !== 'image/jpeg' || file.size > MAX_COVER_SIZE)) {
    alert('La couverture doit être une image JPEG de 1 Mo au maximum.')
    target.value = ''
    return
  }
  if (file) {
    hasImageError.value = false
    previewImage.value = URL.createObjectURL(file)
    emit('file-selected', file)
  }
}

const oublierFichier = () => {
  previewImage.value = null
  if (fileInputRef.value) fileInputRef.value.value = ''
}

defineExpose({ oublierFichier })
</script>

<template>
  <div class="modal-left">
    <div
      class="image-container"
      :class="{ 'is-clickable': canUpload && !disabled, 'is-disabled': disabled }"
      @click="handleClick"
    >
      <img
        v-if="currentImageUrl && !hasImageError"
        :src="currentImageUrl"
        :alt="title || 'Webtoon cover'"
        @error="hasImageError = true"
      />
      <div v-else class="cover-placeholder">
        <span class="placeholder-text">{{ title || 'Sans image' }}</span>
      </div>

      <div v-if="canUpload" class="image-overlay">
        <span>{{
          currentImageUrl && !hasImageError ? "Changer l'image" : 'Ajouter une image'
        }}</span>
      </div>
    </div>

    <p v-if="isEditable && blockedAt" class="blocked-notice">
      Couverture retirée le {{ blockedDate }} à la demande d'un ayant droit. Aucune couverture ne
      peut être ajoutée.
    </p>

    <input
      v-if="canUpload"
      ref="fileInputRef"
      type="file"
      accept="image/jpeg"
      hidden
      @change="handleFileChange"
    />
  </div>
</template>

<style scoped>
.modal-left {
  align-self: center;
  width: 140px;
}
.image-container {
  position: relative;
  width: 100%;
  aspect-ratio: 2 / 3;
  border-radius: 6px;
  overflow: hidden;
  background: #252525;
}
.image-container img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.image-container.is-clickable {
  cursor: pointer;
}
.image-container.is-disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.image-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.8rem;
  font-weight: bold;
  opacity: 0;
  transition: opacity 0.2s ease;
  text-align: center;
  padding: 5px;
}
.image-container.is-clickable:hover .image-overlay {
  opacity: 1;
}
.blocked-notice {
  margin: 8px 0 0;
  color: #aaa;
  font-size: 0.8rem;
}
</style>
