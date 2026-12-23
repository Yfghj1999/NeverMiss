// Point d'entrée (npm start, npm run dev ; en production, commande du site alwaysdata).
// Les tests n'importent jamais ce fichier : ils utilisent app.js, sans ouvrir de port.
import { app } from './app.js';
import { buildSite } from './site.js';
import { PORT, HOST, DIST_DIR } from './config.js';

// En production, un seul site sert l'API sous /api et le front construit (site.js).
// En local, l'API seule : c'est le serveur Vite qui sert le front et redirige /api ici.
const site = process.env.NODE_ENV === 'production' ? buildSite(app, DIST_DIR) : app;

site.listen(PORT, HOST, () => {
    console.log(`Serveur démarré sur le port ${PORT}`);
});
