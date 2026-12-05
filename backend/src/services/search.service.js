import { searchMedia } from './tmdb.service.js';
import { searchAnime } from './anilist.service.js';
import { findAnilistForTmdb } from './mapping.service.js';

// Recherche unifiée : TMDB (films, séries) + AniList (anime), en parallèle.
// Un anime trouvé des deux côtés n'apparaît qu'une fois, dans sa version AniList (la référence) :
//   - sûr (high)     : la liste de correspondance relie l'id TMDB à un résultat AniList ;
//   - probable (medium) : animation japonaise + même année + même titre normalisé.
// Si une source est en panne, on renvoie les résultats de l'autre.

const ANIMATION_GENRE = 16; // id du genre « Animation » chez TMDB

// « Frieren : Beyond Journey’s End! » → « frierenbeyondjourneysend »
// Les lettres de toutes les écritures sont gardées : TMDB donne le titre original en japonais
// (葬送のフリーレン), à comparer au titre japonais d'AniList.
export function normalizeTitle(title) {
    return title
        .toLowerCase()
        .normalize('NFD').replace(/[̀-ͯ]/g, '') // retire les accents
        .replace(/[^\p{L}\p{N}]/gu, '');                  // garde lettres et chiffres
}

const yearOf = (date) => date?.slice(0, 4) ?? null;

function isTitleDuplicate(tmdbItem, info, anime, titles) {
    if (!info.genreIds.includes(ANIMATION_GENRE) || info.originalLanguage !== 'ja') return false;
    const tmdbTitles = new Set([tmdbItem.title, info.originalTitle].filter(Boolean).map(normalizeTitle));
    tmdbTitles.delete(''); // un titre vide ne relie jamais deux œuvres
    return anime.some((a) => yearOf(a.releaseDate) === yearOf(tmdbItem.releaseDate)
        && (titles.get(a.id) ?? []).some((t) => tmdbTitles.has(normalizeTitle(t))));
}

// 1er TMDB, 1er AniList, 2e TMDB… chaque liste garde son ordre de pertinence
function alternate(a, b) {
    const out = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (i < a.length) out.push(a[i]);
        if (i < b.length) out.push(b[i]);
    }
    return out;
}

export async function searchAll(q) {
    const [tmdbRes, anilistRes] = await Promise.allSettled([searchMedia(q), searchAnime(q)]);
    const tmdb = tmdbRes.status === 'fulfilled' && tmdbRes.value.success ? tmdbRes.value : null;
    const anilist = anilistRes.status === 'fulfilled' && anilistRes.value.success ? anilistRes.value : null;

    if (!tmdb && !anilist) {
        // les deux en panne : même erreur qu'avant (une panne réseau est relancée → 500)
        if (tmdbRes.status === 'rejected') throw tmdbRes.reason;
        return { success: false, msg: tmdbRes.value.msg };
    }
    if (!anilist) return { success: true, media: tmdb.media };
    if (!tmdb) return { success: true, media: anilist.media };

    const animeIds = new Set(anilist.media.map((a) => a.id));
    const kept = [];
    for (const item of tmdb.media) {
        const info = tmdb.raw.get(item.id);
        if (item.type === 'tv' && anilist.media.length > 0) {
            const linked = await findAnilistForTmdb(item.id);
            if (linked.some((id) => animeIds.has(id))) continue; // doublon sûr
        }
        if (info && isTitleDuplicate(item, info, anilist.media, anilist.titles)) continue; // doublon probable
        kept.push(item);
    }
    return { success: true, media: alternate(kept, anilist.media) };
}
