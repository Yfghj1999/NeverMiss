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

  it('retire le doublon par titre japonais original', async () => {
    stubApis({
      tmdb: [{ id: 508883, media_type: 'movie', title: 'Le Garçon et le Héron', original_title: '君たちはどう生きるか', release_date: '2023-07-14', genre_ids: [16], original_language: 'ja' }],
      anilist: [{ id: 136917, title: { romaji: 'Kimitachi wa Dou Ikiru ka', english: 'The Boy and the Heron', native: '君たちはどう生きるか' }, coverImage: { large: null }, startDate: { year: 2023, month: 7, day: 14 }, averageScore: 80, description: '' }],
    })

    const { media } = await searchAll('heron-japonais')

    expect(media.map((m) => m.source)).toEqual(['anilist'])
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
})
