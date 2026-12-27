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

  it('présente les journaux du serveur : contenu, raison et durée', () => {
    const texte = mount(PrivacyPolicyView, { global: { stubs: { RouterLink: true } } })
      .text()
      .replace(/\s+/g, ' ')

    expect(texte).toContain(
      "pour chaque visite, votre adresse IP, la date et l'heure, la page demandée, la réponse du site et le type de navigateur",
    )
    expect(texte).toContain(
      "peuvent contenir votre adresse IP, votre nom d'utilisateur, votre adresse e-mail et l'adresse complète de la page demandée et de celle d'où vous venez",
    )
    expect(texte).toContain(
      "Les échanges de l'extension avec Dramatoons sont notés de la même façon",
    )
    expect(texte).toContain('uniquement à la sécurité du site')
    expect(texte).toContain('comprendre ses pannes')
    expect(texte).toContain('gardés 6 mois au plus')
  })
})
