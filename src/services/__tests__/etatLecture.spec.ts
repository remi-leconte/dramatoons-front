import { describe, expect, it } from 'vitest'
import { LIBELLES_ETAT, libelleEtat } from '@/services/etatLecture'

describe('LIBELLES_ETAT (états de lecture affichés)', () => {
  it('donne le nom de chaque état, dans l’ordre des choix proposés', () => {
    expect(Object.entries(LIBELLES_ETAT)).toEqual([
      ['reading', 'En cours'],
      ['pause', 'En pause'],
      ['break', 'Pas intéressé'],
      ['completed', 'Terminé'],
    ])
  })
})

describe('libelleEtat (état d’un suivi)', () => {
  it('donne le nom de l’état', () => {
    expect(libelleEtat('break')).toBe('Pas intéressé')
  })

  it.each([
    ['null', null],
    ['absent', undefined],
    ['vide', '' as const],
  ])('ne donne rien pour un état %s', (_cas, etat) => {
    expect(libelleEtat(etat)).toBe('')
  })
})
