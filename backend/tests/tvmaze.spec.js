import { afterEach, describe, expect, it, vi } from 'vitest'
import { getShowByImdb } from '../src/services/tvmaze.service.js'

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

const tvmazeShow = (overrides) => ({
  id: 12345,
  name: 'The Bear',
  status: 'Running',
  image: { medium: 'https://static.tvmaze.com/bear.jpg' },
  externals: { imdb: 'tt14452776' },
  _embedded: {
    previousepisode: { season: 5, number: 8, airstamp: '2026-06-25T04:00:00+00:00', summary: '<p>Résumé</p>' },
  },
  ...overrides,
})

describe('Vérification TVmaze', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('retrouve une série par son id IMDb', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply({ id: 12345, name: 'The Bear' }))
      .mockResolvedValueOnce(reply(tvmazeShow()))
    vi.stubGlobal('fetch', fetchMock)

    const result = await getShowByImdb('tt14452776')

    expect(result.success).toBe(true)
    expect(result.show).toMatchObject({
      source: 'tvmaze',
      id: 12345,
      title: 'The Bear',
      status: 'airing',
      nextEpisode: null,
      lastEpisode: { season: 5, number: 8 },
      externalIds: { imdb: 'tt14452776' },
    })
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.tvmaze.com/lookup/shows?imdb=tt14452776')
    expect(fetchMock.mock.calls[1][0]).toBe('https://api.tvmaze.com/shows/12345?embed[]=nextepisode&embed[]=previousepisode')
  })

  it('normalise le prochain épisode', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(reply({ id: 12345 }))
      .mockResolvedValueOnce(reply(tvmazeShow({
        _embedded: { nextepisode: { season: 6, number: 1, airstamp: '2027-06-24T04:00:00+00:00' } },
      }))))

    const { show } = await getShowByImdb('tt14452776')

    expect(show.nextEpisode).toEqual({ season: 6, number: 1, airsAt: '2027-06-24T04:00:00.000Z' })
    expect(show.lastEpisode).toBeNull()
  })

  it('traduit les statuts TVmaze', async () => {
    const cases = [['Ended', 'finished'], ['In Development', 'upcoming'], ['To Be Determined', 'paused'], ['???', 'unknown']]
    for (const [tvmazeStatus, expected] of cases) {
      vi.stubGlobal('fetch', vi.fn()
        .mockResolvedValueOnce(reply({ id: 1 }))
        .mockResolvedValueOnce(reply(tvmazeShow({ status: tvmazeStatus }))))
      await expect(getShowByImdb('tt1')).resolves.toMatchObject({ show: { status: expected } })
    }
  })

  it('id IMDb inconnu → not_found', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(null, 404)))

    await expect(getShowByImdb('tt0000000')).resolves.toEqual({ success: false, reason: 'not_found', msg: 'série TVmaze introuvable' })
  })

  it('limite atteinte → upstream', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(null, 429)))

    await expect(getShowByImdb('tt1')).resolves.toEqual({ success: false, reason: 'upstream', msg: 'TVmaze a répondu 429' })
  })

  it('épisode pas encore daté → airsAt null', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(reply({ id: 1 }))
      .mockResolvedValueOnce(reply(tvmazeShow({ _embedded: { nextepisode: { season: 6, number: 1, airstamp: null } } }))))

    const { show } = await getShowByImdb('tt1')

    expect(show.nextEpisode).toEqual({ season: 6, number: 1, airsAt: null })
  })

  it('appels limités dans le temps', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply({ id: 1 }))
      .mockResolvedValueOnce(reply(tvmazeShow()))
    vi.stubGlobal('fetch', fetchMock)

    await getShowByImdb('tt1')

    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
    expect(fetchMock.mock.calls[1][1].signal).toBeInstanceOf(AbortSignal)
  })
})
