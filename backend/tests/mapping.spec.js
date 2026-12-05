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

  it('décalage 0 et saison inconnue par défaut', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse(FRIBB_EXTRACT)))

    await expect(findTmdbForAnilist(20)).resolves.toMatchObject({
      tmdbId: 46260,
      tmdbSeason: null,
      tmdbEpisodeOffset: 0,
    })
  })

  it('ne retélécharge pas une liste de moins de 7 jours', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse(FRIBB_EXTRACT))
    vi.stubGlobal('fetch', fetchMock)

    await findTmdbForAnilist(195516)
    await findTmdbForAnilist(20)

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retélécharge une liste de plus de 7 jours', async () => {
    await replaceAnimeMappings([{ anilistId: 1, tmdbId: 10, tmdbSeason: null, tmdbEpisodeOffset: 0 }])
    await testDatabase.animeMapping.updateMany({ data: { updatedAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) } })
    const fetchMock = vi.fn().mockResolvedValue(okResponse(FRIBB_EXTRACT))
    vi.stubGlobal('fetch', fetchMock)

    await findTmdbForAnilist(195516)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    await expect(findTmdbForAnilist(1)).resolves.toBeNull() // ancienne liste remplacée
  })

  it('garde l’ancienne liste si le téléchargement échoue', async () => {
    await replaceAnimeMappings([{ anilistId: 1, tmdbId: 10, tmdbSeason: null, tmdbEpisodeOffset: 0 }])
    await testDatabase.animeMapping.updateMany({ data: { updatedAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }))
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(findTmdbForAnilist(1)).resolves.toMatchObject({ tmdbId: 10 })
  })

  it('garde l’ancienne liste si le réseau est coupé', async () => {
    await replaceAnimeMappings([{ anilistId: 1, tmdbId: 10, tmdbSeason: null, tmdbEpisodeOffset: 0 }])
    await testDatabase.animeMapping.updateMany({ data: { updatedAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) } })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(findTmdbForAnilist(1)).resolves.toMatchObject({ tmdbId: 10 })
  })

  it('inconnu → null', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse(FRIBB_EXTRACT)))

    await expect(findTmdbForAnilist(999999)).resolves.toBeNull()
  })

  it('retrouve les œuvres AniList d’une série TMDB', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse(FRIBB_EXTRACT)))

    await expect(findAnilistForTmdb(220542)).resolves.toEqual([195516])
    await expect(findAnilistForTmdb(1)).resolves.toEqual([])
  })

  it('téléchargement limité dans le temps', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse(FRIBB_EXTRACT))
    vi.stubGlobal('fetch', fetchMock)

    await refreshMappings()

    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })
})
