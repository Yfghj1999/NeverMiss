// Configuration PM2 de l'API SeenFlix en production
const path = require('path')

const APP_DIR = path.resolve(__dirname, '..')

module.exports = {
  apps: [
    {
      name: 'seenflix-api',
      cwd: path.join(APP_DIR, 'backend'),
      script: 'src/server.js',
      // Node charge le .env AVANT d'évaluer les imports : DATABASE_URL est donc
      // déjà défini quand database.js est importé.
      node_args: `--env-file=${path.join(APP_DIR, '.env')}`,
      instances: 1, // SQLite : une seule instance (sinon erreurs "database is locked")
      exec_mode: 'fork',
      max_memory_restart: '300M',
      time: true, // horodatage dans les logs (pm2 logs seenflix-api)
    },
  ],
}