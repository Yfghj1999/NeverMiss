import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { backupsToDelete, runBackup } from '../src/jobs/backup.js'

// Le ménage supprime des fichiers : une erreur ici effacerait de vraies sauvegardes sans bruit.
describe('backupsToDelete', () => {
  it('garde les 7 derniers jours', () => {
    const names = ['05', '01', '09', '03', '07', '02', '08', '04', '06'].map((d) => `nevermiss-2026-12-${d}-035000.db`)
    expect(backupsToDelete(names)).toEqual(['nevermiss-2026-12-01-035000.db', 'nevermiss-2026-12-02-035000.db'])
  })

  it("garde toutes les sauvegardes d'un jour gardé", () => {
    // nuit + déploiement le même jour : la copie d'avant migration ne doit pas chasser un autre jour
    const names = ['01', '02', '03', '04', '05', '06', '07'].map((d) => `nevermiss-2026-12-${d}-035000.db`)
    names.push('nevermiss-2026-12-07-150000.db')
    expect(backupsToDelete(names)).toEqual([])
  })

  it('ne touche pas aux autres fichiers', () => {
    expect(backupsToDelete(['notes.txt', 'nevermiss.db', 'nevermiss-2026-12-01-035000.db'])).toEqual([])
  })
})

describe('runBackup', () => {
  const now = new Date('2026-12-23T03:50:00Z')
  const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nevermiss-backup-'))

  it('écrit une copie lisible de la base', async () => {
    const dir = tempDir()
    const file = await runBackup(dir, now)
    expect(file).toBe(path.join(dir, 'nevermiss-2026-12-23-035000.db'))
    expect(fs.statSync(file).size).toBeGreaterThan(0)
    fs.rmSync(dir, { recursive: true })
  })

  it('une deuxième sauvegarde le même jour garde la première', async () => {
    const dir = tempDir()
    await runBackup(dir, now)
    await runBackup(dir, new Date('2026-12-23T15:00:00Z'))
    expect(fs.readdirSync(dir).sort()).toEqual(['nevermiss-2026-12-23-035000.db', 'nevermiss-2026-12-23-150000.db'])
    fs.rmSync(dir, { recursive: true })
  })
})
