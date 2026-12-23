// Récap hebdo du lundi 8 h (livrable 3) : la semaine de chaque personne en un mail.
//   Cette semaine : épisodes qui sortent dans les 7 jours et épisodes déjà sortis à voir (En cours)
//   Dernier épisode vu : son résumé (jamais celui du suivant : pas de spoiler, même règle que l'onglet)
//   Nouveautés : suites ajoutées et saisons revenues dans À suivre ces 7 derniers jours
// Rien n'est envoyé si les trois parties sont vides. Pas de reprise en cas d'échec : le suivant est lundi prochain.
import * as db from '../../database/database.js';
import { getWatching } from './watching.service.js';
import { getEpisodeSummary } from './episodes.service.js';
import { sendMail } from './mailer.js';
import { appLink, renderMail, unsubscribeHeaders, unsubscribeUrl } from './mailLayout.js';
import { alertLine, CONFIDENCE, dayDiff, whenLabel } from './alerts.service.js';
import { parisDay } from './surveillance.service.js';

const DAY = 24 * 60 * 60 * 1000;
const SUMMARY_MAX = 300;

const episodeLabel = (season, number) => (season ? `S${season} ép. ${number}` : `ép. ${number}`);
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const cut = (text) => (text.length > SUMMARY_MAX ? `${text.slice(0, SUMMARY_MAX - 1).trimEnd()}…` : text);

// Prochain épisode dans les 7 jours (jour de Paris : aujourd'hui + 6 jours), ou null.
// Le lundi suivant n'y est pas : il sera dans le récap de la semaine d'après (pas de doublon).
function upcomingThisWeek(work, now) {
    const next = work?.nextEpisode?.value;
    if (!next?.airsAt) return null;
    const days = dayDiff(parisDay(now), parisDay(next.airsAt));
    return days >= 0 && days <= 6 ? next : null;
}

/**
 * Contenu du récap d'une personne, ou null s'il n'y a rien à dire
 * @param user compte (id)
 * @param now date d'envoi
 * @param watching / summary remplaçables dans les tests (pas de réseau)
 * @returns {Promise<{ week: string[], lastSeen: string[], news: string[], episodes: number } | null>}
 */
export async function buildRecap(user, now, { watching = getWatching, summary = getEpisodeSummary } = {}) {
    const items = await watching(user.id);
    const week = [];
    const lastSeen = [];
    let episodes = 0;

    for (const { entry, work, progress } of items) {
        const next = upcomingThisWeek(work, now);
        const available = Math.max(progress?.available ?? 0, 0);
        if (!next && available === 0) continue;

        const parts = [];
        if (next) {
            const doubt = CONFIDENCE[work.nextEpisode.confidence] ?? '';
            parts.push(`${episodeLabel(next.season, next.number)}, ${whenLabel(next.airsAt, entry.source, now).day}${doubt}`);
            episodes += 1;
        }
        if (available > 0) {
            parts.push(`${plural(available, 'épisode')} dispo à voir`);
            episodes += available;
        }
        week.push(`${entry.title} — ${parts.join(' · ')}`);

        // résumé de l'épisode VU (pas du suivant) ; absent ou en panne : pas de ligne
        if (entry.progressEpisode > 0) {
            const season = entry.type === 'tv' ? entry.progressSeason ?? 1 : null;
            const result = await summary(entry.source, entry.sourceId, season, entry.progressEpisode).catch(() => null);
            const overview = result?.success ? result.summary.overview : null;
            if (overview) lastSeen.push(`${entry.title} (${episodeLabel(season, entry.progressEpisode)}) : ${cut(overview)}`);
        }
    }

    // Nouveautés : mêmes phrases que le mail d'alertes (une suite déjà dans les listes n'y est jamais)
    const entries = await db.getEntriesByUserId(user.id);
    const titles = new Map(entries.map((e) => [`${e.source}:${e.sourceId}`, e.title]));
    const news = (await db.getRecentEvents(user.id, new Date(now.getTime() - 7 * DAY)))
        .filter((event) => event.type === 'sequel' || event.type === 'season')
        .map((event) => alertLine(event, now, titles))
        .filter(Boolean);

    if (week.length === 0 && lastSeen.length === 0 && news.length === 0) return null;
    return { week, lastSeen, news, episodes };
}

/** Mail du récap à partir de son contenu */
export function buildRecapMail(user, recap) {
    const sections = [
        { title: 'Cette semaine', lines: recap.week },
        { title: 'Dernier épisode vu', lines: recap.lastSeen },
        { title: 'Nouveautés', lines: recap.news },
    ].filter((section) => section.lines.length > 0);
    const subject = `NeverMiss — ta semaine (${plural(recap.episodes, 'épisode')}, ${plural(recap.news.length, 'nouveauté')})`;
    const { text, html } = renderMail({
        heading: 'Ta semaine',
        sections,
        action: { label: 'Ouvrir NeverMiss', url: appLink('/en-cours') },
        footer: [
            { label: 'Ne plus recevoir le récap', url: unsubscribeUrl(user, 'recap') },
            { label: 'Réglages', url: appLink('/reglages') },
        ],
    });
    return { subject, text, html, headers: unsubscribeHeaders(user, 'recap') };
}

/**
 * Envoie le récap à chaque compte qui le veut.
 * @returns {Promise<{ sent: number, failed: number, skipped: number }>} skipped = rien à dire
 */
export async function runRecap({ now = new Date(), send = sendMail, ...sources } = {}) {
    let sent = 0;
    let failed = 0;
    let skipped = 0;
    for (const user of await db.getUsersForRecap()) {
        const recap = await buildRecap(user, now, sources);
        if (!recap) {
            skipped += 1;
            continue;
        }
        const mail = buildRecapMail(user, recap);
        let result;
        try {
            result = await send({ to: user.email, ...mail });
        } catch (error) {
            result = { success: false, error: error.message };
        }
        if (result.success) sent += 1;
        else {
            console.error(`Récap non envoyé (compte ${user.id}) : ${result.error}`);
            failed += 1;
        }
    }
    return { sent, failed, skipped };
}
