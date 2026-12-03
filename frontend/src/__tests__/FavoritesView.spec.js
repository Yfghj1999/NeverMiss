import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import FavoritesView from '../views/FavoritesView.vue'

async function mountFavoritesView(fetchMock) {
  const pinia = createPinia()
  setActivePinia(pinia)
  vi.stubGlobal('fetch', fetchMock)
  localStorage.setItem('accessToken', 'access-token')
  localStorage.setItem('refreshToken', 'refresh-token')
  const auth = useAuthStore()
  auth.accessToken = 'access-token'
  auth.refreshToken = 'refresh-token'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/favorites', name: 'favorites', component: FavoritesView },
      { path: '/auth', name: 'auth', component: { template: '<h1>Connexion</h1>' } },
    ],
  })
  await router.push('/favorites')
  await router.isReady()
  const wrapper = mount(FavoritesView, { global: { plugins: [pinia, router] } })

  return { wrapper, router, auth }
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }
}

function favoriteCard(wrapper, title) {
  return wrapper.findAll('li').find((card) => card.find('h3').text() === title)
}

const favoriteResults = [
  {
    id: 1,
    tmdbId: 550,
    title: 'Fight Club',
    type: 'movie',
    rating: 5,
    comment: 'Excellent film',
    poster: 'https://example.org/fight-club.jpg',
  },
  {
    id: 2,
    tmdbId: 1396,
    title: 'Breaking Bad',
    type: 'tv',
    rating: 0,
    comment: '',
    poster: null,
  },
]

