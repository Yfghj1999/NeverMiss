import * as db from '../../database/database.js';
import { getAnimeBatch, BATCH_SIZE } from './anilist.service.js';
import { refreshWork } from './works.service.js';

// Vérification de nuit : ce qui a changé depuis la veille, pour chaque utilisateur.
// detectEvents est pure (ni réseau, ni base) : facile à tester ; applyEvents enregistre et agit.
//
//   sequel   : suite d'un anime Déjà vu → ajoutée à À suivre (si pas déjà dans les listes)
//   season   : nouvelle saison TMDB d'une série Déjà vu → la série repasse en À suivre
//   date_set : le prochain épisode d'une œuvre À suivre vient d'être daté
//   soon     : il sort dans 1 à 7 jours (« J-7 »)
//   today    : il sort aujourd'hui (jour J)
// Les jours sont comptés à l'heure de Paris.

const DAY = 24 * 60 * 60 * 1000;
const parisFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }); // en-CA → AAAA-MM-JJ

/**
 * Jour à Paris d'une date
 * @param date Date ou chaîne ISO
 * @returns {string} 'AAAA-MM-JJ'
 */
export function parisDay(date) {
    return parisFormat.format(new Date(date));
}

const daysBetween = (fromDay, toDay) => (Date.parse(toDay) - Date.parse(fromDay)) / DAY;

/**
 * Ce qu'on garde d'une fiche d'une nuit à l'autre
 * @param work fiche fusionnée
 * @returns {{seasons: number[], nextAirsAt: string|null}}
 */
export function snapshotOf(work) {
    return {
        seasons: work.seasons?.map((season) => season.number) ?? [],
        nextAirsAt: work.nextEpisode?.value?.airsAt ?? null,
    };
}

const workKey = (source, id) => `${source}:${id}`;

// Formats AniList qui ne sont pas des séries : pas d'ajout automatique (choix d'Edouard, 23/12).
// Un format pas encore connu (suite tout juste annoncée) compte comme une série.
const NOT_A_SERIES = new Set(['MOVIE', 'SPECIAL', 'OVA', 'MUSIC']);

// Suite(s) d'un anime Déjà vu. L'événement est noté même si la suite est déjà dans les listes
// (added: false) : s'il la retire plus tard, elle ne sera pas réajoutée.
function sequelEvents(entry, work, listed) {
    const series = (work.sequels ?? []).filter((sequel) => !NOT_A_SERIES.has(sequel.format));
    return series.map((sequel) => {
        const added = !listed.has(`${entry.userId}:anilist:anime:${sequel.id}`);
        return {
            userId: entry.userId,
            type: 'sequel',
            source: 'anilist',
            sourceId: sequel.id,
            ref: '',
            data: { title: sequel.title, fromId: entry.sourceId, added },
            action: added
                ? {
                    kind: 'add',
                    entry: {
                        source: 'anilist', sourceId: sequel.id, type: 'anime', title: sequel.title,
                        poster: sequel.poster ?? null, status: 'waiting', progressEpisode: 0,
                    },
                }
                : null,
        };
    });
}

// Nouvelle(s) saison(s) d'une série Déjà vu : une par numéro plus grand que tous ceux de la photo
// (une saison renumérotée ou fusionnée par TMDB n'est pas « nouvelle »). Un seul déplacement, à la
// fin de la saison d'avant la première nouvelle (elle passera en En cours d'elle-même à la sortie).
// Pas de photo, ou photo sans saison (première nuit, œuvre nouvelle, nuit où TMDB n'a renvoyé
// aucune saison) : rien, ce n'est qu'un point de départ.
function seasonEvents(entry, work, snapshot) {
    if (!snapshot || snapshot.seasons.length === 0) return [];
    const lastKnown = Math.max(...snapshot.seasons);
    const added = (work.seasons ?? []).map((season) => season.number).filter((n) => n > lastKnown).sort((a, b) => a - b);
    return added.map((number, index) => {
        let action = null;
        if (index === 0) {
            const previousSize = work.seasons.find((season) => season.number === number - 1)?.episodes;
            const changes = previousSize === undefined
                ? { status: 'waiting', progressSeason: number, progressEpisode: 0 }
                : { status: 'waiting', progressSeason: number - 1, progressEpisode: previousSize };
            action = { kind: 'update', entryId: entry.id, changes };
        }
        return {
            userId: entry.userId, type: 'season', source: entry.source, sourceId: entry.sourceId,
            ref: String(number), data: { title: work.title, season: number }, action,
        };
    });
}

