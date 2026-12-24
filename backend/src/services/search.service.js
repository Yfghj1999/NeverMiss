import { searchMedia, getFrReleaseDate } from './tmdb.service.js';
import { parisDay } from './parisDay.js';
import { searchAnime } from './anilist.service.js';
import { findAnilistForTmdb } from './mapping.service.js';

// Recherche unifiée : TMDB (films, séries) + AniList (anime), en parallèle.
// Un anime trouvé des deux côtés n'apparaît qu'une fois, dans sa version AniList (la référence) :
//   - sûr (high)     : la liste de correspondance relie l'id TMDB à un résultat AniList ;
//   - probable (medium) : animation japonaise + même année + même titre normalisé.
// Sauf un FILM d'animation japonais : on garde la version TMDB, la seule qui connaît sa sortie
// au cinéma en France. Sa copie AniList est retirée (même titre, ou film AniList de la même année).
// Chaque film reçoit sa date de sortie au cinéma en France (frReleaseDate) et upcoming.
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

const isJapaneseAnimation = (info) => Boolean(info) && info.genreIds.includes(ANIMATION_GENRE) && info.originalLanguage === 'ja';
// Infos brutes TMDB d'un résultat : clé type + id (un film et une série peuvent avoir le même numéro)
const infoOf = (tmdb, item) => tmdb.raw.get(`${item.type}:${item.id}`);

// Résultats AniList de même année et même titre qu'un résultat TMDB d'animation japonaise
function titleMatches(tmdbItem, info, anime, titles) {
    if (!isJapaneseAnimation(info)) return [];
    const tmdbTitles = new Set([tmdbItem.title, info.originalTitle].filter(Boolean).map(normalizeTitle));
    tmdbTitles.delete(''); // un titre vide ne relie jamais deux œuvres
    return anime.filter((a) => yearOf(a.releaseDate) === yearOf(tmdbItem.releaseDate)
        && (titles.get(a.id) ?? []).some((t) => tmdbTitles.has(normalizeTitle(t))));
}

// Copies AniList des films d'animation japonais trouvés chez TMDB : même titre ; ou, quand les
// titres diffèrent (traduction), le SEUL film AniList d'une année qui n'a qu'un film TMDB.
// Avec plusieurs films la même année, on ne devine pas : un film sans rapport resterait caché.
function animeMovieCopies(tmdb, anime, titles) {
    const movies = tmdb.media.filter((m) => m.type === 'movie' && isJapaneseAnimation(infoOf(tmdb, m)));
    const copies = new Set(movies.flatMap((m) => titleMatches(m, infoOf(tmdb, m), anime, titles)).map((a) => a.id));
    const countByYear = (list, dateOf) => list.reduce((counts, item) => counts.set(yearOf(dateOf(item)), (counts.get(yearOf(dateOf(item))) ?? 0) + 1), new Map());
    const tmdbYears = countByYear(movies, (m) => m.releaseDate);
    const aniMovies = anime.filter((a) => a.format === 'MOVIE' && !copies.has(a.id));
    const aniYears = countByYear(aniMovies, (a) => a.releaseDate);
    for (const a of aniMovies) {
        const year = yearOf(a.releaseDate);
        if (tmdbYears.get(year) === 1 && aniYears.get(year) === 1) copies.add(a.id);
    }
    return copies;
}

// À venir en France : date française future ; sans date française, sorti ailleurs il y a
// moins de 2 ans (ou pas encore) — un vieux film jamais sorti chez nous ne le sera plus.
function isUpcomingInFrance(frReleaseDate, releaseDate, now) {
    const today = parisDay(now);
    if (frReleaseDate) return frReleaseDate > today;
    const twoYearsAgo = `${Number(today.slice(0, 4)) - 2}${today.slice(4)}`;
    return !releaseDate || releaseDate > twoYearsAgo;
}

// Un appel TMDB par film (en cache 24 h) ; TMDB muet → rien d'ajouté, le front garde sa règle
function withFrenchDates(media, now) {
    return Promise.all(media.map(async (m) => {
        if (m.type !== 'movie') return m;
        const frReleaseDate = await getFrReleaseDate(m.id);
        if (frReleaseDate === undefined) return m;
        return { ...m, frReleaseDate, upcoming: isUpcomingInFrance(frReleaseDate, m.releaseDate, now) };
    }));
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

export async function searchAll(q, now = new Date()) {
    const [tmdbRes, anilistRes] = await Promise.allSettled([searchMedia(q), searchAnime(q)]);
    const tmdb = tmdbRes.status === 'fulfilled' && tmdbRes.value.success ? tmdbRes.value : null;
    const anilist = anilistRes.status === 'fulfilled' && anilistRes.value.success ? anilistRes.value : null;

    if (!tmdb && !anilist) {
        // les deux en panne : même erreur qu'avant (une panne réseau est relancée → 500)
        if (tmdbRes.status === 'rejected') throw tmdbRes.reason;
        return { success: false, msg: tmdbRes.value.msg };
    }
    if (!anilist) return { success: true, media: await withFrenchDates(tmdb.media, now) };
    if (!tmdb) return { success: true, media: anilist.media };

    const copies = animeMovieCopies(tmdb, anilist.media, anilist.titles);
    const anime = anilist.media.filter((a) => !copies.has(a.id));
    const animeIds = new Set(anime.map((a) => a.id));
    const kept = [];
    for (const item of tmdb.media) {
        const info = infoOf(tmdb, item);
        if (item.type === 'tv' && anime.length > 0) {
            const linked = await findAnilistForTmdb(item.id);
            if (linked.some((id) => animeIds.has(id))) continue; // doublon sûr
        }
        if (item.type === 'tv' && info && titleMatches(item, info, anime, anilist.titles).length > 0) continue; // doublon probable
        kept.push(item);
    }
    return { success: true, media: alternate(await withFrenchDates(kept, now), anime) };
}
