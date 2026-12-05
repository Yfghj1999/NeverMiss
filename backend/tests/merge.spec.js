import { describe, expect, it } from 'vitest'
import { compareEpisode, mergeShow, toReferenceNumbering } from '../src/services/merge.service.js'

// Fonctions pures : aucun appel réseau, aucune base.

const show = (overrides) => ({
  source: 'anilist',
  id: 195516,
  title: 'The Apothecary Diaries Season 3',
  poster: null,
  status: 'airing',
  episodes: 12,
  nextEpisode: null,
  lastEpisode: null,
  sequels: [],
  externalIds: {},
  ...overrides,
})

const KUSURIYA_MAPPING = { tmdbId: 220542, tmdbSeason: 1, tmdbEpisodeOffset: 48, match: 'high' }

describe('Numérotation des épisodes', () => {
  it('convertit un épisode TMDB dans la numérotation AniList', () => {
    expect(toReferenceNumbering({ season: 1, number: 59, airsAt: 'x' }, KUSURIYA_MAPPING))
      .toEqual({ season: null, number: 11, airsAt: 'x' })
  })

  it('saison TMDB différente → pas comparable', () => {
    expect(toReferenceNumbering({ season: 2, number: 3 }, KUSURIYA_MAPPING)).toBeNull()
  })

  it('saison inconnue dans la correspondance → décalage seul', () => {
    expect(toReferenceNumbering({ season: 3, number: 5 }, { tmdbSeason: null, tmdbEpisodeOffset: 0 }))
      .toEqual({ season: null, number: 5 })
  })

  it('sans correspondance (TVmaze) → épisode inchangé', () => {
    expect(toReferenceNumbering({ season: 5, number: 1 }, null)).toEqual({ season: 5, number: 1 })
  })

  it('pas d’épisode → null', () => {
    expect(toReferenceNumbering(null, KUSURIYA_MAPPING)).toBeNull()
  })
})

describe('Comparaison d’un épisode', () => {
  const ep11 = { season: null, number: 11, airsAt: '2026-12-11T14:00:00.000Z' }

  it('deux sources d’accord → confirmed', () => {
    expect(compareEpisode(ep11, { season: null, number: 11, airsAt: '2026-12-11T00:00:00.000Z' }, { compareDate: true }))
      .toEqual({ value: ep11, confidence: 'confirmed', other: null })
  })

  it('seule la référence → normal', () => {
    expect(compareEpisode(ep11, null, { compareDate: true }))
      .toEqual({ value: ep11, confidence: 'normal', other: null })
  })

  it('seule la vérification a l’info → unconfirmed', () => {
    const s5e1 = { season: 5, number: 1, airsAt: '2027-06-24T04:00:00.000Z' }
    expect(compareEpisode(null, s5e1, { compareDate: true }))
      .toEqual({ value: s5e1, confidence: 'unconfirmed', other: null })
  })

  it('désaccord sur le numéro → conflict, valeur de la référence', () => {
    const ep12 = { season: null, number: 12, airsAt: '2026-12-11T00:00:00.000Z' }
    expect(compareEpisode(ep11, ep12, { compareDate: true }))
      .toEqual({ value: ep11, confidence: 'conflict', other: ep12 })
  })

  it('dates à plus d’un jour → conflict', () => {
    const late = { season: null, number: 11, airsAt: '2026-12-14T14:00:00.000Z' }
    expect(compareEpisode(ep11, late, { compareDate: true }).confidence).toBe('conflict')
  })

  it('dates ignorées pour le dernier épisode', () => {
    expect(compareEpisode({ season: 4, number: 10 }, { season: 4, number: 10, airsAt: 'autre' }, { compareDate: false }).confidence)
      .toBe('confirmed')
  })

  it('saisons différentes → conflict', () => {
    expect(compareEpisode({ season: 4, number: 10 }, { season: 5, number: 10 }, { compareDate: false }).confidence)
      .toBe('conflict')
  })

  it('aucune des deux → pas de conflit', () => {
    expect(compareEpisode(null, null, { compareDate: true }))
      .toEqual({ value: null, confidence: 'normal', other: null })
  })
})

