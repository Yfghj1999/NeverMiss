import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAnimeBatch } from '../src/services/anilist.service.js'
import { getWork, refreshWork } from '../src/services/works.service.js'
import { refreshAll } from '../src/services/surveillance.service.js'
import { saveCachedWork } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

// Rafraîchissement de la nuit : AniList par paquets (limite de 30 requêtes/min), cache ignoré,
// et une panne ne doit jamais arrêter la nuit entière.
const KUSURIYA = {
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

// AniList répond toujours KUSURIYA (seul ou en page) ; pas de correspondance TMDB (liste Fribb vide)
function stubApis() {
  const fetchMock = vi.fn(async (url, options) => {
    if (url.includes('raw.githubusercontent.com')) return reply([])
    if (url.includes('graphql.anilist.co')) {
      return JSON.parse(options.body).variables.ids
        ? reply({ data: { Page: { media: [KUSURIYA] } } })
        : reply({ data: { Media: KUSURIYA } })
    }
    throw new Error(`URL non simulée : ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const anilistCalls = (fetchMock) => fetchMock.mock.calls.filter(([url]) => url.includes('graphql.anilist.co'))

describe('Rafraîchissement de la nuit', () => {
  beforeEach(async () => {
    await testDatabase.animeMapping.deleteMany()
    await testDatabase.workCache.deleteMany()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('getAnimeBatch : un seul appel pour plusieurs ids, ids absents en not_found', async () => {
    const fetchMock = stubApis()

    const results = await getAnimeBatch([195516, 999])

    expect(anilistCalls(fetchMock)).toHaveLength(1)
    expect(anilistCalls(fetchMock)[0][1].body).toContain('"ids":[195516,999]')
    expect(results.get(195516).success).toBe(true)
    expect(results.get(195516).show.title).toBeDefined()
    expect(results.get(999)).toEqual({ success: false, reason: 'not_found', msg: expect.any(String) })
  })

  it('refreshWork ignore le cache encore frais', async () => {
    const fetchMock = stubApis()
    await saveCachedWork('anilist', 195516, { title: 'ancienne' })

    const result = await refreshWork('anilist', 195516)

    expect(anilistCalls(fetchMock)).toHaveLength(1)
    expect(result.work.title).toBe('Kusuriya no Hitorigoto 3rd Season')
    expect((await getWork('anilist', 195516)).work.title).toBe('Kusuriya no Hitorigoto 3rd Season')
  })

  it('refreshWork ne lève jamais', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('réseau') }))

    expect(await refreshWork('tmdb', 136315)).toEqual({ success: false, reason: 'upstream', msg: expect.any(String) })
  })

  it('refreshAll : un film suivi est rafraîchi comme film, pas comme série', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url.includes('/movie/7')) return reply({ id: 7, title: 'Film', release_dates: { results: [] } })
      throw new Error(`URL non simulée : ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const { works, failed } = await refreshAll([{ source: 'tmdb-movie', sourceId: 7, type: 'movie' }], { wait: async () => {} })

    expect(failed).toBe(0)
    expect(works.get('tmdb-movie:7')).toMatchObject({ source: 'tmdb-movie', title: 'Film' })
  })
})
