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

  it('série d’une seule saison : rien à signaler', () => {
    const seasons = [{ number: 1, episodes: 8, airDate: '2023-06-01' }]

    expect(computeCatchUp({ sequels: [], seasons }, NOW)).toEqual([])
  })
})
