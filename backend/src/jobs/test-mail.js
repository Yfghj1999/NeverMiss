// Mail de test, pour vérifier l'envoi et la signature avant d'écrire aux proches.
//   node backend/src/jobs/test-mail.js <adresse>
// C'est un vrai mail d'alertes (même gabarit, mêmes en-têtes de désinscription) avec des exemples :
// le score d'un testeur de spam (ex. mail-tester.com, visé ≥ 9/10) vaut donc pour les vrais mails.
import '../config.js'; // en premier : charge le .env
import { sendMail } from '../services/mailer.js';
import { buildAlertMail } from '../services/alerts.service.js';

const to = process.argv[2];
if (!to) {
    console.error('Usage : node backend/src/jobs/test-mail.js <adresse>');
    process.exit(1);
}

const now = new Date();
const inHours = (hours) => new Date(now.getTime() + hours * 60 * 60 * 1000).toISOString();
// jeton d'exemple : le lien de désinscription mène à « Ce lien n'est plus valable », rien n'est coupé
const user = { email: to, unsubscribeToken: 'exemple' };
const events = [
    { type: 'today', source: 'anilist', sourceId: 1, ref: '', data: { title: 'Exemple — un anime', airsAt: inHours(3), confidence: 'confirmed' } },
    { type: 'season', source: 'tmdb', sourceId: 2, ref: '2', data: { title: 'Exemple — une série', season: 2 } },
];
const mail = buildAlertMail(user, events, now);

const result = await sendMail({ to, subject: `${mail.subject} (test)`, text: mail.text, html: mail.html, headers: mail.headers });
console.log(result.success ? `Envoyé à ${to}` : `Échec : ${result.error}`);
process.exit(result.success ? 0 : 1);
