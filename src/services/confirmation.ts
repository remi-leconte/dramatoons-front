import { computed, shallowReactive } from 'vue'

export interface Confirmation {
  question: string
  bouton: string
}

interface Demande extends Confirmation {
  cle: number
  repondre: (accepte: boolean) => void
}

// L'une après l'autre : une question remplacée ferait confirmer une autre action que celle qui a été lue
const demandes = shallowReactive<Demande[]>([])
let derniereCle = 0

export const demandeAffichee = computed(() => demandes[0])

/** Affichée par FenetreConfirmation. Vaut faux si la personne renonce, change de page ou perd sa session */
export function confirmer(confirmation: Confirmation): Promise<boolean> {
  return new Promise((resolve) => {
    const demande: Demande = {
      ...confirmation,
      cle: (derniereCle += 1),
      repondre(accepte) {
        const rang = demandes.indexOf(demande)
        if (rang !== -1) demandes.splice(rang, 1)
        resolve(accepte)
      },
    }
    demandes.push(demande)
  })
}

export function renoncerAuxDemandes(): void {
  for (const demande of demandes.splice(0)) demande.repondre(false)
}
