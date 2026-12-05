import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { app } from '../src/app.js'
import { testDatabase } from '../database/test-client.js'

describe('Recherche de médias', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  // Le middleware validate renvoie « <champ> : <message> » ; les messages par défaut de Zod
  // dépendent de sa version, on ne vérifie donc que le champ, sauf pour les messages personnalisés.

  it('refuse une recherche sans mot-clé', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await request(app).get('/media/search')

    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/^q : /)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuse un mot-clé composé uniquement d’espaces', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await request(app).get('/media/search?q=%20%20%20')

    expect(response.status).toBe(400)
    expect(response.body.error).toBe('q : paramètre q requis')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuse un mot-clé de plus de 100 caractères', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await request(app).get(`/media/search?q=${'a'.repeat(101)}`)

    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/^q : /)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('retire les espaces autour du mot-clé avant d’interroger TMDB', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [] }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const response = await request(app).get('/media/search?q=%20%20trim-unique%20%20')

    expect(response.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toContain('query=trim-unique&')
  })

  it('renvoie les films et séries au format de l’application', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [
          {
            id: 550,
            media_type: 'movie',
            title: 'Fight Club',
            overview: 'Un film.',
            release_date: '1999-10-15',
            vote_average: 8.4,
            poster_path: '/fight-club.jpg',
          },
          {
            id: 1396,
            media_type: 'tv',
            name: 'Breaking Bad',
            first_air_date: '2008-01-20',
            poster_path: null,
          },
          { id: 1, media_type: 'person', name: 'Acteur' },
        ],
      }),
    }))

    const response = await request(app).get('/media/search?q=media-format-unique')

    expect(response.status).toBe(200)
    expect(response.body).toEqual([
      {
        id: 550,
        type: 'movie',
        title: 'Fight Club',
        overview: 'Un film.',
        releaseDate: '1999-10-15',
        rating: 8.4,
        poster: 'https://image.tmdb.org/t/p/w500/fight-club.jpg',
      },
      {
        id: 1396,
        type: 'tv',
        title: 'Breaking Bad',
        releaseDate: '2008-01-20',
        poster: null,
      },
    ])
  })

  it('réutilise les résultats en cache pour une recherche identique', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [] }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const query = `Cache-Hit-${Date.now()}`
    await request(app).get(`/media/search?q=${query}`)
    const response = await request(app).get(`/media/search?q=${query.toLowerCase()}`)

    expect(response.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('récupère de nouveau les résultats après expiration du cache', async () => {
    let currentTime = Date.now()
    vi.spyOn(Date, 'now').mockImplementation(() => currentTime)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [] }),
    })
    vi.stubGlobal('fetch', fetchMock)
    const query = `cache-expiration-${currentTime}`

    await request(app).get(`/media/search?q=${query}`)
    currentTime += 10 * 60 * 1000 + 1
    await request(app).get(`/media/search?q=${query}`)

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('retourne une erreur passerelle lorsque TMDB répond par une erreur', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }))

    const response = await request(app).get('/media/search?q=tmdb-error-unique')

    expect(response.status).toBe(502)
    expect(response.body.error).toBe('TMDB a répondu 503')
  })

  it('retourne une erreur serveur si l’appel à TMDB échoue', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Réseau indisponible')))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await request(app).get('/media/search?q=tmdb-network-error-unique')

    expect(response.status).toBe(500)
    // message générique du middleware d'erreur centralisé (le détail reste dans les logs)
    expect(response.body.error).toBe('erreur serveur')
  })
})

describe('Fiche œuvre', () => {
  // Fausses réponses : AniList (référence) et liste de correspondance vide (pas de vérification)
  const ANIME = {
    id: 195516,
    idMal: 61987,
    title: { romaji: 'Kusuriya no Hitorigoto 3rd Season', english: null },
    coverImage: { large: null },
    status: 'RELEASING',
    episodes: 12,
    nextAiringEpisode: { episode: 11, airingAt: 1796997600 },
    relations: { edges: [] },
  }
  const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })
  const stubFetch = (anilistReply) => vi.stubGlobal('fetch', vi.fn(async (url) =>
    url.includes('graphql.anilist.co') ? anilistReply : reply([])))

  beforeEach(async () => {
    await testDatabase.workCache.deleteMany()
    await testDatabase.animeMapping.deleteMany()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('renvoie la fiche fusionnée', async () => {
    stubFetch(reply({ data: { Media: ANIME } }))

    const response = await request(app).get('/media/anilist/195516')

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      source: 'anilist',
      id: 195516,
      nextEpisode: { confidence: 'normal', value: { number: 11 } },
      checkedWith: null,
    })
  })

  it('source inconnue → 400', async () => {
    const response = await request(app).get('/media/imdb/1')

    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/^source : /)
  })

  it('id non numérique → 400', async () => {
    const response = await request(app).get('/media/tmdb/abc')

    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/^id : /)
  })

  it('œuvre inconnue → 404', async () => {
    stubFetch(reply({ data: { Media: null } }, 404))

    const response = await request(app).get('/media/anilist/999999999')

    expect(response.status).toBe(404)
    expect(response.body.error).toBe('œuvre AniList introuvable')
  })

  it('source en panne sans cache → 502', async () => {
    stubFetch(reply({}, 429))

    const response = await request(app).get('/media/anilist/195516')

    expect(response.status).toBe(502)
    expect(response.body.error).toBe('AniList a répondu 429')
  })
})
