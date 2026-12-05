import express from 'express'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import meRouter from '../src/routes/entries.routes.js'
import { computeProgress, sortWatching } from '../src/services/watching.service.js'
import { createUser, createEntry } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

// Fiche fusionnée minimale (format de GET /media/:source/:id)
const work = ({ last, next = null, episodes = null, seasons = null }) => ({
  episodes,
  seasons,
  lastEpisode: { value: last, confidence: 'normal', other: null },
  nextEpisode: { value: next, confidence: 'normal', other: null },
})

const anime = (progressEpisode) => ({ type: 'anime', progressSeason: null, progressEpisode })

describe('Progression En cours', () => {
  it('anime : compte les épisodes sortis non vus', () => {
    const progress = computeProgress(anime(4), work({ last: { season: null, number: 7 } }))

    expect(progress).toEqual({ available: 3, next: { season: null, number: 5 } })
  })

  it('anime à jour : rien à voir', () => {
    const progress = computeProgress(anime(10), work({ last: { season: null, number: 10 }, episodes: 12 }))

    expect(progress.available).toBe(0)
    expect(progress.next).toEqual({ season: null, number: 11 })
  })

  it('série : passe à la saison suivante', () => {
    const entry = { type: 'tv', progressSeason: 1, progressEpisode: 10 }
    const seasons = [{ number: 1, episodes: 10 }, { number: 2, episodes: 8 }]

    const progress = computeProgress(entry, work({ last: { season: 2, number: 3 }, seasons }))

    expect(progress).toEqual({ available: 3, next: { season: 2, number: 1 } })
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

describe('Route GET /me/watching', () => {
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
})
