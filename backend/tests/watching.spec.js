import express from 'express'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import meRouter from '../src/routes/entries.routes.js'
import { computeProgress, sortWatching } from '../src/services/watching.service.js'
import { createUser, createEntry, saveCachedWork } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

// Fiche fusionnée minimale (format de GET /media/:source/:id)
const work = ({ last, next = null, episodes = null, seasons = null, status = 'airing' }) => ({
  status,
  episodes,
  seasons,
  lastEpisode: { value: last, confidence: 'normal', other: null },
  nextEpisode: { value: next, confidence: 'normal', other: null },
})

const anime = (progressEpisode) => ({ type: 'anime', progressSeason: null, progressEpisode })

describe('Progression En cours', () => {
  it('anime : compte les épisodes sortis non vus', () => {
    const progress = computeProgress(anime(4), work({ last: { season: null, number: 7 } }))

    expect(progress).toEqual({ available: 3, next: { season: null, number: 5 }, finished: false })
  })

  it('anime à jour : rien à voir', () => {
    const progress = computeProgress(anime(10), work({ last: { season: null, number: 10 }, episodes: 12 }))

    expect(progress.available).toBe(0)
    expect(progress.next).toEqual({ season: null, number: 11 })
  })

  it('anime sans dernier épisode connu : bouton gardé, jamais terminé', () => {
    // AniList : en diffusion sans prochain épisode programmé, ou terminé sans nombre d'épisodes
    const airing = computeProgress(anime(11), work({ last: null, status: 'airing' }))
    const finished = computeProgress(anime(0), work({ last: null, status: 'finished' }))

    expect(airing).toEqual({ available: null, next: { season: null, number: 12 }, finished: false })
    expect(finished.finished).toBe(false)
  })

  it('série : passe à la saison suivante', () => {
    const entry = { type: 'tv', progressSeason: 1, progressEpisode: 10 }
    const seasons = [{ number: 1, episodes: 10 }, { number: 2, episodes: 8 }]

    const progress = computeProgress(entry, work({ last: { season: 2, number: 3 }, seasons }))

    expect(progress).toEqual({ available: 3, next: { season: 2, number: 1 }, finished: false })
  })

  it('fin d’œuvre : terminé seulement si tout est vu', () => {
    const finishedShow = work({ last: { season: null, number: 12 }, episodes: 12, status: 'finished' })

    expect(computeProgress(anime(12), finishedShow).finished).toBe(true)
    expect(computeProgress(anime(10), finishedShow).finished).toBe(false)
  })

  it('trie : les œuvres terminées juste après celles à voir', () => {
    // « Terminé — noter » est l'action attendue : elle ne doit pas finir tout en bas
    const item = (name, available, finished, airsAt = null) => ({
      name,
      progress: { available, next: null, finished },
      work: work({ last: null, next: airsAt ? { season: null, number: 1, airsAt } : null }),
    })
    const items = [
      item('à jour', 0, false, '2026-12-11T14:00:00.000Z'),
      item('terminée', 0, true),
      item('à voir', 2, false),
    ]

    expect(sortWatching(items).map((i) => i.name)).toEqual(['à voir', 'terminée', 'à jour'])
  })

  it('trie : à voir d’abord, puis par date du prochain épisode', () => {
    const item = (name, available, airsAt) => ({
      name,
      progress: { available, next: null },
      work: work({ last: null, next: airsAt ? { season: null, number: 1, airsAt } : null }),
    })
    const items = [
      item('sans date', 0, null),
      item('12/12', 0, '2026-12-12T14:00:00.000Z'),
      item('à voir', 2, null),
      item('11/12', 0, '2026-12-11T14:00:00.000Z'),
    ]

    expect(sortWatching(items).map((i) => i.name)).toEqual(['à voir', '11/12', '12/12', 'sans date'])
  })
})

// AniList simulé : la fiche dépend de l'id demandé dans la requête GraphQL
function stubAnilist(mediaById) {
  vi.stubGlobal('fetch', vi.fn(async (url, options) => {
    if (url.includes('raw.githubusercontent.com')) return { ok: true, status: 200, json: async () => [] }
    if (url.includes('graphql.anilist.co')) {
      const { variables } = JSON.parse(options.body)
      return { ok: true, status: 200, json: async () => ({ data: { Media: mediaById[variables.id] } }) }
    }
    throw new Error(`URL non simulée : ${url}`)
  }))
}

const anilistMedia = (id, status, nextAiringEpisode) => ({
  id, idMal: null, title: { romaji: `Anime ${id}`, english: null }, coverImage: { large: null },
  status, episodes: 12, nextAiringEpisode, relations: { edges: [] },
})

