import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import DashboardFilterBar from '@/components/dashboard/DashboardFilterBar.vue'

describe('DashboardFilterBar (filtres d’état)', () => {
  it('propose les quatre états dans l’ordre, marque ceux choisis ou exclus, et rend celui cliqué', async () => {
    const vue = mount(DashboardFilterBar, {
      props: {
        title: '',
        includedStatuses: ['reading'],
        excludedStatuses: ['break'],
        sortBy: 'title',
        sortOrder: 'asc',
        sortOptions: [],
        isFilterVisible: true,
      },
    })

    const filtres = vue.findAll('.filter-left .filter-pill')
    expect(filtres.map((filtre) => filtre.get('span:last-child').text())).toEqual([
      'En cours',
      'En pause',
      'Pas intéressé',
      'Terminé',
    ])
    expect(filtres.map((filtre) => filtre.classes().includes('is-included'))).toEqual([
      true,
      false,
      false,
      false,
    ])
    expect(filtres.map((filtre) => filtre.classes().includes('is-excluded'))).toEqual([
      false,
      false,
      true,
      false,
    ])

    await filtres[3]!.trigger('click')
    expect(vue.emitted('cycleStatus')).toEqual([['completed']])
  })
})
