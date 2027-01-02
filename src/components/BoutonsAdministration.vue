<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
</script>

<template>
  <div v-if="authStore.isModo" class="boutons-administration">
    <router-link
      v-if="authStore.isAdmin"
      to="/admin/users"
      class="admin-pill"
      title="Gestion des utilisateurs"
      >Utilisateurs</router-link
    >
    <router-link to="/admin/webtoons" class="admin-pill" title="Gestion des webtoons"
      >Webtoons</router-link
    >
  </div>
</template>

<style scoped>
.boutons-administration {
  display: flex;
  gap: 6px;
  background: #1a1a1a;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid #282828;
}

.admin-pill {
  color: #888;
  text-decoration: none;
  font-size: 0.78rem;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 4px;
  transition: color 0.2s ease;
}

.admin-pill:hover {
  color: #e50914;
}
</style>
