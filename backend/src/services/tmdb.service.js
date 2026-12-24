// Accès à l'API externe TMDB, avec un cache en mémoire de 10 minutes.
// Renvoie { success: true, media, raw } ou { success: false, msg } si TMDB répond une erreur ;
// raw ('type:id' → genres, langue, titre original) sert à repérer les anime en double avec AniList ;
// une panne réseau est levée et arrive au middleware d'erreur centralisé.

import { parisDay } from './parisDay.js';

// cache en RAM
const cache = new Map();
const TTL = 10 * 60 * 1000; // 10m * 60s * 1000ms

const IMG_BASE = 'https://image.tmdb.org/t/p/w500';
const toMedia = (m) => ({
    source: 'tmdb',
    id: m.id,
    type: m.media_type,
    title: m.title ?? m.name,
    overview: m.overview,
    releaseDate: m.release_date ?? m.first_air_date,
    rating: m.vote_average,
    poster: m.poster_path ? IMG_BASE + m.poster_path : null,
});

export async function searchMedia(q) {
    const start = performance.now();
    const key = q.toLowerCase();
    const hit = cache.get(key);
    if (hit && (Date.now() - hit.time) < TTL) {
        console.log(`Temps de réponse avec cache : ${performance.now() - start} ms`);
        return {success: true, ...hit.data};
    }
    const params = new URLSearchParams({ query: q, language: 'fr-FR' });
    const TMDBres = await fetch(`https://api.themoviedb.org/3/search/multi?${params}`, {
        headers: {Authorization: `Bearer ${process.env.API_READ_ACCESS_TOKEN}`}
    });

    if (!TMDBres.ok) return {success: false, msg: `TMDB a répondu ${TMDBres.status}`};
    const data = await TMDBres.json();
    const works = data.results.filter((m) => m.media_type === 'movie' || m.media_type === 'tv');
    const media = works.map(toMedia);
    const raw = new Map(works.map((m) => [`${m.media_type}:${m.id}`, { // film et série peuvent avoir le même numéro
        genreIds: m.genre_ids ?? [],
        originalLanguage: m.original_language,
        originalTitle: m.original_title ?? m.original_name,
    }]));
    if (cache.size >= 500) cache.delete(cache.keys().next().value); // supprime la plus ancienne
    cache.delete(key);
    cache.set(key, {data: {media, raw}, time: Date.now()});
    console.log(`Temps de réponse sans cache : ${performance.now() - start} ms`);
    return {success: true, media, raw};
}

// ── Fiche d'une série TMDB, au format commun des séries (voir anilist.service.js) ──
// Renvoie { success: true, show } ou { success: false, reason: 'not_found' | 'upstream', msg }.

const TV_STATUS = {
    'Returning Series': 'airing',
    'Planned': 'upcoming',
    'In Production': 'upcoming',
    'Pilot': 'upcoming',
    'Ended': 'finished',
    'Canceled': 'finished',
};

// Épisode TMDB → { season, number, ... } ; la date TMDB n'a pas d'heure (minuit UTC)
const toEpisode = (e) => ({ season: e.season_number, number: e.episode_number });
// Date absente ou vide (épisode pas encore daté) → null plutôt qu'une date invalide ou 1970
const toIsoDate = (date) => (date ? new Date(date).toISOString() : null);
const TIMEOUT = 5000; // une source qui ne répond pas ne bloque pas la fiche plus de 5 s

export async function getTvShow(tmdbId) {
    const params = new URLSearchParams({ language: 'fr-FR', append_to_response: 'external_ids' });
    const res = await fetch(`https://api.themoviedb.org/3/tv/${tmdbId}?${params}`, {
        headers: {Authorization: `Bearer ${process.env.API_READ_ACCESS_TOKEN}`},
        signal: AbortSignal.timeout(TIMEOUT),
    });
    if (res.status === 404) return { success: false, reason: 'not_found', msg: 'série TMDB introuvable' };
    if (!res.ok) return { success: false, reason: 'upstream', msg: `TMDB a répondu ${res.status}` };
    const s = await res.json();
    const next = s.next_episode_to_air;
    const last = s.last_episode_to_air;
    return {
        success: true,
        show: {
            source: 'tmdb',
            id: s.id,
            title: s.name,
            poster: s.poster_path ? IMG_BASE + s.poster_path : null,
            status: TV_STATUS[s.status] ?? 'unknown',
            episodes: s.number_of_episodes ?? null,
            // pas de résumé pour l'épisode à venir : pas de spoiler
            nextEpisode: next ? { ...toEpisode(next), airsAt: toIsoDate(next.air_date) } : null,
            lastEpisode: last ? { ...toEpisode(last), overview: last.overview } : null,
            // taille de chaque saison (la saison 0 = épisodes spéciaux, ignorée) : sert à passer
            // d'une saison à la suivante dans l'onglet En cours
            seasons: (s.seasons ?? [])
                .filter((season) => season.season_number > 0)
                .map((season) => ({
                    number: season.season_number,
                    episodes: season.episode_count,
                    airDate: season.air_date || null, // début de la saison (rattrapage à l'ajout)
                })),
            sequels: [],
            externalIds: { imdb: s.external_ids?.imdb_id ?? undefined },
        },
    };
}

