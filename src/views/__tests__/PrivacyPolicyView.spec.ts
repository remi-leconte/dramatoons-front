import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { choisirMesure, mesureRefusee } from '@/services/mesure'
import PrivacyPolicyView from '@/views/PrivacyPolicyView.vue'

vi.mock('@/services/mesure', () => ({
  choisirMesure: vi.fn<typeof choisirMesure>(),
  mesureRefusee: vi.fn<typeof mesureRefusee>(),
}))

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

  it('présente le suivi des erreurs : contenu, lieu, raison et durée', () => {
    const texte = mount(PrivacyPolicyView, { global: { stubs: { RouterLink: true } } })
      .text()
      .replace(/\s+/g, ' ')

    expect(texte).toContain('installé sur le serveur de Dramatoons')
    expect(texte).toContain("uniquement à prévenir l'administrateur et à corriger le problème")
    expect(texte).toContain(
      "la date, le message technique de l'erreur, l'endroit du site où elle s'est produite, la version du site et, selon le cas, le type de navigateur",
    )
    expect(texte).toContain("le numéro de votre compte et votre nom d'utilisateur")
    expect(texte).toContain(
      'votre adresse e-mail, votre adresse IP, votre mot de passe et ce que vous saisissez',
    )
    expect(texte).toContain('peut cependant contenir une donnée qui vous concerne')
    expect(texte).toContain(
      "L'e-mail qui prévient l'administrateur ne contient ni ce message, ni votre nom d'utilisateur, ni le numéro de votre compte",
    )
    expect(texte).toContain(
      "message technique et nom d'utilisateur compris, est gardé 90 jours au plus",
    )
    expect(texte).toContain('Le numéro du compte, sans nom, peut être gardé plus longtemps')
  })
})

describe('PrivacyPolicyView (mesure de la fréquentation)', () => {
  const afficher = () => mount(PrivacyPolicyView, { global: { stubs: { RouterLink: true } } })

  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(mesureRefusee).mockReturnValue(false)
    vi.mocked(choisirMesure).mockReturnValue(true)
  })

  it('présente la mesure : contenu, adresse raccourcie, robots, durée, absence de cookie', () => {
    const texte = afficher().text().replace(/\s+/g, ' ')

    expect(texte).toContain(
      'Fréquentation du site : statistiques anonymes des visites, décrites à la section 6',
    )
    expect(texte).toContain('Connaître la fréquentation du site, pour savoir quoi améliorer')
    expect(texte).toContain('6. Mesure de la fréquentation')
    expect(texte).toContain('un outil installé sur son propre serveur')
    expect(texte).toContain('ne dépose aucun cookie')
    expect(texte).toContain(
      "le nom du site d'où elles viennent, le navigateur, le système, la taille d'écran, le pays et la langue",
    )
    expect(texte).toContain('rien ne dit quel visiteur a ouvert une page ou un webtoon')
    expect(texte).toContain('une page dont le lien, reçu par e-mail, contient un code secret')
    expect(texte).toContain("votre adresse IP, raccourcie avant d'arriver à l'outil")
    expect(texte).toContain(
      "S'il s'arrête pendant ce temps, il les enregistre avec les pages et les webtoons déjà vus, puis les efface à son redémarrage",
    )
    expect(texte).toContain(
      "la page ou le webtoon ouvert et l'heure sont gardés environ 30 jours, sans adresse IP",
    )
    expect(texte).toContain('gardées environ 750 jours')
  })

  it('propose de ne plus être compté, puis de l’être de nouveau', async () => {
    const vue = afficher()
    const bouton = vue.get('button')
    expect(bouton.text()).toBe('Ne plus compter mes visites')

    await bouton.trigger('click')
    expect(choisirMesure).toHaveBeenLastCalledWith(true)
    expect(bouton.text()).toBe('Compter de nouveau mes visites')
    expect(vue.text()).toContain('Vos visites ne sont pas comptées avec ce navigateur.')

    await bouton.trigger('click')
    expect(choisirMesure).toHaveBeenLastCalledWith(false)
    expect(bouton.text()).toBe('Ne plus compter mes visites')
    expect(vue.find('[role="alert"]').exists()).toBe(false)
  })

  it('reprend un refus déjà retenu par le navigateur', () => {
    vi.mocked(mesureRefusee).mockReturnValue(true)

    expect(afficher().get('button').text()).toBe('Compter de nouveau mes visites')
  })

  it('dit, près du bouton, que le navigateur n’a pas pu retenir le choix', async () => {
    vi.mocked(choisirMesure).mockReturnValue(false)
    const vue = afficher()

    await vue.get('button').trigger('click')

    expect(vue.get('button + [role="alert"]').text()).toContain("n'a pas pu retenir ce choix")
    expect(vue.get('button').text()).toBe('Compter de nouveau mes visites')
  })
})
