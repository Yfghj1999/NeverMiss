import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
})
