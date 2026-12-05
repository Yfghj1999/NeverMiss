import express from 'express'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import meRouter from '../src/routes/favorites.routes.js'
import { createUser } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

function createFavoritesApp(userId) {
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

describe('Routes des favoris', () => {
  let userId
  let otherUserId

  beforeEach(async () => {
    await testDatabase.favorite.deleteMany()
    await testDatabase.user.deleteMany()
    userId = await createUser('alice@example.org', 'MotDePasse123!')
    otherUserId = await createUser('bob@example.org', 'MotDePasse123!')
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('refuse de lister les favoris sans utilisateur authentifié', async () => {
    const response = await request(createFavoritesApp()).get('/me/favorites')

    expect(response.status).toBe(401)
  })

  it('retourne uniquement les favoris de l’utilisateur authentifié', async () => {
    await testDatabase.favorite.create({
      data: {
        userId,
        tmdbId: 550,
        type: 'movie',
        rating: 5,
        comment: '',
        title: 'Fight Club',
      },
    })
    await testDatabase.favorite.create({
      data: {
        userId: otherUserId,
        tmdbId: 680,
        type: 'movie',
        rating: 4,
        comment: '',
        title: 'Pulp Fiction',
      },
    })

    const response = await request(createFavoritesApp(userId)).get('/me/favorites')

    expect(response.status).toBe(200)
    expect(response.body).toHaveLength(1)
    expect(response.body[0].title).toBe('Fight Club')
  })

  it('ajoute un favori valide', async () => {
    const response = await request(createFavoritesApp(userId))
      .post('/me/favorites')
      .send({
        tmdbId: 550,
        type: 'movie',
        title: ' Fight Club ',
        poster: 'https://example.org/fight-club.jpg',
      })

    expect(response.status).toBe(201)
    expect(response.body.userId).toBe(userId)
    expect(response.body.title).toBe('Fight Club')
    expect(response.body.poster).toBe('https://example.org/fight-club.jpg')
  })

  // Le middleware validate renvoie « <champ> : <message> » : on vérifie que le bon champ est refusé.

  it('signale un conflit si le favori existe déjà', async () => {
    const favorite = {
      tmdbId: 550,
      type: 'movie',
      title: 'Fight Club',
    }

    await request(createFavoritesApp(userId)).post('/me/favorites').send(favorite)
    const response = await request(createFavoritesApp(userId))
      .post('/me/favorites')
      .send(favorite)

    expect(response.status).toBe(409)
  })

  it('ne supprime pas le favori d’un autre utilisateur', async () => {
    const favorite = await testDatabase.favorite.create({
      data: {
        userId: otherUserId,
        tmdbId: 550,
        type: 'movie',
        rating: 0,
        comment: '',
        title: 'Fight Club',
      },
    })

    const response = await request(createFavoritesApp(userId))
      .delete(`/me/favorites/${favorite.id}`)

    expect(response.status).toBe(404)
    await expect(
      testDatabase.favorite.findUnique({ where: { id: favorite.id } }),
    ).resolves.not.toBeNull()
  })

  // ---------- PATCH /me/favorites/:id ----------

  describe('modification d’un favori (PATCH)', () => {
    // crée un favori en base pour l'utilisateur indiqué
    function createFavoriteFor(ownerId) {
      return testDatabase.favorite.create({
        data: {
          userId: ownerId,
          tmdbId: 550,
          type: 'movie',
          rating: 5,
          comment: 'Excellent',
          title: 'Fight Club',
        },
      })
    }

    it('modifie la note et le commentaire et retourne le favori à jour', async () => {
      const favorite = await createFavoriteFor(userId)

      const response = await request(createFavoritesApp(userId))
        .patch(`/me/favorites/${favorite.id}`)
        .send({ rating: 3, comment: '  Revu, un peu moins bien  ' })

      expect(response.status).toBe(200)
      expect(response.body).toMatchObject({
        id: favorite.id,
        rating: 3,
        comment: 'Revu, un peu moins bien', // espaces retirés
        title: 'Fight Club', // champs non envoyés inchangés
      })
      await expect(
        testDatabase.favorite.findUnique({ where: { id: favorite.id } }),
      ).resolves.toMatchObject({ rating: 3, comment: 'Revu, un peu moins bien' })
    })

    it('ne modifie pas le favori d’un autre utilisateur', async () => {
      const favorite = await createFavoriteFor(otherUserId)

      const response = await request(createFavoritesApp(userId))
        .patch(`/me/favorites/${favorite.id}`)
        .send({ rating: 1 })

      expect(response.status).toBe(404)
      await expect(
        testDatabase.favorite.findUnique({ where: { id: favorite.id } }),
      ).resolves.toMatchObject({ rating: 5 })
    })
  })
})
