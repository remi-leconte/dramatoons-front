import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import StatusSelect from '@/components/card/StatusSelect.vue'

const ETATS = [
  ['reading', 'En cours', 'status-reading'],
  ['pause', 'En pause', 'status-paused'],
  ['break', 'Pas intéressé', 'status-disinterested'],
  ['completed', 'Terminé', 'status-completed'],
] as const

describe('StatusSelect (état du suivi sur une carte)', () => {
  it.each(ETATS)(
    'affiche l’état %s sous le nom « %s », avec sa couleur',
    (state, libelle, classe) => {
      const bouton = mount(StatusSelect, { props: { state } }).get('.status-pill-btn')

      expect(bouton.text()).toBe(libelle)
      expect(bouton.attributes('title')).toBe(`Statut : ${libelle}`)
      expect(bouton.classes()).toContain(classe)
    },
  )

  it('n’affiche aucun nom sans état', () => {
    const bouton = mount(StatusSelect, { props: { state: null } }).get('.status-pill-btn')

    expect(bouton.text()).toBe('')
    expect(bouton.attributes('title')).toBe('Sélectionner un statut')
    expect(bouton.classes()).toContain('status-none')
  })

  it('propose les quatre états dans l’ordre, et rend celui choisi, ou null pour l’état actuel', async () => {
    const vue = mount(StatusSelect, { props: { state: 'pause' } })
    const ouvrir = () => vue.get('.status-pill-btn').trigger('click')
    await ouvrir()

    const choix = vue.findAll('.pill-option')
    expect(choix.map((bouton) => bouton.text())).toEqual(ETATS.map(([, libelle]) => libelle))
    ETATS.forEach(([, , classe], i) => expect(choix[i]!.classes()).toContain(classe))
    expect(choix.map((bouton) => bouton.classes().includes('active'))).toEqual([
      false,
      true,
      false,
      false,
    ])

    await choix[2]!.trigger('click')
    await ouvrir()
    await vue.findAll('.pill-option')[1]!.trigger('click')
    expect(vue.emitted('update:state')).toEqual([['break'], [null]])
  })
})
