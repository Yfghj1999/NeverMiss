import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '../stores/auth'
import App from '../App.vue'
import router from '../router'

// Démonte l'app après chaque test : sinon le router partagé garde
// le contexte du premier test (et lit le mauvais store d'auth)
enableAutoUnmount(afterEach)

describe('App', () => {
  let pinia

  beforeEach(async () => {
    pinia = createPinia()
    setActivePinia(pinia)
    localStorage.clear()
    await router.push('/')
    await router.isReady()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // connecte l'utilisateur dans le store, monte App et clique sur « Déconnexion »
  async function clickLogout(fetchMock) {
    vi.stubGlobal('fetch', fetchMock)
    localStorage.setItem('accessToken', 'access-token')
    localStorage.setItem('refreshToken', 'refresh-token')
    // pinia passée explicitement : les gardes du router (partagé entre les tests) changent
    // la pinia active, sans argument on récupérerait le store d'un test précédent
    const auth = useAuthStore(pinia)
    auth.accessToken = 'access-token'
    auth.refreshToken = 'refresh-token'
    await router.push('/auth')   // page sans fetch au montage, différente de « / »
    const wrapper = mount(App, { global: { plugins: [pinia, router] } })

    const logoutButton = wrapper.find('.topbar button')
    expect(logoutButton.text()).toBe('Déconnexion')
    await logoutButton.trigger('click')
    await flushPromises()

    return { auth, wrapper }
  }

  it('affiche les liens de navigation', () => {
    const wrapper = mount(App, { global: { plugins: [pinia, router] } })

    expect(wrapper.find('a[href="/search"]').text()).toBe('Recherche')
    expect(wrapper.find('a[href="/favorites"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/auth"]').text()).toBe('Connexion')
  })

  it.each([
    ['/search', 'Recherche'],
    ['/favorites', 'Mes favoris'],
    ['/auth', 'Connexion'],
  ])('navigue vers %s et affiche la page correspondante', async (path, pageTitle) => {
    if (path === '/favorites') {
      useAuthStore().accessToken = 'access-token'
      useAuthStore().refreshToken = 'refresh-token'
    }
    const wrapper = mount(App, { global: { plugins: [pinia, router] } })

    await router.push(path)
    await flushPromises()

    expect(router.currentRoute.value.path).toBe(path)
    expect(wrapper.text()).toContain(pageTitle)
  })

  it('révoque le refresh token côté serveur au clic sur Déconnexion', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 })
    const { auth, wrapper } = await clickLogout(fetchMock)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: 'refresh-token' }),
    })
    expect(auth.isLoggedIn).toBe(false)
    expect(auth.refreshToken).toBeNull()
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(localStorage.getItem('refreshToken')).toBeNull()
    expect(router.currentRoute.value.path).toBe('/')
    expect(wrapper.find('a[href="/auth"]').text()).toBe('Connexion')
  })

  it('déconnecte localement même si le serveur est injoignable', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const { auth } = await clickLogout(fetchMock)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(auth.isLoggedIn).toBe(false)
    expect(router.currentRoute.value.path).toBe('/')
  })
})
