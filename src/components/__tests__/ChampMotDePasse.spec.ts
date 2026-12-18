import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ChampMotDePasse from '@/components/ChampMotDePasse.vue'

function monter(props: Record<string, unknown> = {}) {
  return mount(ChampMotDePasse, {
    props: { id: 'password', autocomplete: 'new-password', modelValue: '', ...props },
  })
}

describe('ChampMotDePasse (champ mot de passe)', () => {
  it('masque le mot de passe, l’affiche au clic sur le bouton, puis le masque de nouveau', async () => {
    const champ = monter()
    const bouton = champ.get('button')

    expect(champ.get('input').attributes('type')).toBe('password')
    expect(bouton.attributes('aria-label')).toBe('Afficher le mot de passe')

    await bouton.trigger('click')
    expect(champ.get('input').attributes('type')).toBe('text')
    expect(bouton.attributes('aria-label')).toBe('Masquer le mot de passe')
    // Le libellé dit l'état : aria-pressed le dirait une seconde fois, en contradiction
    expect(bouton.attributes('aria-pressed')).toBeUndefined()

    await bouton.trigger('click')
    expect(champ.get('input').attributes('type')).toBe('password')
  })

  it('a un bouton qui ne soumet pas le formulaire', () => {
    expect(monter().get('button').attributes('type')).toBe('button')
  })

  it('indique au navigateur le genre de mot de passe, sans limite de longueur qui couperait un mot de passe collé', () => {
    expect(monter().get('input').attributes('autocomplete')).toBe('new-password')
    expect(
      monter({ autocomplete: 'current-password' }).get('input').attributes('autocomplete'),
    ).toBe('current-password')
    expect(monter().get('input').attributes('maxlength')).toBeUndefined()
  })

  it('renvoie le texte saisi tel quel, espaces compris', async () => {
    const champ = monter()

    await champ.get('input').setValue(' le héros lit le soir ')

    expect(champ.emitted('update:modelValue')).toEqual([[' le héros lit le soir ']])
  })

  it('affiche le message d’erreur sous le champ, relié au champ', () => {
    const champ = monter({ erreur: 'Ce mot de passe figure dans une fuite.' })

    expect(champ.get('#password-erreur').text()).toBe('Ce mot de passe figure dans une fuite.')
    expect(champ.get('input').attributes('aria-describedby')).toBe('password-erreur')
    expect(champ.get('input').attributes('aria-invalid')).toBe('true')
  })
})