// Date du prochain épisode d'une œuvre À suivre : vient d'être fixée, dans 1 à 7 jours, aujourd'hui.
// La confiance est gardée : une date « à confirmer » alerte aussi, avec la mention (spec §5).
function dateEvents(entry, work, snapshot, now) {
    const airsAt = work.nextEpisode?.value?.airsAt;
    if (!airsAt) return [];
    const day = parisDay(airsAt);
    const event = (type) => ({
        userId: entry.userId, type, source: entry.source, sourceId: entry.sourceId, ref: day,
        data: {
            title: work.title, airsAt, confidence: work.nextEpisode.confidence,
            season: work.nextEpisode.value.season ?? null, number: work.nextEpisode.value.number ?? null,
        },
        action: null,
    });
    const events = [];
    if (snapshot && snapshot.nextAirsAt === null) events.push(event('date_set'));
    const days = daysBetween(parisDay(now), day);
    if (days === 0) events.push(event('today'));
    else if (days >= 1 && days <= 7) events.push(event('soon'));
    return events;
}

/**
 * Événements de la nuit, avec l'action à faire sur les listes
 * @param entries entrées de tous les utilisateurs, lues AVANT les passages en En cours
 * @param works Map 'source:id' → fiche, seulement les œuvres rafraîchies avec succès
 *   (une œuvre en panne ne génère aucun événement)
 * @param snapshots Map 'source:id' → photo de la veille
 * @param now
 * @returns {{userId, type, source, sourceId, ref, data, action}[]}
 *   action : { kind: 'add', entry } | { kind: 'update', entryId, changes } | null
 */
export function detectEvents({ entries, works, snapshots, now }) {
    const listed = new Set(entries.map((e) => `${e.userId}:${e.source}:${e.type}:${e.sourceId}`));
    return entries.flatMap((entry) => {
        const key = workKey(entry.source, entry.sourceId);
        const work = works.get(key);
        if (!work) return [];
        const snapshot = snapshots.get(key);
        if (entry.status === 'watched' && entry.type === 'anime') return sequelEvents(entry, work, listed);
        if (entry.status === 'watched' && entry.type === 'tv') return seasonEvents(entry, work, snapshot);
        if (entry.status === 'waiting') return dateEvents(entry, work, snapshot, now);
        return []; // En cours : l'onglet propose déjà la suite en fin d'œuvre (étape 6)
    });
}

/**
 * Enregistre les événements et fait leurs actions. Un événement déjà enregistré (nuit relancée,
 * suite déjà ajoutée une fois) est ignoré avec son action : rien n'est jamais fait deux fois.
 * @param planned résultat de detectEvents
 * @returns {Promise<number>} nombre d'événements nouveaux
 */
export async function applyEvents(planned) {
    let created = 0;
    for (const { action, ...event } of planned) {
        if (!(await db.recordEvent(event))) continue;
        created++;
        try {
            if (action?.kind === 'add') await db.createEntry(event.userId, action.entry);
            if (action?.kind === 'update') await db.updateEntry(event.userId, action.entryId, action.changes);
        } catch (err) {
            if (err.code !== 'P2002') throw err; // entrée ajoutée entre-temps : rien à faire
        }
    }
    return created;
}

const ANILIST_PAUSE = 2500; // entre deux paquets AniList : au plus 24 requêtes/min (limite 30)
const SERIES_PAUSE = 1100;  // entre deux séries : 2 appels TVmaze chacune → au plus 20 / 11 s (limite ~20 / 10 s)

/**
 * Rafraîchit toutes les œuvres suivies, en ignorant le cache et en respectant les limites des API.
 * Une œuvre en panne est comptée dans failed et absente de works : elle ne générera aucun événement.
 * @param works résultat de getFollowedWorks
 * @param wait attente en ms (remplacée dans les tests)
 * @returns {Promise<{works: Map<string, object>, failed: number}>}
 */
export async function refreshAll(works, { wait }) {
    const refreshed = new Map();
    let failed = 0;
    const keep = (source, id, result) => {
        if (result.success) refreshed.set(workKey(source, id), result.work);
        else failed++;
    };

    const animeIds = works.filter((w) => w.source === 'anilist').map((w) => w.sourceId);
    for (let i = 0; i < animeIds.length; i += BATCH_SIZE) {
        if (i > 0) await wait(ANILIST_PAUSE);
        const ids = animeIds.slice(i, i + BATCH_SIZE);
        let batch;
        try {
            batch = await getAnimeBatch(ids);
        } catch (err) {
            console.warn(`Paquet AniList en panne : ${err.message}`);
            failed += ids.length;
            continue;
        }
        for (const id of ids) {
            const ref = batch.get(id);
            keep('anilist', id, ref.success ? await refreshWork('anilist', id, { anilistRef: ref }) : ref);
        }
    }

    const seriesIds = works.filter((w) => w.source === 'tmdb').map((w) => w.sourceId);
    for (const [index, id] of seriesIds.entries()) {
        if (index > 0) await wait(SERIES_PAUSE);
        keep('tmdb', id, await refreshWork('tmdb', id));
    }
    return { works: refreshed, failed };
}
