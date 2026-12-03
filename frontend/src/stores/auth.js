import { ref, computed } from 'vue'
import { defineStore } from 'pinia'

export const useAuthStore = defineStore('auth', () => {
  // au chargement de l'app, on relit ce qui a été sauvegardé
  const accessToken = ref(localStorage.getItem('accessToken'))
  const refreshToken = ref(localStorage.getItem('refreshToken'))

  const isLoggedIn = computed(() => !!accessToken.value)

  function setTokens(access, refresh) {
    accessToken.value = access
    refreshToken.value = refresh
    localStorage.setItem('accessToken', access)
    localStorage.setItem('refreshToken', refresh)
  }

  function logout() {
    accessToken.value = null
    refreshToken.value = null
    localStorage.removeItem('accessToken')
    localStorage.removeItem('refreshToken')
  }

  async function login(email, password) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    const data = await res.json().catch(() => null)

    if (res.status === 401) throw new Error('Email ou mot de passe incorrect')
    if (!res.ok) throw new Error(errorMessage(data, res.status))
    // sécurité : le back est en cours, on vérifie qu'il renvoie bien des tokens
    if (!data?.accessToken) throw new Error('Réponse inattendue du serveur')

    setTokens(data.accessToken, data.refreshToken)
  }

  async function register(email, password) {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    const data = await res.json().catch(() => null)

    if (res.status === 409) throw new Error('Cet email est déjà utilisé')
    if (!res.ok) throw new Error(errorMessage(data, res.status))
  }

  // ---------- Renouvellement automatique des tokens ----------

  // Promesse du refresh en cours (null = aucun) : si plusieurs requêtes reçoivent
  // un 401 en même temps, elles attendent TOUTES ce même refresh au lieu d'en lancer
  // un chacune (le back n'accepte chaque refresh token qu'une seule fois).
  let refreshPromise = null

  async function doRefresh() {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: refreshToken.value }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.accessToken) return false
      setTokens(data.accessToken, data.refreshToken)
      return true
    } catch {
      return false   // réseau coupé, serveur arrêté… : on considère le refresh raté
    }
  }

  function refreshTokens() {
    if (!refreshPromise) {
      refreshPromise = doRefresh().finally(() => {
        refreshPromise = null
      })
    }
    return refreshPromise
  }

  /* fetch qui ajoute le token, et qui sur un 401 renouvelle les tokens puis rejoue
  * la requête UNE fois. Si le renouvellement échoue : déconnexion, et le 401 est
  * renvoyé à l'appelant (qui redirige vers la page de connexion).
  */
  async function authFetch(url, options = {}) {
    const send = () =>
      fetch(url, {
        ...options,
        headers: { ...options.headers, Authorization: `Bearer ${accessToken.value}` },
      })

    const res = await send()
    if (res.status !== 401 || !refreshToken.value) return res

    const refreshed = await refreshTokens()
    if (!refreshed) {
      logout()
      return res
    }
    return send()   // nouvel essai, avec le nouvel access token
  }
  
  // Déconnexion volontaire (bouton) : révoque le refresh token côté serveur et vide
  // la session locale. logout() reste la purge locale seule, pour les sessions déjà
  // mortes côté serveur (401, refresh raté).
  async function signOut() {
    // refresh en cours : on l'attend, sinon on enverrait l'ancien token (rien de révoqué)
    // et le refresh remettrait des tokens après la déconnexion
    if (refreshPromise) await refreshPromise
    const token = refreshToken.value
    logout()   // d'abord en local : déconnecté même si le serveur ne répond pas
    if (!token) return
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: token }),
      })
    } catch {
      // serveur injoignable : la session locale est déjà vidée
    }
  }
  
  return { accessToken, refreshToken, isLoggedIn, login, register, logout, signOut, authFetch }
})

// le back renvoie { error: "..." } aujourd'hui, le sujet suggère { error: { message } }
// → on gère les deux formats
function errorMessage(data, status) {
  const err = data?.error
  if (typeof err === 'string') return err
  return err?.message ?? `Erreur ${status}`
}