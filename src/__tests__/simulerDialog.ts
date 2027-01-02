/** jsdom n'a ni `showModal()` ni `close()` : ce qu'en fait un navigateur, sans l'affichage */
export function simulerDialog(): void {
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true
    },
    close(this: HTMLDialogElement, reponse?: string) {
      if (!this.open) return
      this.open = false
      if (reponse !== undefined) this.returnValue = reponse
      this.dispatchEvent(new Event('close'))
    },
  })
}
