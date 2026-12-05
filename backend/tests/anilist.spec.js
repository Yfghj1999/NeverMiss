import { afterEach, describe, expect, it, vi } from 'vitest'
import { getAnime } from '../src/services/anilist.service.js'

// Réponses inspirées des vraies données AniList vérifiées le 05/12/2026
const media = (overrides) => ({
  id: 195516,
  idMal: 61987,
  title: { romaji: 'Kusuriya no Hitorigoto 3rd Season', english: 'The Apothecary Diaries Season 3' },
  coverImage: { large: 'https://img.anili.st/kusuriya3.jpg' },
  status: 'RELEASING',
  episodes: 12,
  nextAiringEpisode: { episode: 11, airingAt: 1796997600 },
  relations: { edges: [] },
  ...overrides,
})

const anilistReply = (Media) => ({ ok: true, status: 200, json: async () => ({ data: { Media } }) })

describe('Service AniList', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('normalise un anime en diffusion', async () => {
    const fetchMock = vi.fn().mockResolvedValue(anilistReply(media()))
    vi.stubGlobal('fetch', fetchMock)

    const result = await getAnime(195516)

    expect(result.success).toBe(true)
    expect(result.show).toMatchObject({
      source: 'anilist',
      id: 195516,
      title: 'The Apothecary Diaries Season 3',
      poster: 'https://img.anili.st/kusuriya3.jpg',
      status: 'airing',
      episodes: 12,
      nextEpisode: { season: null, number: 11, airsAt: '2026-12-11T14:00:00.000Z' },
      lastEpisode: { season: null, number: 10 },
      sequels: [],
      externalIds: { mal: 61987 },
    })
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('https://graphql.anilist.co')
    expect(JSON.parse(options.body).variables).toEqual({ id: 195516 })
  })

  it('repère une suite annoncée', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(anilistReply(media({
      id: 154587,
      title: { romaji: 'Sousou no Frieren', english: null },
      status: 'FINISHED',
      episodes: 28,
      nextAiringEpisode: null,
      relations: {
        edges: [
          { relationType: 'ADAPTATION', node: { id: 1, type: 'MANGA', title: { romaji: 'Sousou no Frieren' }, status: 'RELEASING', startDate: { year: 2020 } } },
          { relationType: 'SEQUEL', node: { id: 209939, type: 'ANIME', title: { romaji: 'Sousou no Frieren 3rd Season' }, status: 'NOT_YET_RELEASED', startDate: { year: 2027 } } },
        ],
      },
    }))))

    const { show } = await getAnime(154587)

    expect(show.title).toBe('Sousou no Frieren')
    expect(show.status).toBe('finished')
    expect(show.nextEpisode).toBeNull()
    expect(show.lastEpisode).toEqual({ season: null, number: 28 })
    expect(show.sequels).toEqual([
      { id: 209939, title: 'Sousou no Frieren 3rd Season', status: 'NOT_YET_RELEASED', startYear: 2027 },
    ])
  })

  it('pas de dernier épisode avant le premier', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(anilistReply(media({
      status: 'NOT_YET_RELEASED',
      nextAiringEpisode: { episode: 1, airingAt: 1796997600 },
    }))))

    const { show } = await getAnime(195516)

    expect(show.status).toBe('upcoming')
    expect(show.lastEpisode).toBeNull()
  })

  it('traduit les statuts en pause et annulé', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(anilistReply(media({ status: 'HIATUS', nextAiringEpisode: null }))))
    await expect(getAnime(1)).resolves.toMatchObject({ show: { status: 'paused' } })

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(anilistReply(media({ status: 'CANCELLED', nextAiringEpisode: null }))))
    await expect(getAnime(1)).resolves.toMatchObject({ show: { status: 'finished' } })
  })

  it('inconnu → not_found', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ data: { Media: null }, errors: [{ message: 'Not Found.', status: 404 }] }),
    }))

    await expect(getAnime(999999999)).resolves.toEqual({
      success: false,
      reason: 'not_found',
      msg: 'œuvre AniList introuvable',
    })
  })

  it('limite atteinte → upstream', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429, json: async () => ({}) }))

    await expect(getAnime(195516)).resolves.toEqual({
      success: false,
      reason: 'upstream',
      msg: 'AniList a répondu 429',
    })
  })

  it('appel limité dans le temps', async () => {
    const fetchMock = vi.fn().mockResolvedValue(anilistReply(media()))
    vi.stubGlobal('fetch', fetchMock)

    await getAnime(195516)

    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })
})
