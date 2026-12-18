<template>
  <div class="champ-mot-de-passe">
    <div class="saisie">
      <input
        :id="id"
        v-model="motDePasse"
        :type="visible ? 'text' : 'password'"
        :autocomplete="autocomplete"
        :placeholder="placeholder"
        :required="required"
        :disabled="disabled"
        :aria-invalid="erreur ? 'true' : undefined"
        :aria-describedby="erreur ? `${id}-erreur` : undefined"
        autocapitalize="off"
        spellcheck="false"
      />
      <button
        type="button"
        class="basculer"
        :aria-label="visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
        :aria-pressed="visible"
        :aria-controls="id"
        @click="visible = !visible"
      >
        {{ visible ? 'Masquer' : 'Afficher' }}
      </button>
    </div>
    <p v-if="erreur" :id="`${id}-erreur`" class="erreur">{{ erreur }}</p>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'

withDefaults(
  defineProps<{
    id: string
    // new-password là où on choisit un mot de passe : les gestionnaires proposent d'en générer un
    autocomplete: 'new-password' | 'current-password'
    placeholder?: string
    required?: boolean
    disabled?: boolean
    erreur?: string
  }>(),
  { placeholder: '••••••••', required: false, disabled: false, erreur: '' },
)

const motDePasse = defineModel<string>({ required: true })
const visible = ref(false)
</script>

<style scoped>
.saisie {
  position: relative;
}

.saisie input {
  width: 100%;
  padding: 12px 90px 12px 15px;
  background: #2a2a2a;
  border: 1px solid #444;
  border-radius: 4px;
  color: white;
  font-size: 1rem;
  box-sizing: border-box;
  transition: border-color 0.2s;
}

.saisie input:focus {
  outline: none;
  border-color: #e50914;
}

.saisie input[aria-invalid='true'] {
  border-color: #e50914;
}

.basculer {
  position: absolute;
  top: 50%;
  right: 8px;
  transform: translateY(-50%);
  background: none;
  border: none;
  color: #aaa;
  cursor: pointer;
  font-size: 0.8rem;
  font-family: inherit;
  padding: 6px 8px;
}

.basculer:hover,
.basculer:focus-visible {
  color: white;
}

.erreur {
  margin: 6px 0 0 2px;
  color: #e50914;
  font-size: 0.85rem;
  text-align: left;
}
</style>
