<template>
  <input
    type="text"
    inputmode="numeric"
    :value="chapitre"
    @beforeinput="refuserLaFrappe"
    @input="saisir"
  />
</template>

<script setup lang="ts">
const chapitre = defineModel<number | null>()

const NON_CHIFFRE = /[^0-9]/

// Bloquée avant l'écriture, la frappe refusée laisse le curseur et la sélection en place. Certains claviers de
// téléphone ne permettent pas de la bloquer : saisir() la refuse alors après coup, comme un collage
const refuserLaFrappe = (event: Event) => {
  const { inputType, data } = event as InputEvent
  if (inputType === 'insertText' && NON_CHIFFRE.test(data ?? '')) event.preventDefault()
}

const saisir = (event: Event) => {
  const champ = event.target as HTMLInputElement
  if (NON_CHIFFRE.test(champ.value)) {
    // Ne pas retirer seulement les caractères refusés : « 12,5 » collé deviendrait 125
    champ.value = String(chapitre.value ?? '')
    return
  }
  chapitre.value = champ.value === '' ? null : Number(champ.value)
}
</script>
