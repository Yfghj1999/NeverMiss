// Récap hebdo : lancé le lundi à 8 h par une tâche planifiée alwaysdata.
//   node backend/src/jobs/recap.js
// Lit les fiches en cache rafraîchies par la vérification de nuit (4 h) : pas de rafale d'appels AniList.
import '../config.js'; // en premier : charge le .env
import { runRecap } from '../services/recap.service.js';

// Lancé directement : journal dans les logs de la tâche alwaysdata, puis process.exit
// (sinon la connexion à la base garderait le processus en vie).
if (import.meta.main) {
    try {
        const r = await runRecap();
        console.log(`Récap : ${r.sent} envoyé(s), ${r.failed} en échec, ${r.skipped} sans contenu`);
        process.exit(0);
    } catch (error) {
        console.error('Récap interrompu :', error);
        process.exit(1);
    }
}
