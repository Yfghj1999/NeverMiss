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
        source: 'tmdb',
        id: 550,
        type: 'movie',
        title: 'Fight Club',
        overview: 'Un film.',
        releaseDate: '1999-10-15',
        rating: 8.4,
        poster: 'https://image.tmdb.org/t/p/w500/fight-club.jpg',
        frReleaseDate: null, // la fausse réponse n'a pas de dates de sortie françaises
        upcoming: false,     // vieux film jamais sorti en France : pas « à venir »
      },
      {
        source: 'tmdb',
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
    // un seul appel à TMDB (et un à AniList) : le 2e passage est servi par le cache
    expect(fetchMock.mock.calls.filter(([url]) => url.includes('themoviedb')).length).toBe(1)
  })

  it('retourne une erreur passerelle lorsque TMDB répond par une erreur', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }))

    const response = await request(app).get('/media/search?q=tmdb-error-unique')

    expect(response.status).toBe(502)
    expect(response.body.error).toBe('TMDB a répondu 503')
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
