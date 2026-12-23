import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runNightly } from '../src/jobs/nightly.js'
import { createEntry, createUser, getSnapshots, saveCachedWork, saveSnapshot } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

// La nuit complète, sans réseau : un faux rafraîchissement renvoie des fiches écrites à la main
// (et les met en cache, comme le vrai, pour que les passages en En cours les retrouvent).
const now = new Date('2026-12-23T03:00:00Z')

const work = (source, id, { status = 'airing', last = null, next = null, sequels = [], seasons = null } = {}) => ({
  source, id, title: `Œuvre ${id}`, status, episodes: null, seasons, sequels,
  lastEpisode: { value: last, confidence: 'normal', other: null },
  nextEpisode: { value: next, confidence: 'normal', other: null },
})

function fakeRefresh(works) {
  return async () => {
    for (const w of works) await saveCachedWork(w.source, w.id, w)
    return { works: new Map(works.map((w) => [`${w.source}:${w.id}`, w])), failed: 0 }
  }
}

// alerts : faux envoi (le mail d'alertes a ses propres tests, alerts.spec.js)
const night = (refresh) => runNightly({ now, refresh, backup: async () => {}, wait: async () => {}, alerts: async () => ({ sent: 0, failed: 0 }) })

describe('Tâche de nuit', () => {
  beforeEach(async () => {
    await testDatabase.event.deleteMany()
    await testDatabase.workSnapshot.deleteMany()
    await testDatabase.workCache.deleteMany()
    await testDatabase.entry.deleteMany()
    await testDatabase.user.deleteMany()
    // aucune vraie requête : tout doit venir du faux rafraîchissement et du cache
    vi.stubGlobal('fetch', vi.fn(async (url) => { throw new Error(`appel réseau inattendu : ${url}`) }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  it('jour J pour une entrée À suivre promue la même nuit', async () => {
    const userId = await createUser('a@example.org', 'Passw0rd!')
    await createEntry(userId, { source: 'anilist', sourceId: 7, type: 'anime', title: 'Œuvre 7', status: 'waiting' })
    const started = work('anilist', 7, {
      last: { season: null, number: 1 },
      next: { season: null, number: 2, airsAt: '2026-12-23T15:00:00Z' },
    })

    const summary = await night(fakeRefresh([started]))

    expect(await testDatabase.event.findMany({ where: { type: 'today' } })).toHaveLength(1)
    expect((await testDatabase.entry.findFirst({ where: { sourceId: 7 } })).status).toBe('watching')
    expect(summary.promoted).toBe(1)
  })

  it('œuvre en panne : ni événement ni photo modifiée', async () => {
    const userId = await createUser('a@example.org', 'Passw0rd!')
    await createEntry(userId, { source: 'tmdb', sourceId: 5, type: 'tv', title: 'The Bear', status: 'watched' })
    await saveSnapshot('tmdb', 5, { seasons: [1], nextAirsAt: null })

    const summary = await night(async () => ({ works: new Map(), failed: 1 }))

    expect(await testDatabase.event.count()).toBe(0)
    expect((await getSnapshots()).get('tmdb:5')).toEqual({ seasons: [1], nextAirsAt: null })
    expect(summary.failed).toBe(1)
  })

  it("photo d'une œuvre qui n'est plus suivie : effacée", async () => {
    // sinon, si quelqu'un l'ajoute des mois plus tard, toutes les saisons sorties entre-temps
    // passeraient pour nouvelles et sa série bougerait à tort
    await saveSnapshot('tmdb', 5, { seasons: [1, 2], nextAirsAt: null })

    await night(fakeRefresh([]))

    expect((await getSnapshots()).has('tmdb:5')).toBe(false)
  })

  it('les suites ajoutées sont rafraîchies avant les passages en En cours', async () => {
    // sinon chaque suite ajoutée serait demandée à AniList d'un coup, au-delà de 30 requêtes/min
    const userId = await createUser('a@example.org', 'Passw0rd!')
    await createEntry(userId, { source: 'anilist', sourceId: 1, type: 'anime', title: 'Saison 1', status: 'watched' })
    const calls = []
    const sequel = work('anilist', 2, { status: 'finished', last: { season: null, number: 12 } })
    const refresh = async (works) => {
      calls.push(works.map((w) => w.sourceId))
      const list = calls.length === 1 ? [work('anilist', 1, { status: 'finished', sequels: [{ id: 2, title: 'Saison 2' }] })] : [sequel]
      return fakeRefresh(list)()
    }

    const summary = await night(refresh)

    expect(calls).toEqual([[1], [2]])
    expect((await testDatabase.entry.findFirst({ where: { sourceId: 2 } })).status).toBe('watching')
    expect(summary.promoted).toBe(1)
    expect((await getSnapshots()).has('anilist:2')).toBe(true)
  })

  it('relancer la nuit ne double rien', async () => {
    const userId = await createUser('a@example.org', 'Passw0rd!')
    await createEntry(userId, { source: 'anilist', sourceId: 1, type: 'anime', title: 'Saison 1', status: 'watched' })
    const refresh = fakeRefresh([
      work('anilist', 1, { status: 'finished', sequels: [{ id: 2, title: 'Saison 2' }] }),
      work('anilist', 2, { status: 'upcoming' }), // la suite ajoutée : pas encore sortie, reste À suivre
    ])

    const first = await night(refresh)
    const second = await night(refresh)

    expect(first.events).toBe(1)
    expect(second.events).toBe(0)
    expect(await testDatabase.entry.findMany({ where: { sourceId: 2, status: 'waiting' } })).toHaveLength(1)
  })
})
