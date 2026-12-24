import * as db from '../../database/database.js';
import { getWork, workSource } from './works.service.js';
import { parisDay } from './parisDay.js';

// Onglet « En cours » : pour chaque œuvre que l'utilisateur regarde, sa fiche (état des sorties)
// et sa progression calculée (épisodes à voir, épisode suivant à marquer en un clic).
// computeProgress et sortWatching sont pures (ni réseau, ni base) : faciles à tester.

// Taille d'une saison d'après la fiche TMDB, undefined si inconnue
const episodesIn = (seasons, number) => seasons?.find((s) => s.number === number)?.episodes;

// Anime : une saison AniList = une œuvre, la progression est un simple numéro d'épisode
function animeProgress(p, work) {
    const finished = work?.episodes && p >= work.episodes; // tout vu : plus de « suivant »
    const next = finished ? null : { season: null, number: p + 1 };
    if (!work) return { available: null, next };
    const last = work.lastEpisode?.value;
    if (last) return { available: Math.max(0, last.number - p), next };
    // Dernier épisode inconnu : 0 si l'anime n'a pas commencé, sinon « on ne sait pas » (null).
    // AniList ne le donne pas pour un anime en diffusion sans planning, en pause, ou terminé sans
    // nombre d'épisodes : mieux vaut garder le bouton que d'afficher « à jour » à tort (spec §5).
    return { available: work.status === 'upcoming' ? 0 : null, next };
}

// Série TMDB : saison + épisode ; au bout d'une saison, le suivant est l'ép. 1 de la saison d'après
function seriesProgress(s, p, work) {
    const seasons = work?.seasons;
    const current = episodesIn(seasons, s);
    const endOfSeason = current !== undefined && p >= current && episodesIn(seasons, s + 1) !== undefined;
    const next = endOfSeason ? { season: s + 1, number: 1 } : { season: s, number: p + 1 };
    if (!work) return { available: null, next };

    const last = work.lastEpisode?.value;
    if (!last || last.season < s || (last.season === s && last.number <= p)) return { available: 0, next };
    if (last.season === s) return { available: last.number - p, next };

    // Le dernier épisode sorti est dans une saison plus loin : il faut la taille des saisons
    // entre les deux (absente d'une fiche mise en cache avant l'étape 5 → inconnu)
    if (current === undefined) return { available: null, next };
    let available = Math.max(0, current - p);
    for (let n = s + 1; n < last.season; n++) {
        const count = episodesIn(seasons, n);
        if (count === undefined) return { available: null, next };
        available += count;
    }
    return { available: available + last.number, next };
}

/**
 * Progression d'une entrée En cours
 * @param entry { type, progressSeason, progressEpisode }
 * @param work fiche fusionnée (GET /media/:source/:id), ou null si indisponible
 * @returns {{available: number|null, next: {season: number|null, number: number}|null, finished: boolean}|null} null pour un film
 */
export function computeProgress(entry, work) {
    if (entry.type === 'movie') return null;
    const progress = entry.type === 'anime'
        ? animeProgress(entry.progressEpisode, work)
        : seriesProgress(entry.progressSeason ?? 1, entry.progressEpisode, work);
    // Terminé : l'œuvre est finie (rien à venir) et plus rien de sorti n'est à voir → l'app propose
    // de la noter. Fiche indisponible → available null → jamais « terminé » sur une info absente.
    return { ...progress, finished: work?.status === 'finished' && progress.available === 0 };
}

const hasToWatch = (item) => (item.progress?.available ?? 0) > 0;
// 0 = épisodes à voir, 1 = terminée (« Terminé — noter » : l'action attendue), 2 = à jour
const groupOf = (item) => (hasToWatch(item) ? 0 : item.progress?.finished ? 1 : 2);
const nextAirsAt = (item) => item.work?.nextEpisode?.value?.airsAt ?? null;

/**
 * Ordre de l'onglet : d'abord ce qui a des épisodes à voir (ordre reçu conservé : les plus
 * récemment modifiées d'abord), puis les œuvres terminées à noter, puis ce qui est à jour, par date du prochain épisode
 * (les œuvres sans date à la fin)
 * @param items
 * @returns {*[]} une nouvelle liste
 */
export function sortWatching(items) {
    return [...items].sort((a, b) => {
        if (groupOf(a) !== groupOf(b)) return groupOf(a) - groupOf(b);
        if (groupOf(a) < 2) return 0; // sort est stable : l'ordre reçu est gardé
        const dateA = nextAirsAt(a);
        const dateB = nextAirsAt(b);
        if (dateA === dateB) return 0;
        if (!dateA) return 1;
        if (!dateB) return -1;
        return new Date(dateA) - new Date(dateB);
    });
}

// Une fiche indisponible ne doit jamais faire échouer la liste
async function loadWork(entry) {
    try {
        const result = await getWork(workSource(entry), entry.sourceId);
        return result.success ? result.work : null;
    } catch (err) {
        console.warn(`Fiche ${entry.source} ${entry.sourceId} indisponible : ${err.message}`);
        return null;
    }
}

// A démarré : des épisodes sortis à voir ; ou un anime qui n'est plus « à venir » mais dont AniList
// ne donne pas le dernier épisode (available null avec une fiche). Sans fiche : on ne bouge rien.
// Un film : sorti au cinéma en France (jour de Paris ; la date fait foi, le statut en cache peut dater).
function hasStarted({ entry, work, progress }) {
    if (entry.type === 'movie') return Boolean(work?.frReleaseDate) && work.frReleaseDate <= parisDay(new Date());
    if (progress?.available > 0) return true;
    return entry.type === 'anime' && Boolean(work) && progress.available === null;
}

// Fiches chargées en parallèle (en cache 6 h : le plus souvent, aucun appel externe)
async function loadItems(entries) {
    return Promise.all(entries.map(async (entry) => {
        const work = await loadWork(entry);
        return { entry, work, progress: computeProgress(entry, work) };
    }));
}

/**
 * Liste À suivre d'un utilisateur, triée par date du prochain épisode.
 * Passage automatique : une entrée qui a démarré (des épisodes sortis à voir) passe en En cours,
 * en gardant sa progression ; un film sorti au cinéma en France passe dans À voir. C'est l'utilisateur qui l'avait mise à suivre : ce n'est pas un ajout.
 * Appelée aussi par getWatching : pas de tâche de nuit tant que l'app n'est pas hébergée,
 * les listes sont mises à jour quand on les ouvre.
 * @param userId
 * @returns {Promise<{entry, work, progress}[]>} les entrées encore à suivre
 */
export async function getWaiting(userId) {
    const items = await loadItems(await db.getEntriesByUserId(userId, 'waiting'));
    const started = items.filter(hasStarted);
    await Promise.all(started.map((item) => db.updateEntry(userId, item.entry.id, {
        status: item.entry.type === 'movie' ? 'wishlist' : 'watching',
    })));
    return sortWatching(items.filter((item) => !started.includes(item)));
}

/**
 * Liste En cours d'un utilisateur, triée, avec fiche et progression
 * @param userId
 * @returns {Promise<{entry, work, progress}[]>}
 */
export async function getWatching(userId) {
    await getWaiting(userId); // d'abord : ce qui vient de démarrer rejoint En cours
    return sortWatching(await loadItems(await db.getEntriesByUserId(userId, 'watching')));
}
