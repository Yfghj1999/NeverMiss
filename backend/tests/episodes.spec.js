import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getEpisodeSummary } from '../src/services/episodes.service.js'
import { testDatabase } from '../database/test-client.js'

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

// Kusuriya S3 : AniList 195516 ↔ TMDB 220542, saison 1, décalage 48
const FRIBB = [{ anilist_id: 195516, themoviedb_id: { tv: 220542 }, season: { tmdb: 1 }, episode_offset: { tmdb: 48 } }]

// `tmdb(url)` répond aux appels TMDB ; chaque test utilise un épisode différent (cache 24 h)
function stubApis({ fribb = FRIBB, tmdb }) {
  const fetchMock = vi.fn(async (url) => {
    if (url.includes('raw.githubusercontent.com')) return reply(fribb)
    if (url.includes('api.themoviedb.org')) return tmdb(url)
    throw new Error(`URL non simulée : ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('Résumé d’un épisode', () => {
  beforeEach(async () => {
    await testDatabase.animeMapping.deleteMany()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('anime : convertit l’épisode avec le décalage Fribb', async () => {
    const fetchMock = stubApis({ tmdb: () => reply({ name: 'Le banquet', overview: 'Maomao enquête.' }) })

    const result = await getEpisodeSummary('anilist', 195516, null, 10)

    const tmdbUrl = fetchMock.mock.calls.map(([url]) => url).find((url) => url.includes('themoviedb'))
    expect(tmdbUrl).toContain('/tv/220542/season/1/episode/58')
    expect(result.summary).toMatchObject({ number: 10, overview: 'Maomao enquête.', language: 'fr' })
  })

  it('résumé français vide → résumé anglais', async () => {
    stubApis({
      tmdb: (url) => reply(url.includes('language=fr-FR')
        ? { name: 'Épisode 1', overview: '' }
        : { name: 'Pilot', overview: 'Walter White learns he has cancer.' }),
    })

    const result = await getEpisodeSummary('tmdb', 1396, 1, 1)

    expect(result.summary).toMatchObject({ overview: 'Walter White learns he has cancer.', language: 'en' })
  })

  it('résumé absent : redemandé après 1 h', async () => {
    // épisode sorti le jour même : TMDB n'a pas encore de résumé, il en aura un plus tard
    vi.useFakeTimers({ toFake: ['Date'] })
    let overview = ''
    stubApis({ tmdb: () => reply({ name: 'Épisode 2', overview }) })
    await getEpisodeSummary('tmdb', 1396, 1, 2)

    overview = 'Walter cuisine.'
    vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000) // 2 h plus tard
    const later = await getEpisodeSummary('tmdb', 1396, 1, 2)
    vi.useRealTimers()

    expect(later.summary.overview).toBe('Walter cuisine.')
  })

  it('anime sans correspondance → pas de résumé', async () => {
    const fetchMock = stubApis({ fribb: [], tmdb: () => reply({ overview: 'ne doit pas être appelé' }) })

    const result = await getEpisodeSummary('anilist', 999999, null, 1)

    expect(result.summary).toMatchObject({ overview: null, language: null })
    expect(fetchMock.mock.calls.some(([url]) => url.includes('themoviedb'))).toBe(false)
  })
})
