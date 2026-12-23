import { getEpisode } from './tmdb.service.js';
import { findTmdbForAnilist } from './mapping.service.js';

// Résumé d'un épisode, pour « Résumé du dernier épisode vu » de l'onglet En cours.
// Seul l'épisode demandé est renvoyé (le front ne demande que l'épisode vu : pas de spoiler).
//
// Source : TMDB, en français, sinon en anglais. AniList n'a pas de résumé par épisode : pour un
// anime, la liste de correspondance Fribb donne la série TMDB et le décalage d'épisodes.
// Renvoie { success: true, summary } (overview: null si aucun résumé n'existe)
// ou { success: false, reason: 'upstream', msg } si TMDB répond une erreur.

const cache = new Map();
const TTL = 24 * 60 * 60 * 1000;       // 24 h : un résumé d'épisode ne change presque jamais
const EMPTY_TTL = 60 * 60 * 1000;        // 1 h sans résumé : TMDB l'ajoute souvent après la sortie

const LANGUAGES = [['fr-FR', 'fr'], ['en-US', 'en']];

// Épisode TMDB à demander, ou null si l'anime n'a pas de correspondance TMDB.
// Inverse de toReferenceNumbering (merge.service.js) : ép. 10 de Kusuriya S3 = S1 ép. 58 TMDB.
async function tmdbEpisodeOf(source, id, season, number) {
    if (source === 'tmdb') return { tmdbId: id, season, number };
    const mapping = await findTmdbForAnilist(id);
    if (!mapping) return null;
    return {
        tmdbId: mapping.tmdbId,
        season: mapping.tmdbSeason ?? 1,
        number: number + mapping.tmdbEpisodeOffset,
    };
}

/**
 * Résumé d'un épisode
 * @param source 'anilist' | 'tmdb'
 * @param id id dans la source
 * @param season saison (série TMDB), null pour un anime
 * @param number numéro d'épisode dans la numérotation de la source
 */
export async function getEpisodeSummary(source, id, season, number) {
    const key = `${source}-${id}-${season}-${number}`;
    const hit = cache.get(key);
    const ttl = hit?.summary.overview ? TTL : EMPTY_TTL;
    if (hit && Date.now() - hit.time < ttl) return { success: true, summary: hit.summary };

    const summary = { season: source === 'tmdb' ? season : null, number, title: null, overview: null, language: null };
    const target = await tmdbEpisodeOf(source, id, season, number);

    if (target) {
        for (const [language, code] of LANGUAGES) {
            const result = await getEpisode(target.tmdbId, target.season, target.number, language);
            if (!result.success) {
                if (result.reason === 'not_found') break; // épisode inconnu de TMDB : pas de résumé
                return result;                           // erreur TMDB : rien en cache, on réessaiera
            }
            summary.title ??= result.episode.title;      // titre français gardé même si le résumé est anglais
            if (result.episode.overview) {
                summary.overview = result.episode.overview;
                summary.language = code;
                break;
            }
        }
    }

    if (cache.size >= 500) cache.delete(cache.keys().next().value); // supprime le plus ancien
    cache.set(key, { summary, time: Date.now() });
    return { success: true, summary };
}