describe('FavoritesView', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('charge et affiche les favoris retournés par l’API', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(favoriteResults))
    const { wrapper } = await mountFavoritesView(fetchMock)

    await wrapper.vm.$nextTick()
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith('/api/me/favorites', {
      headers: { Authorization: 'Bearer access-token' },
    })
    expect(wrapper.findAll('li')).toHaveLength(2)
    expect(wrapper.findAll('li').map((card) => card.find('h3').text())).toEqual([
      'Breaking Bad',
      'Fight Club',
    ])
    expect(wrapper.text()).toContain('Série')
  })

  it('affiche l’indicateur de chargement pendant la requête', async () => {
    let resolveFetch
    const fetchMock = vi.fn(() => new Promise((resolve) => {
      resolveFetch = resolve
    }))
    const { wrapper } = await mountFavoritesView(fetchMock)

    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('Chargement…')

    resolveFetch(jsonResponse([]))
    await flushPromises()

    expect(wrapper.text()).toContain("Aucun favori pour l'instant.")
  })

  it('affiche une note et un commentaire lorsqu’ils sont présents', async () => {
    const { wrapper } = await mountFavoritesView(
      vi.fn().mockResolvedValue(jsonResponse(favoriteResults)),
    )

    await wrapper.vm.$nextTick()
    await flushPromises()

    const fightClub = favoriteCard(wrapper, 'Fight Club')
    const breakingBad = favoriteCard(wrapper, 'Breaking Bad')
    // note : 5 étoiles allumées sur 5, annoncée aux lecteurs d'écran
    expect(fightClub.findAll('.stars .on')).toHaveLength(5)
    expect(fightClub.get('.stars').attributes('aria-label')).toBe('Note : 5 sur 5')
    expect(fightClub.get('.comment').text()).toBe('« Excellent film »')
    // note 0 et commentaire vide : étoiles éteintes, pas de bloc commentaire
    expect(breakingBad.findAll('.stars .on')).toHaveLength(0)
    expect(breakingBad.find('.comment').exists()).toBe(false)
  })

  it('filtre les favoris à chaque caractère sans appeler à nouveau l’API', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(favoriteResults))
    const { wrapper } = await mountFavoritesView(fetchMock)

    await flushPromises()
    const input = wrapper.get('.search-bar input')

    await input.setValue('f')
    expect(wrapper.findAll('li').map((card) => card.find('h3').text())).toEqual(['Fight Club'])

    await input.setValue('fi')
    expect(wrapper.findAll('li').map((card) => card.find('h3').text())).toEqual(['Fight Club'])

    await input.setValue('xyz')
    expect(wrapper.findAll('li')).toHaveLength(0)
    expect(wrapper.text()).toContain('Aucun résultat')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('trie les favoris par note et par titre avec le tri alphabétique par défaut', async () => {
    const { wrapper } = await mountFavoritesView(
      vi.fn().mockResolvedValue(jsonResponse(favoriteResults)),
    )

    await flushPromises()
    const getTitles = () => wrapper.findAll('li').map((card) => card.find('h3').text())
    const sort = wrapper.get('.sort-control select')

    expect(sort.element.value).toBe('title-asc')
    expect(getTitles()).toEqual(['Breaking Bad', 'Fight Club'])

    await sort.setValue('rating-asc')
    expect(getTitles()).toEqual(['Breaking Bad', 'Fight Club'])

    await sort.setValue('rating-desc')
    expect(getTitles()).toEqual(['Fight Club', 'Breaking Bad'])

    await sort.setValue('title-desc')
    expect(getTitles()).toEqual(['Fight Club', 'Breaking Bad'])
  })

  it('affiche le nombre de favoris', async () => {
    const { wrapper } = await mountFavoritesView(
      vi.fn().mockResolvedValue(jsonResponse(favoriteResults)),
    )

    await flushPromises()

    expect(wrapper.get('.count').text()).toBe('2 œuvres')
  })

  it('affiche une erreur si le chargement échoue', async () => {
    const { wrapper } = await mountFavoritesView(
      vi.fn().mockResolvedValue(jsonResponse({}, 500)),
    )

    await wrapper.vm.$nextTick()
    await flushPromises()

    expect(wrapper.find('.error').text()).toBe('Erreur 500')
  })

  it('demande une confirmation au premier clic sur « Retirer »', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(favoriteResults))
    const { wrapper } = await mountFavoritesView(fetchMock)

    await flushPromises()
    const removeButton = favoriteCard(wrapper, 'Fight Club').get('.remove-button')
    await removeButton.trigger('click')

    expect(removeButton.text()).toBe('Confirmer ?')
    expect(removeButton.classes()).toContain('confirming')
    expect(fetchMock).toHaveBeenCalledTimes(1) // seulement le chargement : rien supprimé
    expect(wrapper.findAll('li')).toHaveLength(2)
  })

  it('annule la confirmation au bout de 3 secondes', async () => {
    vi.useFakeTimers()
    const { wrapper } = await mountFavoritesView(
      vi.fn().mockResolvedValueOnce(jsonResponse(favoriteResults)),
    )

    await flushPromises()
    const removeButton = wrapper.findAll('.remove-button')[0]
    await removeButton.trigger('click')
    await vi.advanceTimersByTimeAsync(3000)

    expect(removeButton.text()).toBe('Retirer')
    vi.useRealTimers()
  })

  it('supprime le favori au second clic, après la réponse de l’API', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(favoriteResults))
      .mockResolvedValueOnce(jsonResponse(null, 204))
    const { wrapper } = await mountFavoritesView(fetchMock)

    await flushPromises()
    const removeButton = favoriteCard(wrapper, 'Fight Club').get('.remove-button')
    await removeButton.trigger('click') // "Confirmer ?"
    await removeButton.trigger('click') // suppression
    await flushPromises()

    expect(fetchMock.mock.calls[1][0]).toBe('/api/me/favorites/1')
    expect(fetchMock.mock.calls[1][1]).toEqual({
      method: 'DELETE',
      headers: { Authorization: 'Bearer access-token' },
    })
    expect(wrapper.findAll('li')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('Fight Club')
    expect(wrapper.text()).toContain('Breaking Bad')
  })

  it('ouvre la modale pré-remplie et enregistre la modification (PATCH)', async () => {
    const updated = { ...favoriteResults[0], rating: 3, comment: 'Revu, un peu moins bien' }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(favoriteResults))
      .mockResolvedValueOnce(jsonResponse(updated))
    const { wrapper } = await mountFavoritesView(fetchMock)

    await flushPromises()
    await favoriteCard(wrapper, 'Fight Club').get('button').trigger('click') // "Modifier"

    // pré-remplissage avec la note et le commentaire actuels
    expect(wrapper.findAll('dialog .star.active')).toHaveLength(5)
    expect(wrapper.get('dialog textarea').element.value).toBe('Excellent film')
    expect(wrapper.get('dialog button[type="submit"]').text()).toBe('Enregistrer')

    await wrapper.findAll('dialog .star')[2].trigger('click') // 3 étoiles
    await wrapper.get('dialog textarea').setValue('Revu, un peu moins bien')
    await wrapper.get('dialog form').trigger('submit')
    await flushPromises()

    expect(fetchMock.mock.calls[1][0]).toBe('/api/me/favorites/1')
    expect(fetchMock.mock.calls[1][1].method).toBe('PATCH')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      rating: 3,
      comment: 'Revu, un peu moins bien',
    })
    // la carte affiche la version renvoyée par le serveur
    expect(wrapper.find('dialog').exists()).toBe(false)
    const updatedCard = favoriteCard(wrapper, 'Fight Club')
    expect(updatedCard.findAll('.stars .on')).toHaveLength(3)
    expect(updatedCard.get('.comment').text()).toBe('« Revu, un peu moins bien »')
  })

  it('redirige vers la connexion si le chargement constate une session expirée', async () => {
    const { wrapper, router, auth } = await mountFavoritesView(
      vi.fn().mockResolvedValue(jsonResponse({ error: 'Authentification requise' }, 401)),
    )

    await wrapper.vm.$nextTick()
    await flushPromises()

    expect(auth.isLoggedIn).toBe(false)
    expect(router.currentRoute.value.name).toBe('auth')
    expect(router.currentRoute.value.query.redirect).toBe('/favorites')
  })
})
