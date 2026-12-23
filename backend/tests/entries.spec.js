import express from 'express'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import meRouter from '../src/routes/entries.routes.js'
import { createUser } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

// Mini application : on simule l'utilisateur connecté (le vrai middleware authenticate est testé à part)
function createEntriesApp(userId) {
  const app = express()
  app.use(express.json())
  if (userId) {
    app.use((req, res, next) => {
      req.user = { id: userId }
      next()
    })
  }
  app.use('/me', meRouter)
  return app
}

const KUSURIYA = {
  source: 'anilist',
  sourceId: 195516,
  type: 'anime',
  title: 'The Apothecary Diaries Season 3',
  status: 'watching',
  progressEpisode: 3,
}

const INCEPTION = { source: 'tmdb', sourceId: 27205, type: 'movie', title: 'Inception', status: 'watched' }

describe('Routes des entrées de liste', () => {
  let userId
  let otherUserId

  beforeEach(async () => {
    await testDatabase.entry.deleteMany()
    await testDatabase.user.deleteMany()
    userId = await createUser('alice@example.org', 'MotDePasse123!')
    otherUserId = await createUser('bob@example.org', 'MotDePasse123!')
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('refuse de lister sans utilisateur authentifié', async () => {
    const response = await request(createEntriesApp()).get('/me/entries')

    expect(response.status).toBe(401)
  })

  it('retourne uniquement les entrées de l’utilisateur authentifié', async () => {
    await testDatabase.entry.create({ data: { userId, ...INCEPTION } })
    await testDatabase.entry.create({ data: { userId: otherUserId, ...KUSURIYA } })

    const response = await request(createEntriesApp(userId)).get('/me/entries')

    expect(response.status).toBe(200)
    expect(response.body.map((e) => e.title)).toEqual(['Inception'])
  })

  it('ajoute une entrée', async () => {
    const response = await request(createEntriesApp(userId)).post('/me/entries').send(KUSURIYA)

    expect(response.status).toBe(201)
    expect(response.body).toMatchObject({ ...KUSURIYA, userId, progressSeason: null, rating: 0, comment: '' })
  })

  it('signale un conflit si l’œuvre est déjà dans les listes', async () => {
    const app = createEntriesApp(userId)
    await request(app).post('/me/entries').send(KUSURIYA)

    const response = await request(app).post('/me/entries').send({ ...KUSURIYA, status: 'watched' })

    expect(response.status).toBe(409)
    expect(response.body.error).toBe('Cette œuvre est déjà dans vos listes')
  })

  it('ne supprime pas l’entrée d’un autre utilisateur', async () => {
    const entry = await testDatabase.entry.create({ data: { userId: otherUserId, ...INCEPTION } })

    const response = await request(createEntriesApp(userId)).delete(`/me/entries/${entry.id}`)

    expect(response.status).toBe(404)
    await expect(testDatabase.entry.count()).resolves.toBe(1)
  })

  it('modifie la progression et le statut', async () => {
    const entry = await testDatabase.entry.create({ data: { userId, ...KUSURIYA } })

    const response = await request(createEntriesApp(userId))
      .patch(`/me/entries/${entry.id}`)
      .send({ progressEpisode: 4, status: 'watched' })

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ progressEpisode: 4, status: 'watched' })
  })

  it('ne modifie pas l’entrée d’un autre utilisateur', async () => {
    const entry = await testDatabase.entry.create({ data: { userId: otherUserId, ...KUSURIYA } })

    const response = await request(createEntriesApp(userId))
      .patch(`/me/entries/${entry.id}`)
      .send({ progressEpisode: 99 })

    expect(response.status).toBe(404)
    const unchanged = await testDatabase.entry.findUnique({ where: { id: entry.id } })
    expect(unchanged.progressEpisode).toBe(3)
  })

  it('filtre par statut', async () => {
    await testDatabase.entry.create({ data: { userId, ...INCEPTION } })
    await testDatabase.entry.create({ data: { userId, ...KUSURIYA } })

    const response = await request(createEntriesApp(userId)).get('/me/entries?status=watching')

    expect(response.body.map((e) => e.title)).toEqual(['The Apothecary Diaries Season 3'])
  })

  it('refuse un anime venant de TMDB', async () => {
    const response = await request(createEntriesApp(userId))
      .post('/me/entries')
      .send({ ...INCEPTION, type: 'anime' })

    expect(response.status).toBe(400)
  })

  it('refuse une saison pour un anime', async () => {
    // une saison AniList = une œuvre : la progression d'un anime n'a pas de saison
    const response = await request(createEntriesApp(userId))
      .post('/me/entries')
      .send({ ...KUSURIYA, progressSeason: 2 })

    expect(response.status).toBe(400)
  })

  it('accepte un film et une série qui ont le même id TMDB', async () => {
    // TMDB numérote films et séries séparément : film 550 et série 550 sont deux œuvres
    const app = createEntriesApp(userId)
    await request(app).post('/me/entries').send({ ...INCEPTION, sourceId: 550 })

    const response = await request(app)
      .post('/me/entries')
      .send({ source: 'tmdb', sourceId: 550, type: 'tv', title: 'Une série', status: 'watched' })

    expect(response.status).toBe(201)
  })
})
