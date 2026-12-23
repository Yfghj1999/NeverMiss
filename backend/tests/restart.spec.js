import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { watchRestartFile } from '../src/restart.js'

// deploy.sh touche le fichier ; le site doit s'arrêter (alwaysdata le relance à la requête suivante).
// Si la surveillance ne réagit pas, l'ancienne version reste en ligne sans que rien ne le signale.
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let stop
let dir

afterEach(() => {
  stop?.()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('watchRestartFile', () => {
  it('réagit quand le fichier est touché', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nevermiss-restart-'))
    const file = path.join(dir, '.restart')
    fs.writeFileSync(file, '')
    let calls = 0
    stop = watchRestartFile(file, () => calls++, 20)
    await wait(100)
    const later = new Date(Date.now() + 5000)
    fs.utimesSync(file, later, later)
    await wait(300)
    expect(calls).toBe(1)
  })

  it('réagit quand le fichier est créé', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nevermiss-restart-'))
    const file = path.join(dir, '.restart')
    let calls = 0
    stop = watchRestartFile(file, () => calls++, 20)
    await wait(100)
    fs.writeFileSync(file, '')
    await wait(300)
    expect(calls).toBe(1)
  })

  it('ne réagit pas sans changement', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nevermiss-restart-'))
    const file = path.join(dir, '.restart')
    fs.writeFileSync(file, '')
    let calls = 0
    stop = watchRestartFile(file, () => calls++, 20)
    await wait(300)
    expect(calls).toBe(0)
  })
})
