import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../src/app.js'
import { buildSite } from '../src/site.js'

// Site de production : l'API sous /api, le front construit partout ailleurs.
// Un faux dossier dist suffit : on vérifie l'aiguillage, pas le contenu du front.
let site

beforeAll(() => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'nevermiss-dist-'))
  fs.writeFileSync(path.join(dist, 'index.html'), '<p>NEVERMISS-FRONT</p>')
  fs.mkdirSync(path.join(dist, 'assets'))
  fs.writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log(1)')
  site = buildSite(app, dist)
})

describe('site de production', () => {
  it('sert le front pour une adresse Vue', async () => {
    const res = await request(site).get('/a-suivre')
    expect(res.status).toBe(200)
    expect(res.text).toContain('NEVERMISS-FRONT')
  })

  it('sert les fichiers construits', async () => {
    const res = await request(site).get('/assets/app.js')
    expect(res.status).toBe(200)
    expect(res.text).toBe('console.log(1)')
  })

  it("monte l'API sous /api", async () => {
    const res = await request(site).get('/api/me/watching')
    expect(res.status).toBe(401)
    expect(res.body.error).toBeDefined()
  })

  it('une adresse inconnue sous /api reste une 404 JSON', async () => {
    const res = await request(site).get('/api/nope')
    expect(res.status).toBe(404)
    expect(res.body.error).toBeDefined()
    expect(res.text).not.toContain('NEVERMISS-FRONT')
  })
})
