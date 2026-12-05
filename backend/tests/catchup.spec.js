import { describe, expect, it } from 'vitest'
import { computeCatchUp } from '../src/services/catchup.service.js'

const NOW = new Date('2026-12-05T12:00:00Z')
const sequel = (id, status) => ({ id, title: `Suite ${id}`, status, startYear: 2026 })

describe('Rattrapage à l’ajout', () => {
  it('anime : signale seulement les suites sorties', () => {
    const work = { sequels: [sequel(1, 'FINISHED'), sequel(2, 'RELEASING'), sequel(3, 'NOT_YET_RELEASED')], seasons: null }

    const notices = computeCatchUp(work, NOW)

    expect(notices.map((n) => n.kind)).toEqual(['sequel', 'sequel'])
    expect(notices.map((n) => n.id)).toEqual([1, 2])
  })

  it('série : signale la dernière saison déjà commencée', () => {
    const seasons = [
      { number: 1, episodes: 8, airDate: '2023-06-01' },
      { number: 2, episodes: 10, airDate: '2025-06-25' },
      { number: 3, episodes: 10, airDate: '2027-01-10' }, // dans le futur : pas encore sortie
    ]

    expect(computeCatchUp({ sequels: [], seasons }, NOW)).toEqual([{ kind: 'season', number: 2, airDate: '2025-06-25' }])
  })

  it('série terminée depuis longtemps : rien à signaler', () => {
    // Ajouter Breaking Bad à Déjà vu ne doit pas annoncer « la saison 5 est sortie il y a 14 ans »
    const old = [{ number: 1, airDate: '2008-01-20' }, { number: 5, airDate: '2012-07-15' }]
    const recent = [{ number: 1, airDate: '2023-06-01' }, { number: 2, airDate: '2025-06-25' }]

    expect(computeCatchUp({ status: 'finished', sequels: [], seasons: old }, NOW)).toEqual([])
    // terminée mais dernière saison récente : on prévient encore
    expect(computeCatchUp({ status: 'finished', sequels: [], seasons: recent }, NOW)).toHaveLength(1)
  })

  it('série d’une seule saison : rien à signaler', () => {
    const seasons = [{ number: 1, episodes: 8, airDate: '2023-06-01' }]

    expect(computeCatchUp({ sequels: [], seasons }, NOW)).toEqual([])
  })
})
