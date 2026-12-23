import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  createEntry, createUser, getFollowedWorks, getSnapshots, recordEvent, saveSnapshot,
} from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

// Tables de la vérification de nuit : la clé unique des événements empêche tout doublon
// quand la tâche est relancée, et sert de mémoire (une suite retirée ne revient pas).
describe('Base de la vérification de nuit', () => {
  beforeEach(async () => {
    await testDatabase.event.deleteMany()
    await testDatabase.workSnapshot.deleteMany()
    await testDatabase.entry.deleteMany()
    await testDatabase.user.deleteMany()
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  const entry = (overrides) => ({
    source: 'anilist', sourceId: 195516, type: 'anime', title: 'Kusuriya', status: 'watched', ...overrides,
  })

  it('recordEvent : une deuxième fois la même clé est ignorée', async () => {
    const userId = await createUser('a@example.org', 'Passw0rd!')
    const event = { userId, type: 'sequel', source: 'anilist', sourceId: 2, ref: '', data: { added: true } }

    expect(await recordEvent(event)).toBe(true)
    expect(await recordEvent(event)).toBe(false)
    expect(await testDatabase.event.count()).toBe(1)
  })

  it('getFollowedWorks : sans doublon ni film', async () => {
    const alice = await createUser('a@example.org', 'Passw0rd!')
    const bob = await createUser('b@example.org', 'Passw0rd!')
    await createEntry(alice, entry())
    await createEntry(bob, entry({ status: 'watching' }))
    await createEntry(alice, entry({ source: 'tmdb', sourceId: 27205, type: 'movie', title: 'Inception' }))

    expect(await getFollowedWorks()).toEqual([{ source: 'anilist', sourceId: 195516, type: 'anime' }])
  })

  it('saveSnapshot puis getSnapshots', async () => {
    await saveSnapshot('tmdb', 136315, { seasons: [1, 2], nextAirsAt: null })

    expect((await getSnapshots()).get('tmdb:136315')).toEqual({ seasons: [1, 2], nextAirsAt: null })
  })
})