// ── Un épisode de série TMDB (titre et résumé), dans une langue ──
// Renvoie { success: true, episode: { title, overview } } (overview: null si vide)
// ou { success: false, reason: 'not_found' | 'upstream', msg }.
export async function getEpisode(tmdbId, season, number, language) {
    const params = new URLSearchParams({ language });
    const res = await fetch(`https://api.themoviedb.org/3/tv/${tmdbId}/season/${season}/episode/${number}?${params}`, {
        headers: {Authorization: `Bearer ${process.env.API_READ_ACCESS_TOKEN}`},
        signal: AbortSignal.timeout(TIMEOUT),
    });
    if (res.status === 404) return { success: false, reason: 'not_found', msg: 'épisode TMDB introuvable' };
    if (!res.ok) return { success: false, reason: 'upstream', msg: `TMDB a répondu ${res.status}` };
    const e = await res.json();
    // TMDB renvoie '' quand l'épisode n'a pas de résumé dans cette langue
    return { success: true, episode: { title: e.name || null, overview: e.overview || null } };
}

// ── Fiche d'un film TMDB, au format des fiches de séries ──
// Ce qui compte : la sortie au CINÉMA en France (choix d'Edouard, 24/12). Elle tient lieu de
// « prochain épisode » : la surveillance de nuit et les mails la traitent comme une date d'épisode.

const THEATRICAL = new Set([2, 3]); // 2 = sortie limitée, 3 = sortie en salles

/**
 * Date de sortie au cinéma en France : la plus ancienne des sorties FR de type 2 ou 3
 * @param releaseDates champ release_dates de TMDB ({ results: [{ iso_3166_1, release_dates }] })
 * @returns {string|null} 'AAAA-MM-JJ'
 */
export function frenchReleaseDate(releaseDates) {
    const fr = releaseDates?.results?.find((c) => c.iso_3166_1 === 'FR');
    const days = (fr?.release_dates ?? [])
        .filter((d) => THEATRICAL.has(d.type) && d.release_date)
        .map((d) => d.release_date.slice(0, 10))
        .sort();
    return days[0] ?? null;
}

const tmdbGet = (path, params) => fetch(`https://api.themoviedb.org/3${path}?${new URLSearchParams(params)}`, {
    headers: {Authorization: `Bearer ${process.env.API_READ_ACCESS_TOKEN}`},
    signal: AbortSignal.timeout(TIMEOUT),
});

/**
 * Fiche d'un film. Source interne 'tmdb-movie' : TMDB numérote films et séries séparément,
 * un film et une série peuvent avoir le même numéro (cache, photos de la nuit, événements).
 * @param tmdbId
 * @param now pour dire si le film est déjà sorti en France
 * @returns {Promise<{success: true, work} | {success: false, reason: 'not_found'|'upstream', msg}>}
 */
export async function getMovie(tmdbId, now = new Date()) {
    const res = await tmdbGet(`/movie/${tmdbId}`, { language: 'fr-FR', append_to_response: 'release_dates' });
    if (res.status === 404) return { success: false, reason: 'not_found', msg: 'film TMDB introuvable' };
    if (!res.ok) return { success: false, reason: 'upstream', msg: `TMDB a répondu ${res.status}` };
    const m = await res.json();
    const fr = frenchReleaseDate(m.release_dates);
    rememberFrDate(m.id, fr);
    return {
        success: true,
        work: {
            source: 'tmdb-movie',
            id: m.id,
            title: m.title,
            poster: m.poster_path ? IMG_BASE + m.poster_path : null,
            status: fr && fr <= parisDay(now) ? 'released' : 'upcoming',
            frReleaseDate: fr,
            releaseDate: m.release_date || null, // première sortie dans le monde
            nextEpisode: { value: fr ? { season: null, number: null, airsAt: toIsoDate(fr) } : null, confidence: 'normal' },
            lastEpisode: { value: null },
            seasons: [],
            sequels: [],
        },
    };
}

// Date française des films de la recherche : un appel par film, gardé 24 h en mémoire
const frCache = new Map();
const FR_TTL = 24 * 60 * 60 * 1000;
function rememberFrDate(id, fr) {
    if (frCache.size >= 2000) frCache.delete(frCache.keys().next().value);
    frCache.set(id, { fr, time: Date.now() });
}

/**
 * @param tmdbId
 * @returns {Promise<string|null|undefined>} 'AAAA-MM-JJ', null si pas de sortie cinéma en France,
 *   undefined si TMDB n'a pas répondu (on ne sait pas)
 */
export async function getFrReleaseDate(tmdbId) {
    const hit = frCache.get(tmdbId);
    if (hit && Date.now() - hit.time < FR_TTL) return hit.fr;
    try {
        const res = await tmdbGet(`/movie/${tmdbId}/release_dates`, {});
        if (!res.ok) return undefined;
        const fr = frenchReleaseDate(await res.json());
        rememberFrDate(tmdbId, fr);
        return fr;
    } catch {
        return undefined;
    }
}
