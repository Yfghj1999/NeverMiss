import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { applyEvents, detectEvents } from '../src/services/surveillance.service.js'
import { createEntry, createUser, deleteEntryById, getAllEntries } from '../database/database.js'
import { testDatabase } from '../database/test-client.js'

// Détection de la nuit : ce qui fait bouger les listes sans que personne ne regarde.
// Une erreur ici ajouterait ou déplacerait des œuvres à tort, sans bruit : d'où ces tests.
const now = new Date('2026-12-23T03:00:00Z') // 4 h à Paris

const entry = (overrides) => ({
  id: 1, userId: 10, source: 'anilist', sourceId: 1, type: 'anime', title: 'Saison 1', status: 'watched', ...overrides,
})
const animeWork = (sequels) => ({ source: 'anilist', id: 1, title: 'Saison 1', sequels, seasons: null, nextEpisode: { value: null, confidence: 'normal' } })
const tvWork = (seasons) => ({ source: 'tmdb', id: 5, title: 'The Bear', sequels: [], seasons, nextEpisode: { value: null, confidence: 'normal' } })
const datedWork = (source, id, airsAt, confidence = 'normal') => ({
  source, id, title: `Œuvre ${id}`, sequels: [], seasons: null, nextEpisode: { value: { season: null, number: 1, airsAt }, confidence },
})
const detect = ({ entries, works, snapshots = new Map() }) =>
  detectEvents({ entries, works: new Map(works.map((w) => [`${w.source}:${w.id}`, w])), snapshots, now })

describe('detectEvents', () => {
  it("suite d'un anime Déjà vu : ajoutée à À suivre", () => {
    const events = detect({ entries: [entry()], works: [animeWork([{ id: 2, title: 'S2', poster: 'https://img/s2.jpg' }])] })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ userId: 10, type: 'sequel', source: 'anilist', sourceId: 2, ref: '', data: { added: true } })
    expect(events[0].action.kind).toBe('add')
    expect(events[0].action.entry).toMatchObject({ source: 'anilist', sourceId: 2, type: 'anime', title: 'S2', poster: 'https://img/s2.jpg', status: 'waiting', progressEpisode: 0 })
  })

  it('suite déjà dans les listes : notée sans ajout', () => {
    const events = detect({
      entries: [entry(), entry({ id: 2, sourceId: 2, title: 'S2', status: 'watching' })],
      works: [animeWork([{ id: 2, title: 'S2' }])],
    })

    expect(events).toHaveLength(1)
    expect(events[0].data.added).toBe(false)
    expect(events[0].action).toBeNull()
  })

  it('suite film, OVA ou spécial : pas ajoutée (choix A)', () => {
    // AniList range aussi les films et épisodes spéciaux dans les suites : seules les séries
    // (TV, TV_SHORT, ONA, ou format pas encore connu) sont ajoutées
    const events = detect({
      entries: [entry()],
      works: [animeWork([
        { id: 2, title: 'Le film', format: 'MOVIE' },
        { id: 3, title: 'Spécial', format: 'SPECIAL' },
        { id: 4, title: 'OVA', format: 'OVA' },
        { id: 5, title: 'Saison 2', format: 'TV' },
        { id: 6, title: 'Annoncée', format: null },
      ])],
    })

    expect(events.map((e) => e.sourceId)).toEqual([5, 6])
  })

  it('pas de suite pour un anime En cours ou À suivre', () => {
    const works = [animeWork([{ id: 2, title: 'S2' }])]

    expect(detect({ entries: [entry({ status: 'watching' })], works })).toEqual([])
    expect(detect({ entries: [entry({ status: 'waiting' })], works })).toEqual([])
  })

  const tvEntry = entry({ source: 'tmdb', sourceId: 5, type: 'tv', title: 'The Bear' })

  it('première nuit : saisons TMDB sans photo → rien', () => {
    expect(detect({ entries: [tvEntry], works: [tvWork([{ number: 1, episodes: 8 }, { number: 2, episodes: 10 }])] })).toEqual([])
  })

  it("nouvelle saison : retour en À suivre à la fin de la saison d'avant", () => {
    const events = detect({
      entries: [tvEntry],
      works: [tvWork([{ number: 1, episodes: 8 }, { number: 2, episodes: 10 }, { number: 3, episodes: 0 }])],
      snapshots: new Map([['tmdb:5', { seasons: [1, 2], nextAirsAt: null }]]),
    })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ type: 'season', source: 'tmdb', sourceId: 5, ref: '3', data: { season: 3 } })
    expect(events[0].action).toEqual({ kind: 'update', entryId: 1, changes: { status: 'waiting', progressSeason: 2, progressEpisode: 10 } })
  })

  it('deux nouvelles saisons : un seul déplacement, un événement par saison', () => {
    const events = detect({
      entries: [tvEntry],
      works: [tvWork([{ number: 1, episodes: 8 }, { number: 2, episodes: 8 }, { number: 3, episodes: 0 }])],
      snapshots: new Map([['tmdb:5', { seasons: [1], nextAirsAt: null }]]),
    })

    expect(events.map((e) => e.ref)).toEqual(['2', '3'])
    expect(events[0].action.changes).toEqual({ status: 'waiting', progressSeason: 1, progressEpisode: 8 })
    expect(events[1].action).toBeNull()
  })

  it('saisons renumérotées ou liste vide : jamais de fausse nouvelle saison', () => {
    // TMDB a fusionné des saisons (photo [1,2,3], fiche [1,2]) : rien de « nouveau »
    const merged = detect({
      entries: [tvEntry],
      works: [tvWork([{ number: 1, episodes: 8 }, { number: 2, episodes: 18 }])],
      snapshots: new Map([['tmdb:5', { seasons: [1, 2, 3], nextAirsAt: null }]]),
    })
    // une nuit où TMDB n'a renvoyé aucune saison a laissé une photo vide : c'est un point de départ
    const empty = detect({
      entries: [tvEntry],
      works: [tvWork([{ number: 1, episodes: 8 }, { number: 2, episodes: 10 }])],
      snapshots: new Map([['tmdb:5', { seasons: [], nextAirsAt: null }]]),
    })

    expect(merged).toEqual([])
    expect(empty).toEqual([])
  })

  it("taille de la saison d'avant inconnue", () => {
    const events = detect({
      entries: [tvEntry],
      works: [tvWork([{ number: 2, episodes: 6 }])],
      snapshots: new Map([['tmdb:5', { seasons: [1], nextAirsAt: null }]]),
    })

    expect(events[0].action.changes).toEqual({ status: 'waiting', progressSeason: 2, progressEpisode: 0 })
  })

  it('date fixée, J-7 et jour J', () => {
    const waiting = (id, source, sourceId) => entry({ id, source, sourceId, status: 'waiting' })
    const events = detect({
      entries: [waiting(1, 'tmdb', 11), waiting(2, 'anilist', 12), waiting(3, 'anilist', 13)],
      works: [
        datedWork('tmdb', 11, '2026-12-30T15:00:00Z', 'unconfirmed'),
        datedWork('anilist', 12, '2026-12-23T15:00:00Z'),
        datedWork('anilist', 13, '2027-02-01T15:00:00Z'),
      ],
      snapshots: new Map([
        ['tmdb:11', { seasons: [], nextAirsAt: null }],
        ['anilist:12', { seasons: [], nextAirsAt: '2026-12-23T15:00:00Z' }],
        ['anilist:13', { seasons: [], nextAirsAt: '2027-02-01T15:00:00Z' }],
      ]),
    })

    expect(events.map((e) => [e.type, e.sourceId, e.ref])).toEqual([
      ['date_set', 11, '2026-12-30'],
      ['soon', 11, '2026-12-30'],
      ['today', 12, '2026-12-23'],
    ])
    expect(events[0].data).toMatchObject({ airsAt: '2026-12-30T15:00:00Z', confidence: 'unconfirmed', season: null, number: 1 })
    expect(events.every((e) => e.action === null)).toBe(true)
  })

  it('film À suivre : alertes sur sa fiche à part (tmdb-movie), pas sur la série de même numéro', () => {
    const movie = entry({ id: 1, source: 'tmdb', sourceId: 7, type: 'movie', status: 'waiting' })
    const events = detect({
      entries: [movie, entry({ id: 2, source: 'tmdb', sourceId: 7, type: 'tv', status: 'waiting' })],
      works: [
        datedWork('tmdb-movie', 7, '2026-12-23T00:00:00.000Z'),
        { ...datedWork('tmdb', 7, '2027-05-01T00:00:00.000Z') },
      ],
      snapshots: new Map([['tmdb-movie:7', { seasons: [], nextAirsAt: null }]]),
    })

    expect(events.map((e) => [e.type, e.source, e.sourceId, e.ref])).toEqual([
      ['date_set', 'tmdb-movie', 7, '2026-12-23'],
      ['today', 'tmdb-movie', 7, '2026-12-23'],
    ])
  })

  it('œuvre absente de works (en panne) : aucun événement', () => {
    const events = detect({
      entries: [tvEntry, entry()],
      works: [],
      snapshots: new Map([['tmdb:5', { seasons: [1], nextAirsAt: null }]]),
    })

    expect(events).toEqual([])
  })
})

