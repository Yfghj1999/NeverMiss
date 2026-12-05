import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findTmdbForAnilist, findAnilistForTmdb, refreshMappings } from '../src/services/mapping.service.js'
import { replaceAnimeMappings } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

// Extrait de la liste Fribb/anime-lists (format réel, vérifié le 05/12/2026)
const FRIBB_EXTRACT = [
  {
    type: 'TV',
    anilist_id: 195516,
    mal_id: 61987,
    themoviedb_id: { tv: 220542 },
    season: { tvdb: 3, tmdb: 1 },
    episode_offset: { tmdb: 48 },
  },
  { type: 'TV', anidb_id: 1, themoviedb_id: { tv: 1 } },          // pas d'id AniList
  { type: 'MOVIE', anilist_id: 5, themoviedb_id: { movie: 1 } },  // film : pas de série TMDB
  { type: 'TV', anilist_id: 20, themoviedb_id: { tv: 46260 } },   // ni saison ni décalage
]

const okResponse = (body) => ({ ok: true, status: 200, json: async () => body })

describe('Correspondance AniList ↔ TMDB', () => {
  beforeEach(async () => {
    await testDatabase.animeMapping.deleteMany()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('garde seulement les anime reliés à une série TMDB', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse(FRIBB_EXTRACT)))

    const result = await refreshMappings()

    expect(result).toEqual({ success: true, count: 2 })
    await expect(findTmdbForAnilist(195516)).resolves.toEqual({
      tmdbId: 220542,
      tmdbSeason: 1,
      tmdbEpisodeOffset: 48,
      match: 'high',
    })
    await expect(findTmdbForAnilist(5)).resolves.toBeNull()
  })

  it('garde l’ancienne liste si le téléchargement échoue', async () => {
    await replaceAnimeMappings([{ anilistId: 1, tmdbId: 10, tmdbSeason: null, tmdbEpisodeOffset: 0 }])
    await testDatabase.animeMapping.updateMany({ data: { updatedAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }))
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(findTmdbForAnilist(1)).resolves.toMatchObject({ tmdbId: 10 })
  })

  it('un téléchargement raté n’est pas retenté à chaque appel', async () => {
    vi.resetModules() // état du module (dernier échec) remis à zéro
    const { findAnilistForTmdb: find } = await import('../src/services/mapping.service.js')
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503 })
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    await find(1)
    await find(2)
    await find(3)

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('une liste périmée est rafraîchie sans faire attendre', async () => {
    vi.resetModules()
    const { findTmdbForAnilist: find } = await import('../src/services/mapping.service.js')
    await replaceAnimeMappings([{ anilistId: 1, tmdbId: 10, tmdbSeason: null, tmdbEpisodeOffset: 0 }])
    await testDatabase.animeMapping.updateMany({ data: { updatedAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) } })
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {}))) // GitHub ne répond jamais

    await expect(find(1)).resolves.toMatchObject({ tmdbId: 10 })
  })
})
