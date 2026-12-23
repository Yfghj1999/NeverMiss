// Mail de test, pour vérifier l'envoi et la signature avant d'écrire aux proches.
//   node backend/src/jobs/test-mail.js <adresse>
// À envoyer à soi-même et à un testeur de spam (ex. mail-tester.com) : score visé ≥ 9/10.
import '../config.js'; // en premier : charge le .env
import { sendMail } from '../services/mailer.js';

const to = process.argv[2];
if (!to) {
    console.error('Usage : node backend/src/jobs/test-mail.js <adresse>');
    process.exit(1);
}

const result = await sendMail({
    to,
    subject: 'NeverMiss — mail de test',
    text: "Ceci est un mail de test de NeverMiss.\nS'il est arrivé dans ta boîte de réception (et pas en spam), l'envoi est prêt.",
    html: "<p>Ceci est un mail de test de NeverMiss.</p><p>S'il est arrivé dans ta boîte de réception (et pas en spam), l'envoi est prêt.</p>",
});
console.log(result.success ? `Envoyé à ${to}` : `Échec : ${result.error}`);
process.exit(result.success ? 0 : 1);
