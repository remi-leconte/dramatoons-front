<script setup lang="ts">
import BoutonsAdministration from '@/components/BoutonsAdministration.vue'
</script>

<template>
  <div>
    <BoutonsAdministration class="boutons" />
    <router-view />
  </div>
</template>

<style scoped>
/* Sur un grand écran, même place que sur la page d'accueil ; flottant, pour rester sur la même ligne que le haut de la page */
.boutons {
  float: right;
  margin: calc(2rem + 6.5px) 5% 0 12px;
}
</style>
