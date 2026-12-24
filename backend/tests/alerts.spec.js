import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { alertLine, buildAlertMail, sendAlerts } from '../src/services/alerts.service.js'
import { createEntry, createUser, recordEvent } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

// Mail d'alertes de fin de nuit : un seul par personne, et un événement n'est marqué « envoyé »
// que si le mail est vraiment parti (sinon il repart la nuit suivante).
const now = new Date('2026-12-24T07:00:00Z')

// faux envoi : garde les mails reçus, répond ce qu'on lui dit
function fakeSend(answer = { success: true }) {
  const mails = []
  const send = async (mail) => {
    mails.push(mail)
    if (answer instanceof Error) throw answer
    return answer
  }
  return { mails, send }
}

const dateEvent = (userId, type, sourceId, airsAt, extra = {}) => ({
  userId, type, source: 'anilist', sourceId, ref: airsAt.slice(0, 10),
  data: { title: `Œuvre ${sourceId}`, airsAt, confidence: 'confirmed', ...extra },
})

const sentAts = async () => (await testDatabase.event.findMany({ orderBy: { id: 'asc' } })).map((e) => e.sentAt)

describe("Mail d'alertes", () => {
  let userId

  beforeEach(async () => {
    await testDatabase.event.deleteMany()
    await testDatabase.entry.deleteMany()
    await testDatabase.user.deleteMany()
    userId = await createUser('a@example.org', 'Passw0rd!')
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('groups every pending event of a user in one mail and marks them sent', async () => {
    await recordEvent(dateEvent(userId, 'today', 1, '2026-12-24T15:00:00Z'))
    await recordEvent(dateEvent(userId, 'soon', 2, '2026-12-28T15:00:00Z'))
    const { mails, send } = fakeSend()

    expect(await sendAlerts({ now, send })).toEqual({ sent: 1, failed: 0 })
    expect(mails).toHaveLength(1)
    expect(mails[0].to).toBe('a@example.org')
    expect(mails[0].subject).toBe('NeverMiss — 2 nouveautés')
    expect(mails[0].text).toContain('Œuvre 1')
    expect(mails[0].text).toContain('Œuvre 2')
    expect(mails[0].headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect((await sentAts()).every(Boolean)).toBe(true)
  })

  it('keeps events pending when sending fails', async () => {
    await recordEvent(dateEvent(userId, 'today', 1, '2026-12-24T15:00:00Z'))

    expect(await sendAlerts({ now, send: fakeSend({ success: false, error: 'SMTP' }).send })).toEqual({ sent: 0, failed: 1 })
    expect(await sentAts()).toEqual([null])
    // un envoi qui lève : même résultat, la nuit ne s'arrête pas
    expect(await sendAlerts({ now, send: fakeSend(new Error('boum')).send })).toEqual({ sent: 0, failed: 1 })
    expect(await sentAts()).toEqual([null])
  })

  it('sends nothing twice', async () => {
    await recordEvent(dateEvent(userId, 'today', 1, '2026-12-24T15:00:00Z'))
    await sendAlerts({ now, send: fakeSend().send })
    const second = fakeSend()

    expect(await sendAlerts({ now, send: second.send })).toEqual({ sent: 0, failed: 0 })
    expect(second.mails).toHaveLength(0)
  })

  it('alerts off: no mail, events marked sent', async () => {
    await testDatabase.user.update({ where: { id: userId }, data: { alertsEnabled: false } })
    await recordEvent(dateEvent(userId, 'today', 1, '2026-12-24T15:00:00Z'))
    const { mails, send } = fakeSend()

    await sendAlerts({ now, send })
    expect(mails).toHaveLength(0)
    expect((await sentAts()).every(Boolean)).toBe(true)
  })

  it('never mails a sequel that was already in a list', async () => {
    await recordEvent({ userId, type: 'sequel', source: 'anilist', sourceId: 5, data: { title: 'Boruto', fromId: 4, added: false } })
    const { mails, send } = fakeSend()

    await sendAlerts({ now, send })
    expect(mails).toHaveLength(0)
    expect((await sentAts()).every(Boolean)).toBe(true)
  })

  it('one line per episode when its date is set within the week', async () => {
    // la même nuit peut noter « date fixée » et « dans la semaine » pour le même épisode
    await recordEvent(dateEvent(userId, 'date_set', 1, '2026-12-28T15:00:00Z'))
    await recordEvent(dateEvent(userId, 'soon', 1, '2026-12-28T15:00:00Z'))
    const { mails, send } = fakeSend()

    await sendAlerts({ now, send })
    expect(mails[0].text.match(/Œuvre 1/g)).toHaveLength(1)
    expect(mails[0].text).toContain('Dans la semaine')
    expect((await sentAts()).every(Boolean)).toBe(true)
  })

  it('two nights at the same time send one mail', async () => {
    await recordEvent(dateEvent(userId, 'today', 1, '2026-12-24T15:00:00Z'))
    const mails = []
    // envoi lent : la 2e nuit démarre pendant que la 1re envoie encore
    const slowSend = async (mail) => {
      mails.push(mail)
      await new Promise((resolve) => setTimeout(resolve, 50))
      return { success: true }
    }

    await Promise.all([sendAlerts({ now, send: slowSend }), sendAlerts({ now, send: slowSend })])
    expect(mails).toHaveLength(1)
  })

  it('a failed mail releases its events for the next night', async () => {
    await recordEvent(dateEvent(userId, 'today', 1, '2026-12-24T15:00:00Z'))
    await sendAlerts({ now, send: fakeSend({ success: false, error: 'SMTP' }).send })
    const next = fakeSend()

    await sendAlerts({ now: new Date('2026-12-25T03:00:00Z'), send: next.send })
    expect(next.mails).toHaveLength(1)
  })

  it('a late mail puts a past episode under « Déjà sorti »', async () => {
    await recordEvent(dateEvent(userId, 'today', 1, '2026-12-24T15:00:00Z'))
    await recordEvent(dateEvent(userId, 'soon', 2, '2026-12-28T15:00:00Z'))
    const { mails, send } = fakeSend()

    await sendAlerts({ now: new Date('2026-12-25T03:00:00Z'), send })   // envoyé le lendemain
    expect(mails[0].text).not.toContain("Aujourd'hui")
    expect(mails[0].text).toContain('Déjà sorti\n  • Œuvre 1 — est sorti hier')
    expect(mails[0].text).toContain('Dans la semaine\n  • Œuvre 2')
  })

  it('names the watched work of an added sequel', async () => {
    await createEntry(userId, { source: 'anilist', sourceId: 4, type: 'anime', title: 'Naruto Shippuden', status: 'watched' })
    await recordEvent({ userId, type: 'sequel', source: 'anilist', sourceId: 5, data: { title: 'Boruto', fromId: 4, added: true } })
    const { mails, send } = fakeSend()

    await sendAlerts({ now, send })
    expect(mails[0].text).toContain('Boruto, la suite de Naruto Shippuden, est dans ton À suivre')
  })
})

describe("Lignes du mail d'alertes", () => {
  const event = (type, airsAt, extra = {}, source = 'anilist') => ({
    type, source, sourceId: 1, data: { title: 'Frieren', airsAt, confidence: 'confirmed', ...extra },
  })

  it('days are Paris days: 23:30 UTC on the 23rd is the 24th', () => {
    expect(alertLine(event('today', '2026-12-23T23:30:00Z'), now)).toContain("aujourd'hui")
    expect(alertLine(event('today', '2026-12-23T23:30:00Z'), new Date('2026-12-25T07:00:00Z'))).toContain('hier')
  })

  it('a TMDB date has no hour', () => {
    const line = alertLine(event('soon', '2026-12-30', {}, 'tmdb'), now)
    expect(line).toContain('30 déc.')
    expect(line).not.toMatch(/\d h/)
  })

  it('an AniList date has its Paris hour', () => {
    expect(alertLine(event('today', '2026-12-24T15:00:00Z'), now)).toContain('16 h')
  })

  it('gives the episode number when the night stored it', () => {
    expect(alertLine(event('today', '2026-12-24T15:00:00Z', { season: null, number: 7 }), now)).toBe("Frieren — ép. 7 sort aujourd'hui à 16 h")
    expect(alertLine(event('soon', '2026-12-30', { season: 2, number: 1 }, 'tmdb'), now)).toContain('Frieren — S2 ép. 1 sort le')
  })

  it('a film speaks of its French cinema release', () => {
    const film = (type, airsAt) => event(type, airsAt, { title: 'Les Carnets', confidence: 'normal', season: null, number: null }, 'tmdb-movie')
    expect(alertLine(film('today', '2026-12-24T00:00:00.000Z'), now)).toBe("Les Carnets — au cinéma en France aujourd'hui")
    expect(alertLine(film('soon', '2026-12-30T00:00:00.000Z'), now)).toMatch(/^Les Carnets — au cinéma en France le mercredi 30 déc\.$/)
    expect(alertLine(film('date_set', '2027-02-18T00:00:00.000Z'), now)).toMatch(/^Les Carnets — sortie au cinéma en France fixée : le jeudi 18 févr\.$/)
    expect(alertLine(film('today', '2026-12-23T00:00:00.000Z'), now)).toBe('Les Carnets — sorti au cinéma en France hier')
  })

  it('an unconfirmed date says so', () => {
    expect(alertLine(event('soon', '2026-12-28T15:00:00Z', { confidence: 'unconfirmed' }), now)).toContain('(date à confirmer)')
  })

  it('a film out in France today opens À voir, where it now is', () => {
    const user = { email: 'a@example.org', unsubscribeToken: 't' }
    const film = event('today', '2026-12-24T00:00:00.000Z', { title: 'Les Carnets' }, 'tmdb-movie')
    expect(buildAlertMail(user, [film], now).text).toContain('/a-voir')
    expect(buildAlertMail(user, [film, event('today', '2026-12-24T15:00:00Z')], now).text).toContain('/en-cours')
  })

  it('escapes HTML in titles', () => {
    const mail = buildAlertMail(
      { email: 'a@example.org', unsubscribeToken: 't' },
      [event('today', '2026-12-24T15:00:00Z', { title: '<b>X & Y</b>' })],
      now,
    )
    expect(mail.html).toContain('&lt;b&gt;X &amp; Y&lt;/b&gt;')
    expect(mail.html).not.toContain('<b>X')
  })
})
