import { afterEach, describe, expect, it, vi } from 'vitest'
import { frenchReleaseDate, getMovie } from '../src/services/tmdb.service.js'

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

// release_dates de TMDB : une liste par pays, chaque sortie a un type
// (1 avant-première, 2 limitée, 3 cinéma, 4 numérique, 5 physique, 6 télé)
const country = (iso, ...dates) => ({ iso_3166_1: iso, release_dates: dates.map(([release_date, type]) => ({ release_date, type })) })

const tmdbMovie = (overrides) => ({
  id: 1566920,
  title: "Les Carnets de l'apothicaire : The Late Lady's Treasure",
  poster_path: '/apo.jpg',
  release_date: '2026-12-11',
  release_dates: { results: [
    country('JP', ['2026-12-11T00:00:00.000Z', 3]),
    country('FR', ['2027-03-10T00:00:00.000Z', 4], ['2027-02-18T00:00:00.000Z', 3], ['2027-02-02T00:00:00.000Z', 1]),
  ] },
  ...overrides,
})

describe('Date de sortie au cinéma en France', () => {
  it('garde la plus ancienne sortie cinéma française (types 2 et 3)', () => {
    expect(frenchReleaseDate(tmdbMovie().release_dates)).toBe('2027-02-18')
    expect(frenchReleaseDate({ results: [country('FR', ['2027-05-01T00:00:00.000Z', 3], ['2027-04-01T00:00:00.000Z', 2])] })).toBe('2027-04-01')
  })

  it('null sans sortie cinéma en France', () => {
    expect(frenchReleaseDate({ results: [country('JP', ['2026-12-11T00:00:00.000Z', 3])] })).toBeNull()
    expect(frenchReleaseDate({ results: [country('FR', ['2027-03-10T00:00:00.000Z', 4])] })).toBeNull()
    expect(frenchReleaseDate(undefined)).toBeNull()
  })
})

describe('Fiche film TMDB', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('film à venir en France : la date française tient lieu de prochain épisode', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(tmdbMovie())))
    const result = await getMovie(1566920, new Date('2026-12-24T10:00:00Z'))
    expect(result).toMatchObject({ success: true, work: {
      source: 'tmdb-movie', id: 1566920, title: "Les Carnets de l'apothicaire : The Late Lady's Treasure",
      poster: 'https://image.tmdb.org/t/p/w500/apo.jpg', status: 'upcoming', frReleaseDate: '2027-02-18',
      nextEpisode: { value: { season: null, number: null, airsAt: '2027-02-18T00:00:00.000Z' }, confidence: 'normal' },
      lastEpisode: { value: null }, seasons: [], sequels: [],
    } })
    expect(fetch.mock.calls[0][0]).toContain('/movie/1566920?')
    expect(fetch.mock.calls[0][0]).toContain('append_to_response=release_dates')
  })

  it('sorti en France le jour même : released', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(tmdbMovie())))
    const result = await getMovie(1566920, new Date('2027-02-18T06:00:00Z'))
    expect(result.work.status).toBe('released')
  })

  it('pas de date française : upcoming, sans prochain épisode', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(tmdbMovie({ release_dates: { results: [] } }))))
    const result = await getMovie(1566920, new Date('2026-12-24T10:00:00Z'))
    expect(result.work).toMatchObject({ status: 'upcoming', frReleaseDate: null, nextEpisode: { value: null } })
  })

  it('404 → not_found, autre erreur → upstream', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({}, 404)))
    expect(await getMovie(1)).toMatchObject({ success: false, reason: 'not_found' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({}, 503)))
    expect(await getMovie(1)).toMatchObject({ success: false, reason: 'upstream' })
  })
})
