import { CanceledError } from 'axios'

/**
 * Remplace `api.get` : chaque demande attend que le test y réponde et, comme avec axios, échoue si elle est annulée.
 */
export function demandesEnAttente() {
  const demandes: {
    url: string
    params: URLSearchParams
    signal?: AbortSignal
    repondre: (data: unknown) => void
    echouer: (erreur: unknown) => void
  }[] = []

  const get = (...args: unknown[]) => {
    const url = String(args[0])
    const { signal, params } = (args[1] ?? {}) as {
      signal?: AbortSignal
      params?: Record<string, string>
    }
    return new Promise<unknown>((resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new CanceledError()))
      demandes.push({
        url,
        params: new URLSearchParams(params ?? url.split('?')[1]),
        signal,
        repondre: (data) => resolve({ data }),
        echouer: reject,
      })
    })
  }

  return { demandes, get }
}
