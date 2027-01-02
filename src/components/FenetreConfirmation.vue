<script setup lang="ts">
import { useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { demandeAffichee, renoncerAuxDemandes } from '@/services/confirmation'

const CONFIRME = 'confirme'

const route = useRoute()
const authStore = useAuthStore()
const fenetre = useTemplateRef('fenetre')

watch(fenetre, (element) => element?.showModal(), { flush: 'post' })

watch([() => route.path, () => authStore.userId], renoncerAuxDemandes)
</script>

<template>
  <!-- Une clé par demande : sinon la suivante reprendrait la réponse gardée par l'élément -->
  <dialog
    v-if="demandeAffichee"
    ref="fenetre"
    :key="demandeAffichee.cle"
    class="confirmation"
    aria-labelledby="confirmation-question"
    @click.self="fenetre?.close()"
    @close="demandeAffichee.repondre(fenetre?.returnValue === CONFIRME)"
  >
    <div class="confirmation-contenu">
      <p id="confirmation-question">{{ demandeAffichee.question }}</p>
      <div class="confirmation-actions">
        <button type="button" class="btn-secondary" @click="fenetre?.close()">Annuler</button>
        <button type="button" class="btn-primary" @click="fenetre?.close(CONFIRME)">
          {{ demandeAffichee.bouton }}
        </button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.confirmation {
  width: 90%;
  max-width: 420px;
  padding: 0;
  background: var(--bg-dark);
  border: 1px solid var(--border-input);
  border-radius: var(--radius-lg);
  color: var(--text-main);
}
.confirmation::backdrop {
  background: rgba(0, 0, 0, 0.75);
}
.confirmation-contenu {
  padding: 1.5rem 2rem;
}
.confirmation-contenu p {
  margin: 0;
  line-height: 1.5;
}
.confirmation-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 1.5rem;
}
</style>
