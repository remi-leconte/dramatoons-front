import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import WebtoonUserProgressForm from '@/components/modal/WebtoonUserProgressForm.vue'

describe('WebtoonUserProgressForm (état du suivi dans la fenêtre d’un webtoon)', () => {
  it('propose les quatre états dans l’ordre, avec leur couleur, et marque l’état actuel', async () => {
    const progress = { bookmark: null, rate: null, state: 'pause' as string | null }
    const vue = mount(WebtoonUserProgressForm, { props: { progress } })

    const choix = vue.findAll('.status-pills .pill-btn')
    expect(choix.map((bouton) => bouton.text())).toEqual([
      'En cours',
      'En pause',
      'Pas intéressé',
      'Terminé',
    ])
    const classes = ['pill-reading', 'pill-pause', 'pill-break', 'pill-completed']
    classes.forEach((classe, i) => expect(choix[i]!.classes()).toContain(classe))
    expect(choix.map((bouton) => bouton.classes().includes('active'))).toEqual([
      false,
      true,
      false,
      false,
    ])

    await choix[2]!.trigger('click')
    expect(progress.state).toBe('break')
    expect(vue.emitted('change')).toHaveLength(1)
  })
})
