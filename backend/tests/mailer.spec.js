import { describe, expect, it } from 'vitest'
import { transportOptions } from '../src/services/mailer.js'

// Réglages du serveur d'envoi : une panne silencieuse du SMTP ne doit pas bloquer la nuit des heures
describe("Serveur d'envoi", () => {
  it('gives up on a silent SMTP server after a few seconds', () => {
    const options = transportOptions({ SMTP_HOST: 'smtp.example.org' })
    expect(options.connectionTimeout).toBeLessThanOrEqual(30_000)
    expect(options.greetingTimeout).toBeLessThanOrEqual(30_000)
    expect(options.socketTimeout).toBeLessThanOrEqual(60_000)
  })

  it('port 465 uses direct TLS, 587 STARTTLS', () => {
    expect(transportOptions({ SMTP_HOST: 'h', SMTP_PORT: '465' }).secure).toBe(true)
    expect(transportOptions({ SMTP_HOST: 'h', SMTP_PORT: '587' }).secure).toBe(false)
  })
})
