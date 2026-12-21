import { describe, expect, it } from 'vitest'
import { erreurDeLongueur } from '@/services/motDePasse'

describe('erreurDeLongueur (règles de longueur d’un nouveau mot de passe)', () => {
  it('refuse 14 caractères et accepte 15', () => {
    expect(erreurDeLongueur('a'.repeat(14))).toBe(
      'Le mot de passe doit contenir au moins 15 caractères.',
    )
    expect(erreurDeLongueur('a'.repeat(15))).toBe('')
  })

  it('accepte 1 000 caractères et refuse 1 001', () => {
    expect(erreurDeLongueur('a'.repeat(1000))).toBe('')
    expect(erreurDeLongueur('a'.repeat(1001))).toBe(
      'Le mot de passe doit contenir au plus 1 000 caractères.',
    )
  })

  it('compte un emoji pour un caractère, comme l’API', () => {
    expect(erreurDeLongueur('📖'.repeat(15))).toBe('')
    expect(erreurDeLongueur('📖'.repeat(1000))).toBe('')
    expect(erreurDeLongueur('📖'.repeat(8))).not.toBe('')
  })

  it('compte une lettre tapée suivie de son accent pour un caractère, comme l’API', () => {
    expect('é'.repeat(14).normalize('NFD')).toHaveLength(28)
    expect(erreurDeLongueur('é'.repeat(14).normalize('NFD'))).toBe(
      'Le mot de passe doit contenir au moins 15 caractères.',
    )
    expect(erreurDeLongueur('é'.repeat(15).normalize('NFD'))).toBe('')
  })

  it('accepte une phrase de passe avec espaces et accents, sans autre règle', () => {
    expect(erreurDeLongueur(' le héros lit le soir ')).toBe('')
  })
})
