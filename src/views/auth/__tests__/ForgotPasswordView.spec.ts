import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import api from '@/services/api'
import ForgotPasswordView from '@/views/auth/ForgotPasswordView.vue'

vi.mock('@/services/api', () => ({
  default: { post: vi.fn<(...args: unknown[]) => Promise<unknown>>() },
}))

beforeEach(() => {
  vi.resetAllMocks()
})

async function demander(adresse: string) {
  const vue = mount(ForgotPasswordView, { global: { stubs: { RouterLink: true } } })
  await vue.get('input[type="email"]').setValue(adresse)
  await vue.get('form').trigger('submit')
  await flushPromises()
  return vue
}

describe('ForgotPasswordView (demande du lien de mot de passe oublié)', () => {
  it('envoie l’adresse et dit qu’un message part si elle existe', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: null })

    const vue = await demander('lecteur@dramatoons.test')

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/users/forgot-password', {
      email: 'lecteur@dramatoons.test',
    })
    expect(vue.text()).toContain(
      "Si cet email existe dans notre base, un message vient d'être envoyé.",
    )
  })

  it('donne l’attente quand le site a reçu trop de demandes (429), sans dire qu’un message est parti', async () => {
    vi.mocked(api.post).mockRejectedValue(
      new AxiosError('Refus', AxiosError.ERR_BAD_REQUEST, undefined, null, {
        status: 429,
        data: {},
        headers: new AxiosHeaders({ 'retry-after': '840' }),
      } as AxiosResponse),
    )

    const vue = await demander('lecteur@dramatoons.test')

    expect(vue.get('.error-alert').text()).toBe(
      'Trop de demandes en ce moment. Réessayez dans 14 minutes.',
    )
    expect(vue.text()).not.toContain("un message vient d'être envoyé")
    expect(vue.find('form').exists()).toBe(true)
  })
})
