import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ChampChapitre from '@/components/ChampChapitre.vue'

function monter(modelValue: number | null = 12) {
  const vue = mount(ChampChapitre, { props: { modelValue } })
  return { vue, champ: vue.get('input') }
}

describe('ChampChapitre (champ du chapitre lu)', () => {
  it('ouvre le clavier numérique, sans être un champ « number » que les flèches et la molette modifient', () => {
    const { champ } = monter()

    expect(champ.attributes('type')).toBe('text')
    expect(champ.attributes('inputmode')).toBe('numeric')
  })

  it.each(['12,', '12.', '-12', '12e', '12+', '12 ', '12,5', 'chapitre 40', '１２'])(
    'refuse « %s » en entier : le champ garde sa valeur et rien n’est transmis',
    async (saisie) => {
      const { vue, champ } = monter()

      await champ.setValue(saisie)

      expect(champ.element.value).toBe('12')
      expect(vue.emitted('update:modelValue')).toBeUndefined()
    },
  )

  it.each([
    ['é', true],
    [',', true],
    ['5', false],
  ])('à la frappe de « %s », bloque avant l’écriture : %s', (data, bloquee) => {
    const { champ } = monter()
    const frappe = new InputEvent('beforeinput', {
      inputType: 'insertText',
      data,
      cancelable: true,
    })

    champ.element.dispatchEvent(frappe)

    expect(frappe.defaultPrevented).toBe(bloquee)
  })

  it('reste vide quand un caractère est refusé dans un champ vide', async () => {
    const { vue, champ } = monter(null)

    await champ.setValue('-')

    expect(champ.element.value).toBe('')
    expect(vue.emitted('update:modelValue')).toBeUndefined()
  })

  it.each([
    ['7', 7],
    ['0', 0],
    ['', null],
  ])('transmet « %s » sous la forme %s', async (saisie, attendu) => {
    const { vue, champ } = monter()

    await champ.setValue(saisie)

    expect(vue.emitted('update:modelValue')).toEqual([[attendu]])
  })
})
