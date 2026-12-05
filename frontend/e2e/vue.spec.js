import { test, expect } from '@playwright/test'

// Test de bout en bout (navigateur réel) : npm run test:e2e
// Nécessite les navigateurs Playwright (npx playwright install) ; pas lancé par la CI.
test('affiche la page d’accueil de NeverMiss', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('NeverMiss')
})