describe('applyEvents', () => {
  beforeEach(async () => {
    await testDatabase.event.deleteMany()
    await testDatabase.entry.deleteMany()
    await testDatabase.user.deleteMany()
  })

  afterAll(async () => {
    await testDatabase.$disconnect()
  })

  const works = new Map([['anilist:1', animeWork([{ id: 2, title: 'S2' }])]])
  const night = async () => applyEvents(detectEvents({ entries: await getAllEntries(), works, snapshots: new Map(), now }))
  const sequelEntries = () => testDatabase.entry.findMany({ where: { sourceId: 2 } })

  it('idempotent : deux passages, une seule entrée et un seul événement', async () => {
    const userId = await createUser('a@example.org', 'Passw0rd!')
    await createEntry(userId, { source: 'anilist', sourceId: 1, type: 'anime', title: 'Saison 1', status: 'watched' })

    expect(await night()).toBe(1)
    expect(await night()).toBe(0)
    const added = await sequelEntries()
    expect(added).toHaveLength(1)
    expect(added[0]).toMatchObject({ status: 'waiting', progressEpisode: 0, title: 'S2' })
    expect(await testDatabase.event.count()).toBe(1)
  })

  it('une suite retirée ne revient pas', async () => {
    const userId = await createUser('a@example.org', 'Passw0rd!')
    await createEntry(userId, { source: 'anilist', sourceId: 1, type: 'anime', title: 'Saison 1', status: 'watched' })
    await night()
    await deleteEntryById(userId, (await sequelEntries())[0].id)

    expect(await night()).toBe(0)
    expect(await sequelEntries()).toHaveLength(0)
  })
})
