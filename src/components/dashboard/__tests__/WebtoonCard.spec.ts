import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import WebtoonCard from '@/components/dashboard/WebtoonCard.vue'

vi.mock('@/services/api', () => ({ default: {}, COVER_BASE_URL: 'https://api.test/upload/cover/' }))

const UPDATED = '2026-11-22T10:00:00+00:00'

function afficher(image?: string | null) {
  return mount(WebtoonCard, {
    props: {
      webtoon: {
        id: 1,
        title: { title: 'Solo' },
        image,
        updated: UPDATED,
        status: 'ongoing',
        publish: true,
      },
    },
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('WebtoonCard (carte de la bibliothèque et du catalogue)', () => {
  it('affiche le titre, sans image, pour un webtoon sans couverture', () => {
    const vue = afficher(null)

    expect(vue.find('.poster-wrapper img').exists()).toBe(false)
    expect(vue.get('.cover-placeholder').text()).toBe('Solo')
  })

  it('affiche la couverture avec la date de modification, puis le titre si elle ne se charge pas', async () => {
    const vue = afficher('abc.jpg')
    expect(vue.get('.poster-wrapper img').attributes('src')).toBe(
      `https://api.test/upload/cover/abc.jpg?t=${new Date(UPDATED).getTime()}`,
    )

    await vue.get('.poster-wrapper img').trigger('error')

    expect(vue.find('.poster-wrapper img').exists()).toBe(false)
    expect(vue.find('.cover-placeholder').exists()).toBe(true)
  })

  it('affiche de nouveau une image après une erreur, quand la couverture change', async () => {
    const vue = afficher('abc.jpg')
    await vue.get('.poster-wrapper img').trigger('error')

    await vue.setProps({ webtoon: { ...vue.props('webtoon'), image: 'def.jpg' } })

    expect(vue.get('.poster-wrapper img').attributes('src')).toContain('def.jpg')
  })
})

describe('WebtoonCard (saisie du chapitre lu)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function afficherUnSuivi() {
    return mount(WebtoonCard, {
      props: {
        demo: true,
        webtoon: {
          id: 1,
          title: { title: 'Solo' },
          status: 'ongoing',
          publish: true,
          userProgress: { state: 'reading', bookmark: 48 },
        },
      },
    })
  }

  async function ouvrirLeChamp() {
    const vue = afficherUnSuivi()
    await vue.get('.chapter-badge').trigger('click')
    return { vue, champ: vue.get<HTMLInputElement>('.quick-bookmark-input') }
  }

  it.each([
    ['50', 50],
    ['', 0],
  ])('« %s » est transmis comme %i', async (saisie, attendu) => {
    const { vue, champ } = await ouvrirLeChamp()

    await champ.setValue(saisie)
    await champ.trigger('blur')
    vi.advanceTimersByTime(500)

    expect(vue.emitted('bookmark-change')).toEqual([[attendu]])
  })

  it('la touche Entrée transmet le chapitre', async () => {
    const { vue, champ } = await ouvrirLeChamp()

    await champ.setValue('50')
    await champ.trigger('keyup', { key: 'Enter' })
    vi.advanceTimersByTime(500)

    expect(vue.emitted('bookmark-change')).toEqual([[50]])
    expect(vue.get('.chapter-badge').text()).toBe('Chap. 50')
  })

  it('refuse autre chose que des chiffres', async () => {
    const { champ } = await ouvrirLeChamp()

    await champ.setValue('48,5')

    expect(champ.element.value).toBe('48')
  })

  it.each([
    ['+1 chapitre', 49],
    ['-1 chapitre', 47],
  ])('le bouton « %s » change le chapitre et le transmet', async (bouton, attendu) => {
    const vue = afficherUnSuivi()

    await vue.get(`button[title="${bouton}"]`).trigger('click')
    expect(vue.get('.chapter-badge').text()).toBe(`Chap. ${attendu}`)
    vi.advanceTimersByTime(500)

    expect(vue.emitted('bookmark-change')).toEqual([[attendu]])
  })
})
