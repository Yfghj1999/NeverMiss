import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { buildRecap, runRecap } from '../src/services/recap.service.js'
import { createUser, recordEvent } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

// Récap du lundi : En cours et les résumés sont remplacés par des faux (pas de réseau).
const now = new Date('2026-12-28T07:00:00Z')   // lundi 8 h à Paris
const DAY = 24 * 60 * 60 * 1000
const inDays = (days) => new Date(now.getTime() + days * DAY).toISOString()

const item = ({ title = 'Frieren', airsAt = null, available = 0, progressEpisode = 4 } = {}) => ({
  entry: { source: 'anilist', sourceId: 1, type: 'anime', title, progressSeason: null, progressEpisode },
  work: { nextEpisode: { value: airsAt ? { season: null, number: progressEpisode + 1 + available, airsAt } : null, confidence: 'confirmed' } },
  progress: { available, next: null, finished: false },
})

const fakes = (items, overview = 'Frieren et Fern arrivent au village.') => ({
  watching: async () => items,
  summary: async () => ({ success: true, summary: { title: 'Le village', overview } }),
})

describe('Récap hebdo', () => {
  let user

  beforeEach(async () => {
    await testDatabase.event.deleteMany()
    await testDatabase.entry.deleteMany()
    await testDatabase.user.deleteMany()
    const id = await createUser('a@example.org', 'Passw0rd!')
    user = await testDatabase.user.findUnique({ where: { id } })
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('sends nothing when the three parts are empty', async () => {
    expect(await buildRecap(user, now, fakes([item()]))).toBeNull()
  })

  it('leaves out an episode airing in 8 days', async () => {
    expect(await buildRecap(user, now, fakes([item({ airsAt: inDays(8) })]))).toBeNull()
  })

  it("leaves next Monday's episode to next week's recap", async () => {
    expect(await buildRecap(user, now, fakes([item({ airsAt: inDays(7) })]))).toBeNull()
  })

  it('lists an episode airing in 3 days with its last-seen summary', async () => {
    const recap = await buildRecap(user, now, fakes([item({ airsAt: inDays(3) })]))

    expect(recap.week).toHaveLength(1)
    expect(recap.week[0]).toContain('Frieren — ép. 5')
    expect(recap.lastSeen[0]).toContain('Frieren et Fern arrivent au village.')
  })

  it('counts episodes already out', async () => {
    const recap = await buildRecap(user, now, fakes([item({ available: 3 })]))

    expect(recap.week[0]).toContain('3 épisodes dispo à voir')
  })

  it('news keeps added sequels and seasons of the last 7 days only', async () => {
    await recordEvent({ userId: user.id, type: 'sequel', source: 'anilist', sourceId: 5, data: { title: 'Boruto', fromId: 4, added: true } })
    await recordEvent({ userId: user.id, type: 'sequel', source: 'anilist', sourceId: 6, data: { title: 'Déjà là', fromId: 4, added: false } })
    await recordEvent({ userId: user.id, type: 'season', source: 'tmdb', sourceId: 7, ref: '5', data: { title: 'Vieille', season: 5 } })
    await testDatabase.event.updateMany({ where: { sourceId: 7 }, data: { createdAt: new Date(now.getTime() - 9 * DAY) } })
    await testDatabase.event.updateMany({ where: { sourceId: { in: [5, 6] } }, data: { createdAt: new Date(now.getTime() - DAY) } })

    const recap = await buildRecap(user, now, fakes([]))
    expect(recap.news).toEqual(['Boruto (une suite) est dans ton À suivre'])
  })

  it('recap off: no mail', async () => {
    await testDatabase.user.update({ where: { id: user.id }, data: { recapEnabled: false } })
    const mails = []

    const result = await runRecap({ now, send: async (m) => { mails.push(m); return { success: true } }, ...fakes([item({ available: 2 })]) })
    expect(mails).toHaveLength(0)
    expect(result).toEqual({ sent: 0, failed: 0, skipped: 0 })
  })

  it('sends one mail with an unsubscribe link for the recap', async () => {
    const mails = []

    const result = await runRecap({ now, send: async (m) => { mails.push(m); return { success: true } }, ...fakes([item({ available: 2 })]) })
    expect(result).toEqual({ sent: 1, failed: 0, skipped: 0 })
    expect(mails[0].subject).toBe('NeverMiss — ta semaine (2 épisodes, 0 nouveauté)')
    expect(mails[0].headers['List-Unsubscribe']).toContain('type=recap')
  })
})
