import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getWork } from '../src/services/works.service.js'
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
    const key = Object.keys(routes).find((k) => url.includes(k))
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

  it('série TMDB sans id IMDb → pas de vérification', async () => {
    const fetchMock = stubApis({ 'api.themoviedb.org': () => reply(tmdbShow({ id: 1, external_ids: {} })) })

    const result = await getWork('tmdb', 1)

    expect(result.work.checkedWith).toBeNull()
    expect(callsTo(fetchMock, 'api.tvmaze.com')).toBe(0)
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

  it('anime absent de la liste de correspondance → pas de vérification', async () => {
    const fetchMock = stubApis({ 'raw.githubusercontent.com': () => reply([]) })

    const result = await getWork('anilist', 195516)

    expect(result.work.checkedWith).toBeNull()
    expect(callsTo(fetchMock, 'api.themoviedb.org')).toBe(0)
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

  it('réseau coupé → dernière info connue', async () => {
    await saveCachedWork('anilist', 195516, { title: 'En cache' })
    await testDatabase.workCache.update({
      where: { source_sourceId: { source: 'anilist', sourceId: 195516 } },
      data: { fetchedAt: new Date(Date.now() - 7 * 3600 * 1000) },
    })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(getWork('anilist', 195516)).resolves.toEqual({
      success: true,
      work: { title: 'En cache', stale: true },
    })
  })

  it('réseau coupé sans cache → erreur levée', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(getWork('anilist', 195516)).rejects.toThrow('fetch failed')
  })

  it('vérification injoignable → fiche quand même', async () => {
    stubApis({ 'api.themoviedb.org': () => { throw new TypeError('fetch failed') } })

    const result = await getWork('anilist', 195516)

    expect(result.work.checkedWith).toBeNull()
  })

  it('cache périmé → nouvel appel', async () => {
    await saveCachedWork('anilist', 195516, { title: 'Vieux' })
    await testDatabase.workCache.update({
      where: { source_sourceId: { source: 'anilist', sourceId: 195516 } },
      data: { fetchedAt: new Date(Date.now() - 7 * 3600 * 1000) },
    })
    stubApis()

    const result = await getWork('anilist', 195516)

    expect(result.work.title).toBe('Kusuriya no Hitorigoto 3rd Season')
  })

  it('référence en panne sans cache → upstream', async () => {
    stubApis({ 'graphql.anilist.co': () => reply({}, 429) })

    await expect(getWork('anilist', 195516)).resolves.toEqual({
      success: false,
      reason: 'upstream',
      msg: 'AniList a répondu 429',
    })
  })

  it('œuvre inconnue → not_found, même avec un cache', async () => {
    await saveCachedWork('anilist', 195516, { title: 'En cache' })
    await testDatabase.workCache.update({
      where: { source_sourceId: { source: 'anilist', sourceId: 195516 } },
      data: { fetchedAt: new Date(Date.now() - 7 * 3600 * 1000) },
    })
    stubApis({ 'graphql.anilist.co': () => reply({ data: { Media: null } }, 404) })

    await expect(getWork('anilist', 195516)).resolves.toMatchObject({ success: false, reason: 'not_found' })
  })

  it('fiche TMDB d’un anime signale ses saisons AniList', async () => {
    stubApis({ 'api.themoviedb.org': () => reply(tmdbShow({ id: 209867, name: 'Frieren', external_ids: {} })) })

    const result = await getWork('tmdb', 209867)

    expect(result.work.anilistIds.sort()).toEqual([154587, 209939])
  })
})
