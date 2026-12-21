import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PrivacyPolicyView from '@/views/PrivacyPolicyView.vue'

describe('PrivacyPolicyView (politique de confidentialité)', () => {
  it("cite les navigateurs de l'extension sans nommer Edge ni Brave", () => {
    const texte = mount(PrivacyPolicyView, { global: { stubs: { RouterLink: true } } }).text()

    expect(texte).not.toMatch(/edge|brave/i)
    expect(texte).toContain('Firefox, Chrome et les autres navigateurs basés sur Chromium')
  })

  it('présente l’adresse e-mail comme facultative, pour récupérer le mot de passe, et plus comme un identifiant', () => {
    const texte = mount(PrivacyPolicyView, { global: { stubs: { RouterLink: true } } }).text()

    expect(texte).toContain(
      "nom d'utilisateur, et adresse e-mail si vous la donnez (elle sert à récupérer votre mot de passe)",
    )
    expect(texte).not.toContain('Identifiants de connexion')
  })
})
