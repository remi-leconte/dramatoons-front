import { vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import api from '@/services/api'

/** Paramètres de la dernière demande de liste ; `api.get` doit être simulé par le test. */
export function derniersParametres() {
  const url = String(vi.mocked(api.get).mock.lastCall?.[0])
  return new URLSearchParams(url.split('?')[1])
}

export async function cliquerColonne(vue: VueWrapper, libelle: string) {
  const colonne = vue.findAll('th.sortable').find((th) => th.text().startsWith(libelle))
  if (!colonne) throw new Error(`Colonne ${libelle} introuvable`)
  await colonne.trigger('click')
  await flushPromises()
}