describe('Fusion de deux sources', () => {
  it('anime vérifié sur TMDB malgré une numérotation différente', () => {
    const ref = show({
      nextEpisode: { season: null, number: 11, airsAt: '2026-12-11T14:00:00.000Z' },
      lastEpisode: { season: null, number: 10 },
      sequels: [{ id: 1, title: 'Suite', status: 'NOT_YET_RELEASED', startYear: 2027 }],
    })
    const check = show({
      source: 'tmdb',
      id: 220542,
      status: 'airing',
      nextEpisode: { season: 1, number: 59, airsAt: '2026-12-11T00:00:00.000Z' },
      lastEpisode: { season: 1, number: 58, overview: 'Résumé' },
    })

    const work = mergeShow(ref, check, KUSURIYA_MAPPING)

    expect(work).toMatchObject({
      source: 'anilist',
      id: 195516,
      title: 'The Apothecary Diaries Season 3',
      status: 'airing',
      episodes: 12,
      sequels: ref.sequels,
      nextEpisode: { confidence: 'confirmed', value: ref.nextEpisode },
      lastEpisode: { confidence: 'confirmed', value: ref.lastEpisode },
      checkedWith: { source: 'tmdb', id: 220542, match: 'high' },
    })
  })

  it('œuvre terminée des deux côtés → pas de conflit', () => {
    const work = mergeShow(
      show({ status: 'finished', episodes: 28, lastEpisode: { season: null, number: 28 } }),
      show({ source: 'tmdb', id: 209867, status: 'airing', lastEpisode: { season: 1, number: 28 } }),
      { tmdbSeason: 1, tmdbEpisodeOffset: 0, match: 'high' },
    )

    expect(work.nextEpisode).toEqual({ value: null, confidence: 'normal', other: null })
    expect(work.lastEpisode.confidence).toBe('confirmed')
    expect(work.status).toBe('finished') // le statut vient de la référence seule
  })

  it('sans source de vérification → tout normal, checkedWith null', () => {
    const ref = show({ nextEpisode: { season: null, number: 11, airsAt: '2026-12-11T14:00:00.000Z' } })

    const work = mergeShow(ref, null, null)

    expect(work.nextEpisode.confidence).toBe('normal')
    expect(work.lastEpisode).toEqual({ value: null, confidence: 'normal', other: null })
    expect(work.checkedWith).toBeNull()
  })
})

describe('Corrections de la relecture finale', () => {
  it('saison AniList terminée partageant une saison TMDB → pas de faux épisode à venir', () => {
    // Kusuriya S1 (24 ép., décalage 0) alors que TMDB S1 en est à l'ép. 58/59 (saison 3)
    const ref = show({ id: 161645, status: 'finished', episodes: 24, lastEpisode: { season: null, number: 24 } })
    const check = show({
      source: 'tmdb', id: 220542,
      nextEpisode: { season: 1, number: 59, airsAt: '2026-12-11T00:00:00.000Z' },
      lastEpisode: { season: 1, number: 58 },
    })

    const work = mergeShow(ref, check, { tmdbSeason: 1, tmdbEpisodeOffset: 0, match: 'high' })

    expect(work.nextEpisode).toEqual({ value: null, confidence: 'normal', other: null })
    expect(work.lastEpisode.confidence).toBe('normal')
  })

  it('saison AniList à venir → pas de numéro négatif', () => {
    // Kusuriya S4 (décalage 72) : TMDB à l'ép. 59 → 59 - 72 < 1
    const ref = show({ id: 200927, status: 'upcoming', episodes: null })
    const check = show({
      source: 'tmdb', id: 220542,
      nextEpisode: { season: 1, number: 59, airsAt: '2026-12-11T00:00:00.000Z' },
      lastEpisode: { season: 1, number: 58 },
    })

    const work = mergeShow(ref, check, { tmdbSeason: 1, tmdbEpisodeOffset: 72, match: 'high' })

    expect(work.nextEpisode.value).toBeNull()
    expect(work.lastEpisode.value).toBeNull()
  })

  it('série US du soir : date TMDB sans heure vs heure TVmaze le lendemain en UTC → confirmed', () => {
    // 21 h à New York le 5/12 = 02:00 UTC le 6/12
    expect(compareEpisode(
      { season: 2, number: 3, airsAt: '2026-12-05T00:00:00.000Z' },
      { season: 2, number: 3, airsAt: '2026-12-06T02:00:00.000Z' },
      { compareDate: true },
    ).confidence).toBe('confirmed')
  })

  it('date inconnue d’un côté → on compare seulement le numéro', () => {
    expect(compareEpisode(
      { season: 2, number: 3, airsAt: '2026-12-05T00:00:00.000Z' },
      { season: 2, number: 3, airsAt: null },
      { compareDate: true },
    ).confidence).toBe('confirmed')
  })
})
