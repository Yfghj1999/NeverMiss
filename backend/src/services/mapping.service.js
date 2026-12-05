import * as db from '../../database/database.js';

// Correspondance entre les identifiants AniList et TMDB d'un même anime.
// Source : la liste communautaire Fribb/anime-lists, copiée en base et rafraîchie tous les 7 jours.
// Si le téléchargement échoue, on continue avec la copie déjà en base.

const FRIBB_URL = 'https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-full.json';
const MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 jours en ms

// Télécharge la liste et remplace la table. Ne garde que les anime reliés à une SÉRIE TMDB.
export async function refreshMappings() {
    const response = await fetch(FRIBB_URL, { signal: AbortSignal.timeout(30000) }); // 7,5 Mo : 30 s max
    if (!response.ok) return { success: false, msg: `liste Fribb : réponse ${response.status}` };
    const list = await response.json();
    const rows = list
        .filter((entry) => entry.anilist_id && entry.themoviedb_id?.tv)
        .map((entry) => ({
            anilistId: entry.anilist_id,
            tmdbId: entry.themoviedb_id.tv,
            tmdbSeason: entry.season?.tmdb ?? null,
            tmdbEpisodeOffset: entry.episode_offset?.tmdb ?? 0,
        }));
    await db.replaceAnimeMappings(rows);
    return { success: true, count: rows.length };
}

// Rafraîchit la table si elle est vide ou trop vieille. Un échec n'est jamais bloquant.
async function ensureFresh() {
    const updatedAt = await db.getAnimeMappingsUpdatedAt();
    if (updatedAt && Date.now() - updatedAt.getTime() < MAX_AGE) return;
    try {
        const result = await refreshMappings();
        if (!result.success) console.warn(`Correspondances non rafraîchies : ${result.msg}`);
    } catch (err) {
        console.warn(`Correspondances non rafraîchies : ${err.message}`);
    }
}

// Série TMDB d'un anime AniList (avec saison et décalage d'épisodes), ou null si inconnu
export async function findTmdbForAnilist(anilistId) {
    await ensureFresh();
    const row = await db.getAnimeMapping(anilistId);
    if (!row) return null;
    return {
        tmdbId: row.tmdbId,
        tmdbSeason: row.tmdbSeason,
        tmdbEpisodeOffset: row.tmdbEpisodeOffset,
        match: 'high', // liste maintenue à la main par la communauté
    };
}

// Œuvres AniList (une par saison) d'une série TMDB ; [] si ce n'est pas un anime connu
export async function findAnilistForTmdb(tmdbId) {
    await ensureFresh();
    return db.getAnilistIdsForTmdb(tmdbId);
}
