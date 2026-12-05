import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

process.env.DATABASE_URL = `file:${fileURLToPath(new URL('./tests/nevermiss-test.db', import.meta.url))}`
const databaseSource = fileURLToPath(new URL('./database/database.js', import.meta.url))

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.js'],
    environment: 'node',
    fileParallelism: false,
    // Cache disque des modules transformés désactivé : suspecté dans une erreur intermittente
    // « Cannot read properties of undefined (reading 'config') » sur tous les fichiers de test
    // (une fois réglée en vidant node_modules/.vitest-cache, mais revue depuis : cause non prouvée,
    // relancer suffit). Coût : démarrage un peu plus lent.
    fsModuleCache: false,
    globalSetup: ['./tests/global-setup.js'],
    server: {
      deps: {
        inline: [databaseSource],
      },
    },
    coverage: {
      provider: 'v8',                       // valeur par défaut, écrite pour être explicite
      allowExternal: true,
      include: ['src/**/*.js', databaseSource],
      exclude: ['tests/**', 'src/server.js'],  // server.js ne fait qu'ouvrir le port : jamais importé par les tests
      reporter: ['text', 'html', 'json-summary'],   // text = logs, html = rapport, json-summary = résumé CI
      thresholds: {                         // sous 50 %, la commande échoue → la CI passe en rouge
        lines: 50,
        statements: 50,
        functions: 50,
        branches: 50,
      },
    },
  },
})
