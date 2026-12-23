// Mail d'alertes de fin de nuit (livrable 3) : un seul mail par personne, qui regroupe
// ses événements pas encore envoyés (table Event, remplie par la vérification de nuit).
// Un événement n'est marqué envoyé que si le mail est vraiment parti : sinon il repart la nuit suivante.
import * as db from '../../database/database.js';
import { sendMail } from './mailer.js';
import { appLink, renderMail, unsubscribeHeaders, unsubscribeUrl } from './mailLayout.js';
import { parisDay } from './surveillance.service.js';

const DAY = 24 * 60 * 60 * 1000;
export const dayDiff = (fromDay, toDay) => Math.round((Date.parse(toDay) - Date.parse(fromDay)) / DAY);

const longDay = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'short' });
const hourMinute = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });

// Même mention que l'app : une date incertaine alerte quand même, mais le dit
export const CONFIDENCE = { unconfirmed: ' (date à confirmer)', conflict: " (les sources ne sont pas d'accord)" };

// « aujourd'hui à 16 h », « demain », « hier », « le jeudi 30 déc. » — calculé le jour de l'ENVOI :
// un mail parti en retard (échec la veille) ne dit jamais un « aujourd'hui » faux.
// L'heure seulement pour AniList : TMDB ne donne que le jour (lu minuit UTC, l'heure serait fausse).
export function whenLabel(airsAt, source, now) {
    const days = dayDiff(parisDay(now), parisDay(airsAt));
    const day = days === 0 ? "aujourd'hui" : days === 1 ? 'demain' : days === -1 ? 'hier' : `le ${longDay.format(new Date(airsAt))}`;
    if (source !== 'anilist') return { day, past: days < 0 };
    const [hours, minutes] = hourMinute.format(new Date(airsAt)).split(':');
    const hour = minutes === '00' ? `${Number(hours)} h` : `${Number(hours)} h ${minutes}`;
    return { day: `${day} à ${hour}`, past: new Date(airsAt) < now };
}

/**
 * Une ligne du mail, ou null si l'événement ne doit pas être envoyé
 * @param event { type, source, data }
 * @param now date de l'envoi
 * @param titles titre des œuvres de l'utilisateur, par `source:sourceId` (pour nommer l'œuvre d'une suite)
 */
export function alertLine(event, now, titles = new Map()) {
    const { type, source, data } = event;
    if (type === 'sequel') {
        // déjà dans une liste : l'événement ne sert qu'à ne jamais réajouter une suite retirée
        if (!data.added) return null;
        const from = titles.get(`${source}:${data.fromId}`);
        return from ? `${data.title}, la suite de ${from}, est dans ton À suivre` : `${data.title} (une suite) est dans ton À suivre`;
    }
    if (type === 'season') return `${data.title} a une saison ${data.season} : la série est repassée dans À suivre`;
    if (!data.airsAt) return null;
    const { day, past } = whenLabel(data.airsAt, source, now);
    const verb = past ? 'est sorti' : 'sort';
    const doubt = CONFIDENCE[data.confidence] ?? '';
    if (type === 'date_set') return `${data.title} — date fixée : ${verb} ${day}${doubt}`;
    return `${data.title} — ${verb} ${day}${doubt}`;                          // today, soon
}

const GROUPS = [
    { title: "Aujourd'hui", types: ['today'] },
    { title: 'Dans la semaine', types: ['soon'] },
    { title: 'Date fixée', types: ['date_set'] },
    { title: 'Suites et saisons', types: ['sequel', 'season'] },
];

/**
 * @param user { email, unsubscribeToken }
 * @param events événements à envoyer (ceux dont alertLine est null sont ignorés)
 * @returns {{ subject, text, html, headers, count }} count = nombre de lignes (0 = rien à envoyer)
 */
export function buildAlertMail(user, events, now, titles = new Map()) {
    // La même nuit peut noter « date fixée » ET « dans la semaine » (ou « aujourd'hui ») pour le même
    // épisode : une seule ligne, sous le titre le plus pressant.
    const dayKey = (event) => `${event.source}:${event.sourceId}:${event.ref}`;
    const urgent = new Set(events.filter((e) => e.type === 'soon' || e.type === 'today').map(dayKey));
    events = events.filter((event) => !(event.type === 'date_set' && urgent.has(dayKey(event))));
    const lines = events.map((event) => ({ event, line: alertLine(event, now, titles) })).filter((l) => l.line);
    const sections = GROUPS
        .map(({ title, types }) => ({ title, lines: lines.filter((l) => types.includes(l.event.type)).map((l) => l.line) }))
        .filter((section) => section.lines.length > 0);
    const hasToday = lines.some((l) => l.event.type === 'today');
    const subject = lines.length === 1 ? `NeverMiss — ${lines[0].line}` : `NeverMiss — ${lines.length} nouveautés`;
    const { text, html } = renderMail({
        heading: lines.length === 1 ? 'Du nouveau dans tes séries' : `${lines.length} nouveautés dans tes séries`,
        sections,
        action: { label: 'Ouvrir NeverMiss', url: appLink(hasToday ? '/en-cours' : '/a-suivre') },
        footer: [
            { label: 'Couper ces alertes', url: unsubscribeUrl(user, 'alerts') },
            { label: 'Réglages', url: appLink('/reglages') },
        ],
    });
    return { subject, text, html, headers: unsubscribeHeaders(user, 'alerts'), count: lines.length };
}

/**
 * Envoie le mail d'alertes de chaque personne qui a des événements en attente.
 * Ne lève pas pour un envoi raté : il est compté, ses événements restent en attente.
 * @returns {Promise<{ sent: number, failed: number }>}
 */
export async function sendAlerts({ now = new Date(), send = sendMail } = {}) {
    const byUser = new Map();
    for (const event of await db.getPendingEvents()) {
        if (!byUser.has(event.userId)) byUser.set(event.userId, []);
        byUser.get(event.userId).push(event);
    }

    let sent = 0;
    let failed = 0;
    for (const events of byUser.values()) {
        const { user } = events[0];
        const ids = events.map((event) => event.id);
        // alertes coupées : marqués quand même, pour ne pas garder un stock qui partirait à la réactivation
        if (!user.alertsEnabled) {
            await db.markEventsSent(ids, now);
            continue;
        }
        const entries = await db.getEntriesByUserId(user.id);
        const titles = new Map(entries.map((entry) => [`${entry.source}:${entry.sourceId}`, entry.title]));
        const mail = buildAlertMail(user, events, now, titles);
        if (mail.count === 0) {                          // que des événements qui ne s'envoient pas
            await db.markEventsSent(ids, now);
            continue;
        }
        let result;
        try {
            result = await send({ to: user.email, subject: mail.subject, text: mail.text, html: mail.html, headers: mail.headers });
        } catch (error) {
            result = { success: false, error: error.message };
        }
        if (result.success) {
            await db.markEventsSent(ids, now);
            sent += 1;
        } else {
            console.error(`Mail d'alertes non envoyé (compte ${user.id}) : ${result.error}`);
            failed += 1;
        }
    }
    return { sent, failed };
}
