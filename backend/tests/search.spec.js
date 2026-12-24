import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { searchAll } from '../src/services/search.service.js'
import { testDatabase } from '../database/test-client.js'

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

const FRIEREN_ANILIST = {
  id: 154587,
  title: { romaji: 'Sousou no Frieren', english: 'Frieren', native: '葬送のフリーレン' },
  coverImage: { large: null },
  startDate: { year: 2023, month: 9, day: 29 },
  averageScore: 90,
  description: '',
}

const tmdbTv = (overrides) => ({
  id: 209867,
  media_type: 'tv',
  name: 'Frieren',
  original_name: '葬送のフリーレン', // TMDB donne le titre original en japonais
  first_air_date: '2023-09-29',
  genre_ids: [16],
  original_language: 'ja',
  poster_path: null,
  ...overrides,
})

// Chaque test utilise un mot-clé unique : les recherches sont en cache 10 min
function stubApis({ tmdb = [], anilist = [], fribb = [], anilistStatus = 200 }) {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    if (url.includes('api.themoviedb.org')) return reply({ results: tmdb })
    if (url.includes('graphql.anilist.co')) return reply({ data: { Page: { media: anilist } } }, anilistStatus)
    if (url.includes('raw.githubusercontent.com')) return reply(fribb)
    throw new Error(`URL non simulée : ${url}`)
  }))
}

