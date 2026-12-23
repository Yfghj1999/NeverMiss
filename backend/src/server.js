// Point d'entrée (npm start, npm run dev ; en production, commande du site alwaysdata).
// Les tests n'importent jamais ce fichier : ils utilisent app.js, sans ouvrir de port.
import { app } from './app.js';
import { buildSite } from './site.js';
import { watchRestartFile } from './restart.js';
import { PORT, HOST, DIST_DIR, RESTART_FILE } from './config.js';

// En production, un seul site sert l'API sous /api et le front construit (site.js).
// En local, l'API seule : c'est le serveur Vite qui sert le front et redirige /api ici.
const production = process.env.NODE_ENV === 'production';
const site = production ? buildSite(app, DIST_DIR) : app;

const server = site.listen(PORT, HOST, () => {
    console.log(`Serveur démarré sur le port ${PORT}`);
});

// Après un déploiement (deploy.sh touche RESTART_FILE) : on finit les requêtes en cours puis on
// s'arrête ; alwaysdata relance le site, avec le nouveau code, à la requête suivante.
if (production) {
    watchRestartFile(RESTART_FILE, () => {
        console.log('Nouvelle version déployée : arrêt pour redémarrage');
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 5000).unref(); // au plus 5 s si une connexion traîne
    });
}
