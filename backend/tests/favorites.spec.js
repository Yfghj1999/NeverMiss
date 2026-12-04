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

  it('refuse d’ajouter un favori sans utilisateur authentifié', async () => {
    const response = await request(createFavoritesApp())
      .post('/me/favorites')
      .send({ tmdbId: 550, type: 'movie', title: 'Fight Club' })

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
  it.each([
    [{ type: 'movie', title: 'Fight Club' }, 'tmdbId'],
    [{ tmdbId: 550, type: 'unknown', title: 'Fight Club' }, 'type'],
    [{ tmdbId: 550, type: 'movie', title: ' ' }, 'title'],
    [{ tmdbId: 550, type: 'movie', title: 'Fight Club', rating: 6 }, 'rating'],
    [{ tmdbId: 550, type: 'movie', title: 'Fight Club', comment: 123 }, 'comment'],
    [{ tmdbId: 550, type: 'movie', title: 'Fight Club', poster: 123 }, 'poster'],
  ])('refuse un favori invalide : %o (champ %s)', async (favorite, field) => {
    const response = await request(createFavoritesApp(userId))
      .post('/me/favorites')
      .send(favorite)

    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(new RegExp(`^${field} : `))
    await expect(testDatabase.favorite.count()).resolves.toBe(0)
  })

  it('renvoie le message personnalisé pour un titre vide', async () => {
    const response = await request(createFavoritesApp(userId))
      .post('/me/favorites')
      .send({ tmdbId: 550, type: 'movie', title: '   ' })

    expect(response.status).toBe(400)
    expect(response.body.error).toBe('title : title requis')
  })

  it('applique les valeurs par défaut de Zod pour les champs facultatifs', async () => {
    const response = await request(createFavoritesApp(userId))
      .post('/me/favorites')
      .send({ tmdbId: 550, type: 'movie', title: 'Fight Club' })

    expect(response.status).toBe(201)
    expect(response.body).toMatchObject({ rating: 0, comment: '', poster: null })
  })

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

  it('supprime un favori appartenant à l’utilisateur authentifié', async () => {
    const favorite = await testDatabase.favorite.create({
      data: {
        userId,
        tmdbId: 550,
        type: 'movie',
        rating: 0,
        comment: '',
        title: 'Fight Club',
      },
    })

    const response = await request(createFavoritesApp(userId))
      .delete(`/me/favorites/${favorite.id}`)

    expect(response.status).toBe(204)
    await expect(
      testDatabase.favorite.findUnique({ where: { id: favorite.id } }),
    ).resolves.toBeNull()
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

  it('retourne 404 lorsqu’un favori demandé n’existe pas', async () => {
    const response = await request(createFavoritesApp(userId)).delete('/me/favorites/999999')

    expect(response.status).toBe(404)
  })

  it.each(['abc', '0', '-3'])('refuse la suppression avec l’identifiant invalide « %s »', async (id) => {
    const response = await request(createFavoritesApp(userId)).delete(`/me/favorites/${id}`)

    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/^id : /)
  })

  it('refuse un commentaire de plus de 280 caractères à l’ajout', async () => {
    const response = await request(createFavoritesApp(userId))
      .post('/me/favorites')
      .send({ tmdbId: 550, type: 'movie', title: 'Fight Club', comment: 'a'.repeat(281) })

    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/^comment : /)
    await expect(testDatabase.favorite.count()).resolves.toBe(0)
  })

  it('accepte un commentaire de 280 caractères exactement à l’ajout', async () => {
    const response = await request(createFavoritesApp(userId))
      .post('/me/favorites')
      .send({ tmdbId: 550, type: 'movie', title: 'Fight Club', comment: 'a'.repeat(280) })

    expect(response.status).toBe(201)
    expect(response.body.comment).toHaveLength(280)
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

    it('refuse la modification sans utilisateur authentifié', async () => {
      const favorite = await createFavoriteFor(userId)

      const response = await request(createFavoritesApp())
        .patch(`/me/favorites/${favorite.id}`)
        .send({ rating: 3 })

      expect(response.status).toBe(401)
    })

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

    it('ne modifie que les champs envoyés', async () => {
      const favorite = await createFavoriteFor(userId)

      const response = await request(createFavoritesApp(userId))
        .patch(`/me/favorites/${favorite.id}`)
        .send({ rating: 2 })

      expect(response.status).toBe(200)
      expect(response.body).toMatchObject({ rating: 2, comment: 'Excellent' })
    })

    it('accepte une note de 0 (retrait de la note)', async () => {
      const favorite = await createFavoriteFor(userId)

      const response = await request(createFavoritesApp(userId))
        .patch(`/me/favorites/${favorite.id}`)
        .send({ rating: 0 })

      expect(response.status).toBe(200)
      expect(response.body.rating).toBe(0)
    })

    it.each([
      ['une note supérieure à 5', { rating: 9 }],
      ['une note non entière', { rating: 2.5 }],
      ['une note qui n’est pas un nombre', { rating: '4' }],
      ['un commentaire de plus de 280 caractères', { comment: 'a'.repeat(281) }],
      ['un commentaire qui n’est pas un texte', { comment: 42 }],
      ['un corps vide', {}],
    ])('refuse %s', async (_label, body) => {
      const favorite = await createFavoriteFor(userId)

      const response = await request(createFavoritesApp(userId))
        .patch(`/me/favorites/${favorite.id}`)
        .send(body)

      expect(response.status).toBe(400)
      // rien n'a changé en base
      await expect(
        testDatabase.favorite.findUnique({ where: { id: favorite.id } }),
      ).resolves.toMatchObject({ rating: 5, comment: 'Excellent' })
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

    it('retourne 404 pour un favori inexistant', async () => {
      const response = await request(createFavoritesApp(userId))
        .patch('/me/favorites/999999')
        .send({ rating: 3 })

      expect(response.status).toBe(404)
    })

    it.each(['abc', '0', '-3'])('refuse l’identifiant invalide « %s »', async (id) => {
      const response = await request(createFavoritesApp(userId))
        .patch(`/me/favorites/${id}`)
        .send({ rating: 3 })

      expect(response.status).toBe(400)
    })

    it('renvoie un message sans champ quand il n’y a rien à modifier', async () => {
      const favorite = await createFavoriteFor(userId)

      const response = await request(createFavoritesApp(userId))
        .patch(`/me/favorites/${favorite.id}`)
        .send({})

      expect(response.body.error).toBe('rien à modifier : envoyer rating et/ou comment')
    })
  })
})
