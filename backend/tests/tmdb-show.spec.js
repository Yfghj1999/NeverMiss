import { afterEach, describe, expect, it, vi } from 'vitest'
import { getTvShow } from '../src/services/tmdb.service.js'

const tmdbShow = (overrides) => ({
  id: 136315,
  name: 'The Bear',
  poster_path: '/bear.jpg',
  status: 'Returning Series',
  number_of_episodes: 38,
  next_episode_to_air: { season_number: 5, episode_number: 1, air_date: '2027-06-24', overview: 'Spoiler' },
  last_episode_to_air: { season_number: 4, episode_number: 10, air_date: '2025-06-25', overview: 'Carmy ferme le restaurant.' },
  external_ids: { imdb_id: 'tt14452776' },
  ...overrides,
})

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

describe('Fiche série TMDB', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('normalise une série avec épisode à venir', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(tmdbShow()))
    vi.stubGlobal('fetch', fetchMock)

    const result = await getTvShow(136315)

    expect(result.success).toBe(true)
    expect(result.show).toMatchObject({
      source: 'tmdb',
      id: 136315,
      title: 'The Bear',
      poster: 'https://image.tmdb.org/t/p/w500/bear.jpg',
      status: 'airing',
      episodes: 38,
      nextEpisode: { season: 5, number: 1, airsAt: '2027-06-24T00:00:00.000Z' },
      sequels: [],
      externalIds: { imdb: 'tt14452776' },
    })
    expect(result.show.nextEpisode.overview).toBeUndefined() // pas de spoiler sur l'épisode à venir
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toContain('/3/tv/136315?')
    expect(url).toContain('append_to_response=external_ids')
    expect(options.headers.Authorization).toMatch(/^Bearer /)
  })

  it('garde le résumé du dernier épisode', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(tmdbShow())))

    const { show } = await getTvShow(136315)

    expect(show.lastEpisode).toEqual({ season: 4, number: 10, overview: 'Carmy ferme le restaurant.' })
  })

  it('traduit les statuts TMDB', async () => {
    const cases = [['Ended', 'finished'], ['Canceled', 'finished'], ['Planned', 'upcoming'], ['In Production', 'upcoming'], ['Pilot', 'upcoming'], ['???', 'unknown']]
    for (const [tmdbStatus, expected] of cases) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(tmdbShow({ status: tmdbStatus, next_episode_to_air: null }))))
      await expect(getTvShow(1)).resolves.toMatchObject({ show: { status: expected, nextEpisode: null } })
    }
  })

  it('404 → not_found', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({ success: false }, 404)))

    await expect(getTvShow(999999999)).resolves.toEqual({ success: false, reason: 'not_found', msg: 'série TMDB introuvable' })
  })

  it('autre erreur → upstream', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({}, 500)))

    await expect(getTvShow(1)).resolves.toEqual({ success: false, reason: 'upstream', msg: 'TMDB a répondu 500' })
  })

  it('date du prochain épisode vide ou absente → airsAt null, sans planter', async () => {
    for (const air_date of ['', null]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(tmdbShow({
        next_episode_to_air: { season_number: 5, episode_number: 1, air_date },
      }))))
      await expect(getTvShow(1)).resolves.toMatchObject({ show: { nextEpisode: { number: 1, airsAt: null } } })
    }
  })

  it('appel limité dans le temps', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(tmdbShow()))
    vi.stubGlobal('fetch', fetchMock)

    await getTvShow(1)

    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })
})
