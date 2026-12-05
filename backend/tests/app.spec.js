import { describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../src/app.js'

describe('API NeverMiss', () => {
  it('expose la route de recherche de médias', async () => {
    const response = await request(app).get('/media/search')

    // la route existe : sans paramètre q, la validation Zod la refuse
    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/^q : /)
  })

  it('expose les routes des favoris protégées', async () => {
    const response = await request(app).get('/me/favorites')

    expect(response.status).toBe(401)
    expect(response.body.error).toBe('token manquant')
  })

  it('renvoie une réponse 404 en JSON pour une route inconnue', async () => {
    const response = await request(app).get('/route-inconnue')

    expect(response.status).toBe(404)
    expect(response.headers['content-type']).toMatch(/json/)
    expect(response.body.error).toBe('route introuvable : GET /route-inconnue')
  })

  it('renvoie une réponse 400 en JSON pour un corps JSON malformé', async () => {
    const response = await request(app)
      .post('/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":')

    expect(response.status).toBe(400)
    expect(response.headers['content-type']).toMatch(/json/)
    expect(response.body.error).toBe('corps de requête : JSON invalide')
  })
})