describe('Recherche unifiée', () => {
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

  it('retire le doublon TMDB d’un anime connu de la liste', async () => {
    stubApis({
      tmdb: [tmdbTv({ name: 'Frieren : Au-delà du voyage' })], // titre différent : seule la liste peut relier
      anilist: [FRIEREN_ANILIST],
      fribb: [{ anilist_id: 154587, themoviedb_id: { tv: 209867 } }],
    })

    const { media } = await searchAll('frieren-liste')

    expect(media.map((m) => m.source)).toEqual(['anilist'])
  })

  it('retire le doublon TMDB par titre et année', async () => {
    stubApis({ tmdb: [tmdbTv({ id: 1 })], anilist: [FRIEREN_ANILIST] })

    const { media } = await searchAll('frieren-titre')

    expect(media).toHaveLength(1)
    expect(media[0]).toMatchObject({ source: 'anilist', id: 154587 })
  })

  it('film d’animation japonais : on garde le film TMDB (il connaît la sortie en France), pas sa copie AniList', async () => {
    stubApis({
      tmdb: [{ id: 508883, media_type: 'movie', title: 'Le Garçon et le Héron', original_title: '君たちはどう生きるか', release_date: '2023-07-14', genre_ids: [16], original_language: 'ja' }],
      anilist: [{ id: 136917, title: { romaji: 'Kimitachi wa Dou Ikiru ka', english: 'The Boy and the Heron', native: '君たちはどう生きるか' }, coverImage: { large: null }, startDate: { year: 2023, month: 7, day: 14 }, averageScore: 80, description: '' }],
    })

    const { media } = await searchAll('heron-japonais')

    expect(media.map((m) => m.source)).toEqual(['tmdb'])
  })

  it('garde un film d’animation non japonais', async () => {
    stubApis({
      tmdb: [{ id: 150540, media_type: 'movie', title: 'Frieren', release_date: '2023-06-01', genre_ids: [16], original_language: 'en' }],
      anilist: [FRIEREN_ANILIST],
    })

    const { media } = await searchAll('frieren-occidental')

    expect(media.map((m) => m.source)).toEqual(['tmdb', 'anilist'])
  })

  it('AniList en panne → résultats TMDB seuls', async () => {
    stubApis({ tmdb: [tmdbTv({ id: 1396, name: 'Breaking Bad', genre_ids: [18], original_language: 'en' })], anilistStatus: 429 })

    const result = await searchAll('breaking-panne')

    expect(result.success).toBe(true)
    expect(result.media.map((m) => m.source)).toEqual(['tmdb'])
  })

  it('film AniList (format MOVIE) de la même année qu’un film d’animation japonais TMDB : retiré', async () => {
    stubApis({
      tmdb: [{ id: 1566920, media_type: 'movie', title: 'Les Carnets de l’apothicaire : The Late Lady’s Treasure', original_title: '劇場版 薬屋のひとりごと', release_date: '2026-12-11', genre_ids: [16], original_language: 'ja' }],
      anilist: [
        { id: 200929, format: 'MOVIE', title: { romaji: 'Kusuriya no Hitorigoto: Bouhi no Hihou', english: 'The Apothecary Diaries: The Late Lady’s Treasure', native: '薬屋のひとりごと 亡妃の秘宝' }, coverImage: { large: null }, startDate: { year: 2026, month: 12, day: 11 }, averageScore: null, description: '' },
        { id: 161645, format: 'TV', title: { romaji: 'Kusuriya no Hitorigoto', english: 'The Apothecary Diaries', native: '薬屋のひとりごと' }, coverImage: { large: null }, startDate: { year: 2023, month: 10, day: 22 }, averageScore: 85, description: '' },
      ],
    })

    const { media } = await searchAll('apothicaire-film')

    expect(media.map((m) => `${m.source}:${m.id}`)).toEqual(['tmdb:1566920', 'anilist:161645'])
  })

  it('film AniList sans rapport, de la même année qu’un autre film TMDB : gardé', async () => {
    const jaMovie = (id, title, original_title) => ({ id, media_type: 'movie', title, original_title, release_date: '2022-11-11', genre_ids: [16], original_language: 'ja' })
    const aniMovie = (id, english) => ({ id, format: 'MOVIE', title: { romaji: english, english, native: null }, coverImage: { large: null }, startDate: { year: 2022, month: 6, day: 1 }, averageScore: null, description: '' })
    stubApis({
      tmdb: [jaMovie(501, 'Suzume', 'すずめの戸締まり'), jaMovie(502, 'One Piece Film Red', 'ONE PIECE FILM RED')],
      anilist: [aniMovie(300, 'Un autre film'), aniMovie(301, 'Encore un autre')],
    })

    const { media } = await searchAll('films-2022')

    expect(media.filter((m) => m.source === 'anilist').map((m) => m.id)).toEqual([300, 301])
  })

  it('film TMDB et série TMDB de même numéro dans une recherche : chacun garde ses infos', async () => {
    stubApis({
      tmdb: [
        { id: 9, media_type: 'tv', name: 'Une série', genre_ids: [18], original_language: 'en', first_air_date: '2022-01-01' },
        { id: 9, media_type: 'movie', title: 'Film Anime', original_title: 'アニメ映画', genre_ids: [16], original_language: 'ja', release_date: '2022-11-11' },
      ],
      anilist: [{ id: 400, format: 'MOVIE', title: { romaji: 'Anime Eiga', english: 'Anime Film', native: null }, coverImage: { large: null }, startDate: { year: 2022, month: 11, day: 11 }, averageScore: null, description: '' }],
    })

    const { media } = await searchAll('meme-numero')

    expect(media.map((m) => `${m.source}:${m.type}:${m.id}`)).toEqual(['tmdb:tv:9', 'tmdb:movie:9'])
  })

  it('chaque film connaît sa sortie au cinéma en France', async () => {
    const movie = (id, release_date) => ({ id, media_type: 'movie', title: `Film ${id}`, release_date, genre_ids: [], original_language: 'fr' })
    const frDates = {
      1: [{ release_date: '2027-02-18T00:00:00.000Z', type: 3 }], // date française à venir
      2: [{ release_date: '2026-01-07T00:00:00.000Z', type: 3 }], // déjà sorti en France
      3: [],                                                      // pas de date française, sorti il y a 3 mois
      4: [],                                                      // pas de date française, vieux film
    }
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url.includes('graphql.anilist.co')) return reply({ data: { Page: { media: [] } } })
      if (url.includes('/movie/5/release_dates')) return reply({}, 503)
      const fr = url.match(/\/movie\/(\d+)\/release_dates/)
      if (fr) return reply({ results: [{ iso_3166_1: 'FR', release_dates: frDates[fr[1]] }] })
      if (url.includes('/search/multi')) {
        return reply({ results: [movie(1, '2026-12-11'), movie(2, '2025-12-01'), movie(3, '2026-09-20'), movie(4, '2010-05-05'), movie(5, '2026-12-01')] })
      }
      throw new Error(`URL non simulée : ${url}`)
    }))

    const { media } = await searchAll('films-france', new Date('2026-12-24T10:00:00Z'))

    expect(media.map((m) => [m.id, m.frReleaseDate, m.upcoming])).toEqual([
      [1, '2027-02-18', true],
      [2, '2026-01-07', false],
      [3, null, true],
      [4, null, false],
      [5, undefined, undefined], // TMDB n'a pas répondu : on ne sait pas, le front garde sa règle
    ])
  })
})
