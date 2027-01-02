import { describe, expect, it } from 'vitest'
import { formaterDateHeure } from '@/services/date'

describe('formaterDateHeure (dates de l’administration)', () => {
  it.each([
    ['un texte', '2026-11-02T09:05:07'],
    ['une date', new Date(2026, 10, 2, 9, 5, 7)],
  ])('affiche le jour et l’heure depuis %s', (_cas, date) => {
    expect(formaterDateHeure(date)).toBe('02/11/2026 09:05:07')
  })

  it.each([
    ['null', null],
    ['absente', undefined],
    ['vide', ''],
  ])('affiche un tiret pour une date %s', (_cas, date) => {
    expect(formaterDateHeure(date)).toBe('-')
  })
})
