// Accès à l'API externe TMDB, avec un cache en mémoire de 10 minutes.
// Renvoie { success: true, media, raw } ou { success: false, msg } si TMDB répond une erreur ;
// raw (id → genres, langue, titre original) sert à repérer les anime en double avec AniList ;
// une panne réseau est levée et arrive au middleware d'erreur centralisé.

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
    const raw = new Map(works.map((m) => [m.id, {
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
