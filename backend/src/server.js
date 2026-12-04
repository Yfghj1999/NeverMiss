// Point d'entrée de l'API (npm start, npm run dev, PM2 en production).
// Les tests n'importent jamais ce fichier : ils utilisent app.js, sans ouvrir de port.
import { app } from './app.js';
import { PORT } from './config.js';

app.listen(PORT, () => {
    console.log(`Serveur démarré sur http://localhost:${PORT}`);
});
