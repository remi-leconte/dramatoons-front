import axios from 'axios'
import { useAuthStore } from '../stores/auth'

const { apiUrl, stagingAuth } = window.APP_CONFIG

const stagingHeaders = stagingAuth ? { 'X-Staging-Auth': `Basic ${btoa(stagingAuth)}` } : {}

const api = axios.create({
  baseURL: apiUrl,
  withCredentials: true,
  headers: {
    Accept: 'application/ld+json',
    post: { 'Content-Type': 'application/ld+json' },
    put: { 'Content-Type': 'application/ld+json' },
    patch: { 'Content-Type': 'application/merge-patch+json' },
    ...stagingHeaders,
  },
})

export const COVER_BASE_URL = `${api.defaults.baseURL}/upload/cover/`

// Session finie côté API : expirée, coupée, ou déconnectée dans un autre onglet
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      useAuthStore().clear()
    }

    return Promise.reject(error)
  },
)

export default api
