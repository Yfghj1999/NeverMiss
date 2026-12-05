import { ref } from 'vue'

// Action à confirmer par un 2e clic (ex. « Retirer » → « Confirmer ? ») :
// 1er clic : demande confirmation pendant 3 s — 2e clic sur le même élément : lance l'action
export function useConfirmClick(delay = 3000) {
  const confirmingId = ref(null)   // élément en attente de confirmation (null = aucun)
  let timer = null

  function ask(id, action) {
    clearTimeout(timer)
    if (confirmingId.value === id) {
      confirmingId.value = null
      action()
      return
    }
    confirmingId.value = id
    timer = setTimeout(() => (confirmingId.value = null), delay)
  }

  return { confirmingId, ask }
}
