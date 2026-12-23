import * as db from '../../database/database.js';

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

// Suite(s) d'un anime Déjà vu. L'événement est noté même si la suite est déjà dans les listes
// (added: false) : s'il la retire plus tard, elle ne sera pas réajoutée.
function sequelEvents(entry, work, listed) {
    return (work.sequels ?? []).map((sequel) => {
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
                        poster: null, status: 'waiting', progressEpisode: 0,
                    },
                }
                : null,
        };
    });
}

// Nouvelle(s) saison(s) d'une série Déjà vu : une par numéro absent de la photo. Un seul
// déplacement, à la fin de la saison d'avant la première nouvelle (elle passera en En cours
// d'elle-même à la sortie). Pas de photo (première nuit, œuvre nouvelle) : rien, ce n'est
// qu'un point de départ.
function seasonEvents(entry, work, snapshot) {
    if (!snapshot) return [];
    const known = new Set(snapshot.seasons);
    const added = (work.seasons ?? []).map((season) => season.number).filter((n) => !known.has(n)).sort((a, b) => a - b);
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
        data: { title: work.title, airsAt, confidence: work.nextEpisode.confidence }, action: null,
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
