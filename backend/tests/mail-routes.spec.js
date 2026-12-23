import express from 'express'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { settingsRouter, unsubscribeRouter } from '../src/routes/mail.routes.js'
import { createUser } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

// Mini application : comme dans app.js, la désinscription est publique (jeton dans le lien),
// les réglages demandent d'être connecté (utilisateur simulé ici).
function createMailApp(userId) {
  const app = express()
  app.use(express.json())
  app.use('/unsubscribe', unsubscribeRouter)
  if (userId) {
    app.use((req, res, next) => {
      req.user = { id: userId }
      next()
    })
  }
  app.use('/me/settings', settingsRouter)
  return app
}

const settingsOf = (id) => testDatabase.user.findUnique({ where: { id }, select: { alertsEnabled: true, recapEnabled: true } })

describe('Désinscription et réglages des mails', () => {
  let userId
  let token

  beforeEach(async () => {
    await testDatabase.event.deleteMany()
    await testDatabase.entry.deleteMany()
    await testDatabase.user.deleteMany()
    userId = await createUser('alice@example.org', 'MotDePasse123!')
    token = (await testDatabase.user.findUnique({ where: { id: userId } })).unsubscribeToken
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('unsubscribes from alerts with a valid token', async () => {
    // corps en formulaire, comme le bouton « Se désabonner » de Gmail (il est ignoré)
    const res = await request(createMailApp()).post(`/unsubscribe?token=${token}&type=alerts`)
      .type('form').send('List-Unsubscribe=One-Click')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ type: 'alerts', email: 'a***@example.org' })
    expect(await settingsOf(userId)).toEqual({ alertsEnabled: false, recapEnabled: true })
  })

  it('rejects an unknown token', async () => {
    const res = await request(createMailApp()).post('/unsubscribe?token=inconnu&type=recap')

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Lien de désinscription inconnu' })
  })

  it('rejects an unknown mail type', async () => {
    const res = await request(createMailApp()).post(`/unsubscribe?token=${token}&type=tout`)

    expect(res.status).toBe(400)
    expect(await settingsOf(userId)).toEqual({ alertsEnabled: true, recapEnabled: true })
  })

  it('GET on the unsubscribe URL changes nothing and leads to the confirmation page', async () => {
    // un antivirus de messagerie ouvre les liens : seul un POST désinscrit.
    // Une messagerie sans désinscription en un clic ouvre l'adresse de l'en-tête : on l'envoie sur la page.
    const res = await request(createMailApp()).get(`/unsubscribe?token=${token}&type=alerts`)

    expect(res.status).toBe(302)
    expect(res.headers.location).toBe(`/desinscription?token=${token}&type=alerts`)
    expect(await settingsOf(userId)).toEqual({ alertsEnabled: true, recapEnabled: true })
  })

  it('reads and updates settings', async () => {
    const app = createMailApp(userId)

    expect((await request(app).patch('/me/settings').send({ recapEnabled: false })).status).toBe(200)
    const res = await request(app).get('/me/settings')
    expect(res.body).toEqual({ alertsEnabled: true, recapEnabled: false })
  })

  it('refuses an empty or wrong settings update', async () => {
    const app = createMailApp(userId)

    expect((await request(app).patch('/me/settings').send({})).status).toBe(400)
    expect((await request(app).patch('/me/settings').send({ recapEnabled: 'non' })).status).toBe(400)
  })

  it('settings need a logged-in user', async () => {
    expect((await request(createMailApp()).get('/me/settings')).status).toBe(401)
  })
})
