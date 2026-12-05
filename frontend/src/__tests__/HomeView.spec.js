import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import HomeView from '../views/HomeView.vue'

describe('HomeView', () => {
  let router
  let pinia

  beforeEach(async () => {
    pinia = createPinia()
    setActivePinia(pinia)
    localStorage.clear()      // part d'un état "non connecté"
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: HomeView },
        { path: '/auth', component: { template: '<h1>Connexion</h1>' } },
        { path: '/search', component: { template: '<h1>Recherche</h1>' } },
      ],
    })
    await router.push('/')
    await router.isReady()
  })

  it('affiche la présentation de NeverMiss', () => {
    const wrapper = mount(HomeView, { global: { plugins: [pinia, router] } })

    expect(wrapper.find('h1').text()).toBe('NeverMiss')
    expect(wrapper.find('p').text()).toBe(
      'Recherche des films et séries, et garde tes favoris.',
    )
  })

  it.each([
    ['Connexion', '/auth'],
    ['Rechercher', '/search'],
  ])('le lien "%s" navigue vers %s', async (linkText, expectedPath) => {
    const wrapper = mount(HomeView, { global: { plugins: [pinia, router] } })

    await wrapper.get(`a[href="${expectedPath}"]`).trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe(expectedPath)
  })
})
