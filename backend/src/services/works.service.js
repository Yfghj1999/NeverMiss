import * as db from '../../database/database.js';
import { getAnime } from './anilist.service.js';
import { getTvShow } from './tmdb.service.js';
import { getShowByImdb } from './tvmaze.service.js';
import { findTmdbForAnilist, findAnilistForTmdb } from './mapping.service.js';
import { mergeShow } from './merge.service.js';

// Fiche d'une œuvre vérifiée sur deux sources :
//   anime (source 'anilist') : référence AniList, vérification TMDB (via la liste de correspondance)
//   série (source 'tmdb')    : référence TMDB, vérification TVmaze (via l'id IMDb)
// Renvoie { success: true, work } ou { success: false, reason: 'not_found' | 'upstream', msg }.
//
// Cache en base de 6 h (limite AniList : 30 requêtes/min). Si la référence ne répond pas,
// on renvoie la dernière fiche connue, même périmée, marquée stale: true.
// La vérification est un bonus : si elle échoue, la fiche est renvoyée sans elle.

const CACHE_TTL = 6 * 60 * 60 * 1000; // 6 h en ms

// La vérification ne doit jamais faire échouer la fiche
async function tryCheck(fetchCheck) {
    try {
        const result = await fetchCheck();
        return result.success ? result.show : null;
    } catch (err) {
        console.warn(`Vérification impossible : ${err.message}`);
        return null;
    }
}

// ref : fiche AniList déjà récupérée (par paquet, la nuit) ; sinon on la demande
async function buildAnime(anilistId, prefetched) {
    const ref = prefetched ?? await getAnime(anilistId);
    if (!ref.success) return ref;
    const mapping = await findTmdbForAnilist(anilistId);
    const check = mapping ? await tryCheck(() => getTvShow(mapping.tmdbId)) : null;
    return { success: true, work: mergeShow(ref.show, check, mapping) };
}

async function buildSeries(tmdbId) {
    const ref = await getTvShow(tmdbId);
    if (!ref.success) return ref;
    const imdb = ref.show.externalIds.imdb;
    const check = imdb ? await tryCheck(() => getShowByImdb(imdb)) : null;
    const work = mergeShow(ref.show, check, null);
    // Une fiche TMDB d'anime : on indique ses saisons AniList (la vraie référence pour un anime)
    const anilistIds = await findAnilistForTmdb(tmdbId);
    if (anilistIds.length > 0) work.anilistIds = anilistIds;
    return { success: true, work };
}

export async function getWork(source, id) {
    const cached = await db.getCachedWork(source, id);
    if (cached && Date.now() - cached.fetchedAt.getTime() < CACHE_TTL) {
        return { success: true, work: cached.data };
    }

    let result;
    try {
        result = source === 'anilist' ? await buildAnime(id) : await buildSeries(id);
    } catch (err) {
        if (!cached) throw err; // panne réseau sans copie : le middleware d'erreur répond 500
        console.warn(`Source injoignable, fiche en cache renvoyée : ${err.message}`);
        return { success: true, work: { ...cached.data, stale: true } };
    }

    if (result.success) {
        await db.saveCachedWork(source, id, result.work);
        return result;
    }
    if (result.reason === 'upstream' && cached) {
        return { success: true, work: { ...cached.data, stale: true } };
    }
    return result;
}

/**
 * Vérification de nuit : fiche reconstruite en ignorant le cache, puis mise en cache.
 * Ne lève jamais : une panne (réseau ou source) est renvoyée comme un échec, pour que la nuit
 * continue avec les autres œuvres.
 * @param source 'anilist' | 'tmdb'
 * @param id
 * @param anilistRef résultat de getAnimeBatch pour cet anime (évite un appel AniList de plus)
 * @returns {Promise<{success: true, work} | {success: false, reason: string, msg: string}>}
 */
export async function refreshWork(source, id, { anilistRef } = {}) {
    try {
        const result = source === 'anilist' ? await buildAnime(id, anilistRef) : await buildSeries(id);
        if (result.success) await db.saveCachedWork(source, id, result.work);
        return result;
    } catch (err) {
        return { success: false, reason: 'upstream', msg: err.message };
    }
}
