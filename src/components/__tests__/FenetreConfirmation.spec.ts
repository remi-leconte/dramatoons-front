import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { confirmer, renoncerAuxDemandes } from '@/services/confirmation'
import { useAuthStore } from '@/stores/auth'
import FenetreConfirmation from '@/components/FenetreConfirmation.vue'
import { simulerDialog } from '@/__tests__/simulerDialog'

const route = await vi.hoisted(async () => {
  const { reactive } = await import('vue')
  return reactive({ path: '/' })
})
vi.mock('vue-router', () => ({ useRoute: () => route }))
vi.mock('@/services/api', () => ({ default: {} }))

const SUPPRIMER = { question: 'Supprimer ce webtoon ?', bouton: 'Supprimer le webtoon' }
const ARRETER = { question: 'Arrêter de suivre ?', bouton: 'Arrêter de suivre' }

enableAutoUnmount(afterEach)

beforeEach(() => {
  simulerDialog()
  route.path = '/'
  setActivePinia(createPinia())
  useAuthStore().setUser({ id: 7, login: 'lecteur', roles: ['ROLE_USER'], verified: true })
})

afterEach(renoncerAuxDemandes)

async function demander() {
  const vue = mount(FenetreConfirmation)
  const reponse = vi.fn<(accepte: boolean) => void>()
  void confirmer(SUPPRIMER).then(reponse)
  await flushPromises()
  return { vue, reponse }
}
type Vue = Awaited<ReturnType<typeof demander>>['vue']
const element = (vue: Vue) => vue.get('dialog').element as HTMLDialogElement

describe('FenetreConfirmation', () => {
  it('ne montre rien sans demande', () => {
    expect(mount(FenetreConfirmation).find('dialog').exists()).toBe(false)
  })

  it('ouvre la question, avec « Annuler » en premier et le bouton qui nomme l’action', async () => {
    const { vue, reponse } = await demander()

    expect(element(vue).open).toBe(true)
    expect(vue.get('p').text()).toBe(SUPPRIMER.question)
    expect(vue.findAll('button').map((b) => b.text())).toEqual(['Annuler', SUPPRIMER.bouton])
    expect(reponse).not.toHaveBeenCalled()
  })

  it('le bouton de l’action confirme', async () => {
    const { vue, reponse } = await demander()
    await vue.get('.btn-primary').trigger('click')
    await flushPromises()

    expect(reponse).toHaveBeenCalledExactlyOnceWith(true)
    expect(vue.find('dialog').exists()).toBe(false)
  })

  it.each<[string, (vue: Vue) => unknown]>([
    ['« Annuler »', (vue) => vue.get('.btn-secondary').trigger('click')],
    // Le navigateur ferme lui-même la fenêtre, sans réponse
    ['la touche Échap', (vue) => element(vue).close()],
    ['un clic à côté', (vue) => vue.get('dialog').trigger('click')],
    ['un changement de page', () => (route.path = '/profile')],
    ['la fin de la session', () => useAuthStore().clear()],
  ])('%s renonce à l’action', async (_, renoncer) => {
    const { vue, reponse } = await demander()
    await renoncer(vue)
    await flushPromises()

    expect(reponse).toHaveBeenCalledExactlyOnceWith(false)
    expect(vue.find('dialog').exists()).toBe(false)
  })

  it('un clic sur la question ne la ferme pas', async () => {
    const { vue, reponse } = await demander()
    await vue.get('p').trigger('click')
    await flushPromises()

    expect(element(vue).open).toBe(true)
    expect(reponse).not.toHaveBeenCalled()
  })

  it('une seconde question attend la réponse à la première, et ne reprend pas cette réponse', async () => {
    const { vue, reponse } = await demander()
    const seconde = vi.fn<(accepte: boolean) => void>()
    void confirmer(ARRETER).then(seconde)
    await flushPromises()
    expect(vue.get('p').text()).toBe(SUPPRIMER.question)

    await vue.get('.btn-primary').trigger('click')
    await flushPromises()
    expect(reponse).toHaveBeenCalledExactlyOnceWith(true)
    expect(vue.get('p').text()).toBe(ARRETER.question)
    expect(element(vue).open).toBe(true)
    expect(seconde).not.toHaveBeenCalled()

    element(vue).close()
    await flushPromises()
    expect(seconde).toHaveBeenCalledExactlyOnceWith(false)
  })
})