describe('Routes GET /me/watching et /me/waiting', () => {
  let userId

  beforeEach(async () => {
    await testDatabase.entry.deleteMany()
    await testDatabase.workCache.deleteMany()
    await testDatabase.user.deleteMany()
    userId = await createUser('alice@example.org', 'MotDePasse123!')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('une fiche en panne ne casse pas la liste', async () => {
    await createEntry(userId, {
      source: 'anilist', sourceId: 195516, type: 'anime', title: 'Kusuriya S3', status: 'watching', progressEpisode: 10,
    })
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('réseau coupé') }))
    const app = express()
    app.use((req, res, next) => { req.user = { id: userId }; next() })
    app.use('/me', meRouter)

    const response = await request(app).get('/me/watching')

    expect(response.status).toBe(200)
    expect(response.body).toHaveLength(1)
    expect(response.body[0].work).toBeNull()
    expect(response.body[0].progress.next).toEqual({ season: null, number: 11 })
  })

  it('une suite À suivre passe en En cours quand elle démarre', async () => {
    const waiting = { type: 'anime', source: 'anilist', status: 'waiting', progressEpisode: 0 }
    const started = await createEntry(userId, { ...waiting, sourceId: 1, title: 'Suite sortie' })
    await createEntry(userId, { ...waiting, sourceId: 2, title: 'Suite annoncée' })
    await createEntry(userId, { ...waiting, sourceId: 3, title: 'Suite sans planning' })
    stubAnilist({
      3: anilistMedia(3, 'RELEASING', null), // en diffusion, mais AniList ne donne pas le prochain épisode
      1: anilistMedia(1, 'RELEASING', { episode: 2, airingAt: 1796997600 }), // l'ép. 1 est sorti
      2: anilistMedia(2, 'NOT_YET_RELEASED', null),
    })
    const app = express()
    app.use((req, res, next) => { req.user = { id: userId }; next() })
    app.use('/me', meRouter)

    const watching = await request(app).get('/me/watching')
    const stillWaiting = await request(app).get('/me/waiting')

    expect(watching.body.map((i) => i.entry.title).sort()).toEqual(['Suite sans planning', 'Suite sortie'])
    expect(stillWaiting.body.map((i) => i.entry.title)).toEqual(['Suite annoncée'])
    const row = await testDatabase.entry.findUnique({ where: { id: started.id } })
    expect(row.status).toBe('watching')
  })

  it('un film À suivre sorti au cinéma en France passe dans À voir', async () => {
    const movie = { type: 'movie', source: 'tmdb', status: 'waiting' }
    const out = await createEntry(userId, { ...movie, sourceId: 7, title: 'Sorti' })
    await createEntry(userId, { ...movie, sourceId: 8, title: 'Bientôt' })
    // fiches en cache (source à part 'tmdb-movie') : aucun appel réseau
    const filmWork = (id, fr) => ({
      source: 'tmdb-movie', id, title: `Film ${id}`, frReleaseDate: fr, status: 'upcoming', seasons: [], sequels: [],
      nextEpisode: { value: { season: null, number: null, airsAt: `${fr}T00:00:00.000Z` }, confidence: 'normal' },
      lastEpisode: { value: null },
    })
    await saveCachedWork('tmdb-movie', 7, filmWork(7, '2026-01-01')) // status périmé : la date fait foi
    await saveCachedWork('tmdb-movie', 8, filmWork(8, '2099-01-01'))
    vi.stubGlobal('fetch', vi.fn(async (url) => { throw new Error(`URL non simulée : ${url}`) }))
    const app = express()
    app.use(express.json())
    app.use((req, res, next) => { req.user = { id: userId }; next() })
    app.use('/me', meRouter)

    const waiting = await request(app).get('/me/waiting')
    const watching = await request(app).get('/me/watching')
    const wishlist = await request(app).get('/me/entries?status=wishlist')

    expect(waiting.body.map((i) => [i.entry.title, i.work.frReleaseDate])).toEqual([['Bientôt', '2099-01-01']])
    expect(watching.body).toEqual([]) // un film n'entre jamais dans En cours
    expect(wishlist.status).toBe(200)
    expect(wishlist.body.map((e) => e.id)).toEqual([out.id])
  })

  it('À voir : on y ajoute ce qui est déjà sorti', async () => {
    const app = express()
    app.use(express.json())
    app.use((req, res, next) => { req.user = { id: userId }; next() })
    app.use('/me', meRouter)

    const response = await request(app).post('/me/entries').send({
      source: 'tmdb', sourceId: 27205, type: 'movie', title: 'Inception', status: 'wishlist',
    })

    expect(response.status).toBe(201)
    expect(response.body.status).toBe('wishlist')
  })
})
