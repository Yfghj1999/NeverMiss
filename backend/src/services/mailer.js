// Envoi des mails (alertes, récap) par SMTP, avec nodemailer.
// Tout se règle dans le .env : hôte, port, expéditeur, signature DKIM. Changer de service d'envoi
// (Brevo…) ne demande donc aucun changement de code.
// Les variables sont lues au moment de l'envoi (comme les secrets JWT) : les tests les remplacent.
import nodemailer from 'nodemailer';

// « NeverMiss <alertes@notif.emaigne.fr> » → « alertes@notif.emaigne.fr »
const addressOf = (from) => from.match(/<([^>]+)>/)?.[1] ?? from;

export function transportOptions(env) {
    const port = Number(env.SMTP_PORT ?? 587);
    const options = {
        host: env.SMTP_HOST,
        port,
        secure: port === 465,          // 465 : TLS dès la connexion ; 587 : STARTTLS (chiffrement négocié)
        // un serveur muet ne doit pas bloquer la nuit (par défaut nodemailer attend jusqu'à 10 min par mail)
        connectionTimeout: 20_000,
        greetingTimeout: 20_000,
        socketTimeout: 30_000,
    };
    if (env.SMTP_USER) options.auth = { user: env.SMTP_USER, pass: env.SMTP_PASS };
    // Signature DKIM faite par nous : la clé publique est publiée chez OVH (TXT nm1._domainkey…).
    // Dans le .env la clé tient sur une ligne : ses retours à la ligne y sont écrits « \n ».
    if (env.DKIM_DOMAIN && env.DKIM_SELECTOR && env.DKIM_PRIVATE_KEY) {
        options.dkim = {
            domainName: env.DKIM_DOMAIN,
            keySelector: env.DKIM_SELECTOR,
            privateKey: env.DKIM_PRIVATE_KEY.replace(/\\n/g, '\n'),
        };
    }
    return options;
}

/**
 * Envoie un mail. Ne lève jamais : un échec est renvoyé, l'appelant décide (réessayer la nuit suivante).
 * Sans SMTP_HOST (en local, en test) : rien ne part, le mail est écrit dans la console.
 * @param {{ to: string, subject: string, text: string, html: string, headers?: object }} mail
 * @returns {Promise<{ success: true } | { success: false, error: string }>}
 */
export async function sendMail({ to, subject, text, html, headers = {} }) {
    const env = process.env;
    const from = env.MAIL_FROM ?? 'NeverMiss <alertes@notif.emaigne.fr>';
    if (!env.SMTP_HOST) {
        console.log(`[mail non envoyé : pas de SMTP_HOST] à ${to} — ${subject}\n${text}`);
        return { success: true };
    }
    try {
        const transport = nodemailer.createTransport(transportOptions(env));
        // enveloppe = expéditeur : alwaysdata l'exige, et c'est elle que SPF vérifie
        await transport.sendMail({ from, to, subject, text, html, headers, envelope: { from: addressOf(from), to } });
        return { success: true };
    } catch (error) {
        return { success: false, error: error.message };
    }
}
