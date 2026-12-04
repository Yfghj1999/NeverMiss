import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { app } from '../src/app.js'
import { createUser, getRefreshToken } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

const accessSecret = 'test-access-secret'
const refreshSecret = 'test-refresh-secret'

describe('Routes d’authentification', () => {
  beforeEach(async () => {
    vi.stubEnv('JWT_SECRET', accessSecret)
    vi.stubEnv('JWT_REFRESH_SECRET', refreshSecret)
    await testDatabase.favorite.deleteMany()
    await testDatabase.user.deleteMany()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  // Le middleware validate renvoie « <champ> : <message> » pour chaque erreur Zod, séparées par « , ».
  // Les messages par défaut de Zod dépendent de sa version : on ne vérifie que le champ en cause.
  // Les messages personnalisés des schémas (validation.js) sont vérifiés mot pour mot.

  it('refuse une inscription sans adresse e-mail ni mot de passe', async () => {
    const response = await request(app).post('/auth/register').send({})

    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/^email : .+, password : .+$/)
  })

  it.each(['   ', 'pas-un-email'])('refuse une inscription avec l’adresse e-mail « %s »', async (email) => {
    const response = await request(app)
      .post('/auth/register')
      .send({ email, password: 'MotDePasse123!' })

    expect(response.status).toBe(400)
    expect(response.body.error).toBe('email : email invalide')
  })

  it('refuse une inscription avec un mot de passe de moins de 8 caractères', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({ email: 'alice@example.org', password: 'court' })

    expect(response.status).toBe(400)
    expect(response.body.error).toBe('password : le mot de passe doit faire au moins 8 caractères')
    await expect(
      testDatabase.user.findUnique({ where: { email: 'alice@example.org' } }),
    ).resolves.toBeNull()
  })

  it('refuse une connexion sans adresse e-mail ni mot de passe', async () => {
    const response = await request(app).post('/auth/login').send({})

    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/^email : .+, password : .+$/)
  })

  it('refuse une connexion avec un mot de passe vide', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({ email: 'alice@example.org', password: '' })

    expect(response.status).toBe(400)
    expect(response.body.error).toBe('password : mot de passe requis')
  })

  it('normalise l’adresse e-mail lors de l’inscription', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({ email: ' Alice@Example.org ', password: 'MotDePasse123!' })

    expect(response.status).toBe(201)
    expect(response.body).toEqual({ message: 'bienvenue sur notre site alice' })
    await expect(
      testDatabase.user.findUnique({ where: { email: 'alice@example.org' } }),
    ).resolves.toMatchObject({ email: 'alice@example.org' })
  })

  it('refuse une inscription avec une adresse e-mail déjà utilisée', async () => {
    await createUser('alice@example.org', 'MotDePasse123!')

    const response = await request(app)
      .post('/auth/register')
      .send({ email: 'ALICE@example.org', password: 'AutreMotDePasse123!' })

    expect(response.status).toBe(409)
    expect(response.body.error).toBe('email déjà utilisé')
  })

  it('retourne une paire de tokens pour des identifiants valides', async () => {
    const userId = await createUser('alice@example.org', 'MotDePasse123!')
    const response = await request(app)
      .post('/auth/login')
      .send({ email: ' ALICE@example.org ', password: 'MotDePasse123!' })

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ message: 'Connexion réussie' })
    expect(response.body.accessToken).toEqual(expect.any(String))
    expect(response.body.refreshToken).toEqual(expect.any(String))
    await expect(getRefreshToken(userId)).resolves.toBe(response.body.refreshToken)

    const protectedResponse = await request(app)
      .get('/me/favorites')
      .set('Authorization', `Bearer ${response.body.accessToken}`)
    expect(protectedResponse.status).toBe(200)
  })

  it('refuse une connexion avec des identifiants invalides', async () => {
    await createUser('alice@example.org', 'MotDePasse123!')

    const response = await request(app)
      .post('/auth/login')
      .send({ email: 'alice@example.org', password: 'incorrect' })

    expect(response.status).toBe(401)
    expect(response.body.error).toBe('email ou mot de passe incorrect')
  })

  it('fait tourner le refresh token et rejette le précédent', async () => {
    const userId = await createUser('alice@example.org', 'MotDePasse123!')
    const loginResponse = await request(app)
      .post('/auth/login')
      .send({ email: 'alice@example.org', password: 'MotDePasse123!' })
    const oldRefreshToken = loginResponse.body.refreshToken

    const refreshResponse = await request(app)
      .post('/auth/refresh')
      .send({ refreshToken: oldRefreshToken })

    expect(refreshResponse.status).toBe(200)
    expect(refreshResponse.body.accessToken).toEqual(expect.any(String))
    expect(refreshResponse.body.refreshToken).not.toBe(oldRefreshToken)
    await expect(getRefreshToken(userId)).resolves.toBe(refreshResponse.body.refreshToken)

    const replayResponse = await request(app)
      .post('/auth/refresh')
      .send({ refreshToken: oldRefreshToken })
    expect(replayResponse.status).toBe(401)
    expect(replayResponse.body.error).toBe('refresh token révoqué ou déjà utilisé')
  })

  it.each([
    [{}, 'refresh token manquant'],
    [{ refreshToken: 'invalid-token' }, 'refresh token invalide ou expiré'],
  ])('refuse un refresh token invalide : %o', async (body, error) => {
    const response = await request(app).post('/auth/refresh').send(body)

    expect(response.status).toBe(401)
    expect(response.body.error).toBe(error)
  })

  it('révoque le refresh token à la déconnexion', async () => {
    const userId = await createUser('alice@example.org', 'MotDePasse123!')
    const loginResponse = await request(app)
      .post('/auth/login')
      .send({ email: 'alice@example.org', password: 'MotDePasse123!' })
    const { refreshToken } = loginResponse.body

    const logoutResponse = await request(app).post('/auth/logout').send({ refreshToken })

    expect(logoutResponse.status).toBe(204)
    expect(logoutResponse.body).toEqual({})
    await expect(getRefreshToken(userId)).resolves.toBeNull()

    // le refresh token révoqué ne permet plus d'obtenir de nouveaux tokens
    const refreshResponse = await request(app).post('/auth/refresh').send({ refreshToken })
    expect(refreshResponse.status).toBe(401)
    expect(refreshResponse.body.error).toBe('refresh token révoqué ou déjà utilisé')

    // idempotent : une deuxième déconnexion avec le même token ne renvoie pas d'erreur
    const secondLogoutResponse = await request(app).post('/auth/logout').send({ refreshToken })
    expect(secondLogoutResponse.status).toBe(204)
  })

  it('ne révoque pas la session courante avec un ancien refresh token', async () => {
    const userId = await createUser('alice@example.org', 'MotDePasse123!')
    const loginResponse = await request(app)
      .post('/auth/login')
      .send({ email: 'alice@example.org', password: 'MotDePasse123!' })
    const oldRefreshToken = loginResponse.body.refreshToken
    const refreshResponse = await request(app)
      .post('/auth/refresh')
      .send({ refreshToken: oldRefreshToken })

    const logoutResponse = await request(app)
      .post('/auth/logout')
      .send({ refreshToken: oldRefreshToken })

    expect(logoutResponse.status).toBe(204)
    await expect(getRefreshToken(userId)).resolves.toBe(refreshResponse.body.refreshToken)
  })

  it('refuse une déconnexion sans refresh token', async () => {
    const response = await request(app).post('/auth/logout').send({})

    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/^refreshToken : .+$/)
  })

  it('refuse une déconnexion avec un refresh token invalide', async () => {
    const response = await request(app)
      .post('/auth/logout')
      .send({ refreshToken: 'invalid-token' })

    expect(response.status).toBe(401)
    expect(response.body.error).toBe('refresh token invalide ou expiré')
  })
})
