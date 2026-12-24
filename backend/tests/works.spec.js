import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getWork, workSource } from '../src/services/works.service.js'
import { saveCachedWork } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

// ── Fausses réponses des API externes ──

const FRIBB = [
  { anilist_id: 195516, themoviedb_id: { tv: 220542 }, season: { tmdb: 1 }, episode_offset: { tmdb: 48 } },
  { anilist_id: 154587, themoviedb_id: { tv: 209867 }, season: { tmdb: 1 } },
  { anilist_id: 209939, themoviedb_id: { tv: 209867 }, season: { tmdb: 1 }, episode_offset: { tmdb: 38 } },
]

const KUSURIYA_ANILIST = {
  id: 195516,
  idMal: 61987,
  title: { romaji: 'Kusuriya no Hitorigoto 3rd Season', english: null },
  coverImage: { large: null },
  status: 'RELEASING',
  episodes: 12,
  nextAiringEpisode: { episode: 11, airingAt: 1796997600 }, // 11/12/2026 14:00 UTC
  relations: { edges: [] },
}

const tmdbShow = (overrides) => ({
  id: 220542,
  name: 'Les Carnets de l’apothicaire',
  poster_path: null,
  status: 'Returning Series',
  number_of_episodes: 70,
  next_episode_to_air: { season_number: 1, episode_number: 59, air_date: '2026-12-11' },
  last_episode_to_air: { season_number: 1, episode_number: 58, overview: '…' },
  external_ids: { imdb_id: 'tt26743760' },
  ...overrides,
})

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

// Simule chaque API selon l'URL appelée ; `overrides` remplace une réponse par domaine
function stubApis(overrides = {}) {
  const routes = {
    'raw.githubusercontent.com': () => reply(FRIBB),
    'graphql.anilist.co': () => reply({ data: { Media: KUSURIYA_ANILIST } }),
    'api.themoviedb.org': () => reply(tmdbShow()),
    'api.tvmaze.com/lookup': () => reply({ id: 12345 }),
    'api.tvmaze.com/shows': () => reply({
      id: 12345, name: 'The Bear', status: 'Running', externals: { imdb: 'tt14452776' },
      _embedded: { previousepisode: { season: 4, number: 10, airstamp: '2025-06-25T04:00:00+00:00' } },
    }),
    ...overrides,
  }
  const fetchMock = vi.fn(async (url) => {
    // la clé la plus précise gagne ('api.themoviedb.org/3/movie' avant 'api.themoviedb.org')
    const key = Object.keys(routes).sort((a, b) => b.length - a.length).find((k) => url.includes(k))
    if (!key) throw new Error(`URL non simulée : ${url}`)
    return routes[key]()
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const callsTo = (fetchMock, domain) => fetchMock.mock.calls.filter(([url]) => url.includes(domain)).length

describe('Fiche œuvre vérifiée', () => {
  beforeEach(async () => {
    await testDatabase.animeMapping.deleteMany()
    await testDatabase.workCache.deleteMany()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('anime vérifié sur TMDB', async () => {
    stubApis()

    const result = await getWork('anilist', 195516)

    expect(result.success).toBe(true)
    expect(result.work.nextEpisode).toMatchObject({ confidence: 'confirmed', value: { number: 11 } })
    expect(result.work.checkedWith).toEqual({ source: 'tmdb', id: 220542, match: 'high' })
  })

  it('série vérifiée sur TVmaze', async () => {
    stubApis({
      'api.themoviedb.org': () => reply(tmdbShow({
        id: 136315,
        name: 'The Bear',
        next_episode_to_air: null,
        last_episode_to_air: { season_number: 4, episode_number: 10, overview: '…' },
        external_ids: { imdb_id: 'tt14452776' },
      })),
    })

    const result = await getWork('tmdb', 136315)

    expect(result.work.checkedWith).toEqual({ source: 'tvmaze', id: 12345, match: 'high' })
    expect(result.work.lastEpisode.confidence).toBe('confirmed')
    expect(result.work.anilistIds).toBeUndefined() // pas un anime
  })

  it('film et série TMDB de même numéro : deux fiches distinctes', async () => {
    const fetchMock = stubApis({
      'api.themoviedb.org/3/movie': () => reply({
        id: 220542, title: 'Un film', poster_path: null, release_date: '2027-01-01',
        release_dates: { results: [{ iso_3166_1: 'FR', release_dates: [{ release_date: '2027-02-18T00:00:00.000Z', type: 3 }] }] },
      }),
    })

    const movie = await getWork(workSource({ source: 'tmdb', type: 'movie' }), 220542)
    const series = await getWork(workSource({ source: 'tmdb', type: 'tv' }), 220542)
    const movieAgain = await getWork('tmdb-movie', 220542)

    expect(movie.work).toMatchObject({ source: 'tmdb-movie', title: 'Un film', frReleaseDate: '2027-02-18' })
    expect(series.work.title).toBe('Les Carnets de l’apothicaire')
    expect(movieAgain.work.title).toBe('Un film')
    expect(callsTo(fetchMock, '/movie/')).toBe(1) // le 3e appel vient du cache
  })

  it('deuxième appel servi par le cache', async () => {
    const fetchMock = stubApis()

    await getWork('anilist', 195516)
    const second = await getWork('anilist', 195516)

    expect(callsTo(fetchMock, 'graphql.anilist.co')).toBe(1)
    expect(second.work.nextEpisode.confidence).toBe('confirmed')
  })

  it('vérification en panne → fiche quand même', async () => {
    stubApis({ 'api.themoviedb.org': () => reply({}, 500) })

    const result = await getWork('anilist', 195516)

    expect(result.success).toBe(true)
    expect(result.work.checkedWith).toBeNull()
    expect(result.work.nextEpisode.confidence).toBe('normal')
  })

  it('référence en panne → dernière info connue', async () => {
    await saveCachedWork('anilist', 195516, { source: 'anilist', id: 195516, title: 'En cache' })
    await testDatabase.workCache.update({
      where: { source_sourceId: { source: 'anilist', sourceId: 195516 } },
      data: { fetchedAt: new Date(Date.now() - 7 * 3600 * 1000) }, // il y a 7 h : périmée
    })
    stubApis({ 'graphql.anilist.co': () => reply({}, 429) })

    const result = await getWork('anilist', 195516)

    expect(result).toEqual({
      success: true,
      work: { source: 'anilist', id: 195516, title: 'En cache', stale: true },
    })
  })

  it('référence en panne sans cache → upstream', async () => {
    stubApis({ 'graphql.anilist.co': () => reply({}, 429) })

    await expect(getWork('anilist', 195516)).resolves.toEqual({
      success: false,
      reason: 'upstream',
      msg: 'AniList a répondu 429',
    })
  })

  it('fiche TMDB d’un anime signale ses saisons AniList', async () => {
    stubApis({ 'api.themoviedb.org': () => reply(tmdbShow({ id: 209867, name: 'Frieren', external_ids: {} })) })

    const result = await getWork('tmdb', 209867)

    expect(result.work.anilistIds.sort()).toEqual([154587, 209939])
  })
})
