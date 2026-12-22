import type { ProgressState } from './progress'

export type UserSortKey = 'id' | 'login' | 'email' | 'roles' | 'lastLogin'
export type SortByOption = 'added' | 'rating' | 'user_rating' | 'title'
export type SortOrderOption = 'asc' | 'desc'

export interface User {
  '@id'?: string
  id?: number
  login: string
  // Absent pour un compte sans adresse
  email?: string | null
  // Adresse saisie qui attend sa validation ; absente s'il n'y en a pas
  pendingEmail?: string | null
  roles: string[]
  verified?: boolean
  publish?: boolean
  created?: string
  updated?: string | null
  lastLogin?: string | null
  searchSortBy?: SortByOption | null
  searchSortOrder?: SortOrderOption | null
  searchStatus?: ProgressState | '' | null
}

export const createDefaultUser = (): User => ({
  id: undefined,
  login: '',
  email: '',
  roles: [],
  verified: undefined,
  publish: undefined,
  created: undefined,
  updated: undefined,
  lastLogin: undefined,
  searchSortBy: undefined,
  searchSortOrder: undefined,
  searchStatus: undefined,
})

export interface UserUpdatePayload {
  login?: string
  email?: string | null
  plainPassword?: string
  currentPassword?: string
}

export interface LoginPayload {
  login: string
  password: string
}

export interface SessionUser {
  id: number
  login: string
  roles: string[]
  verified: boolean
}

export interface LoginResponse {
  user: SessionUser
}

export interface RegisterPayload {
  email: string | null
  plainPassword: string
  login: string
}

export interface ForgotPasswordPayload {
  email: string
}

export interface MotDePasseFuitePayload {
  login: string
  currentPassword: string
  password: string
}

export interface ResetPasswordPayload {
  token: string
  password: string
}
