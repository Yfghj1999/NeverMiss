import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { backupsToDelete, runBackup } from '../src/jobs/backup.js'

// Le ménage supprime des fichiers : une erreur ici effacerait de vraies sauvegardes sans bruit.
describe('backupsToDelete', () => {
  it('garde les 7 plus récentes', () => {
    const names = ['05', '01', '09', '03', '07', '02', '08', '04', '06'].map((d) => `nevermiss-2026-12-${d}.db`)
    expect(backupsToDelete(names)).toEqual(['nevermiss-2026-12-01.db', 'nevermiss-2026-12-02.db'])
  })

  it('ne touche pas aux autres fichiers', () => {
    expect(backupsToDelete(['notes.txt', 'nevermiss.db', 'nevermiss-2026-12-01.db'])).toEqual([])
  })
})

describe('runBackup', () => {
  const now = new Date('2026-12-23T03:50:00Z')

  it('écrit une copie lisible de la base', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nevermiss-backup-'))
    const file = await runBackup(dir, now)
    expect(file).toBe(path.join(dir, 'nevermiss-2026-12-23.db'))
    expect(fs.statSync(file).size).toBeGreaterThan(0)
  })

  it('deux sauvegardes le même jour ne plantent pas', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nevermiss-backup-'))
    await runBackup(dir, now)
    await expect(runBackup(dir, now)).resolves.toBeDefined()
    expect(fs.readdirSync(dir)).toEqual(['nevermiss-2026-12-23.db'])
  })
})
