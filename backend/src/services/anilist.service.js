// Accès à l'API GraphQL d'AniList (gratuite, sans clé) : la source de référence pour les anime.
// Renvoie { success: true, show } au format commun des séries, ou { success: false, reason, msg }
// (reason = 'not_found' | 'upstream'). Une panne réseau est levée.
// Sur AniList, chaque saison d'un anime est une œuvre à part : season vaut donc toujours null.

const ANILIST_URL = 'https://graphql.anilist.co';

// Champs d'une fiche, partagés par la requête d'une œuvre et celle par paquets (même format)
const MEDIA_FIELDS = `
    id idMal
    title { romaji english }
    coverImage { large }
    status episodes
    nextAiringEpisode { episode airingAt }
    relations { edges { relationType node { id type title { romaji english } coverImage { large } format status startDate { year } } } }`;

const QUERY = `
query ($id: Int) {
  Media(id: $id, type: ANIME) {${MEDIA_FIELDS}
  }
}`;

// Vérification de nuit : jusqu'à 50 œuvres en une requête (limite AniList : 30 requêtes/min)
const BATCH_QUERY = `
query ($ids: [Int]) {
  Page(perPage: 50) {
    media(id_in: $ids, type: ANIME) {${MEDIA_FIELDS}
    }
  }
}`;
export const BATCH_SIZE = 50;

const STATUS = {
    NOT_YET_RELEASED: 'upcoming',
    RELEASING: 'airing',
    FINISHED: 'finished',
    CANCELLED: 'finished',
    HIATUS: 'paused',
};

// Dernier épisode sorti : AniList ne le donne pas, on le déduit du prochain ou du total
function lastEpisodeOf(m) {
    if (m.nextAiringEpisode) {
        const last = m.nextAiringEpisode.episode - 1;
        return last >= 1 ? { season: null, number: last } : null;
    }
    if (m.status === 'FINISHED' && m.episodes) return { season: null, number: m.episodes };
    return null;
}

const toShow = (m) => ({
    source: 'anilist',
    id: m.id,
    title: m.title.english ?? m.title.romaji,
    poster: m.coverImage?.large ?? null,
    status: STATUS[m.status] ?? 'unknown',
    episodes: m.episodes ?? null,
    nextEpisode: m.nextAiringEpisode
        ? {
            season: null,
            number: m.nextAiringEpisode.episode,
            airsAt: new Date(m.nextAiringEpisode.airingAt * 1000).toISOString(), // secondes → ms
        }
        : null,
    lastEpisode: lastEpisodeOf(m),
    sequels: m.relations.edges
        .filter((edge) => edge.relationType === 'SEQUEL' && edge.node.type === 'ANIME')
        .map(({ node }) => ({
            id: node.id,
            title: node.title.english ?? node.title.romaji, // comme le titre de l'œuvre
            poster: node.coverImage?.large ?? null, // affiche de la suite ajoutée la nuit
            format: node.format ?? null, // TV, TV_SHORT, ONA, MOVIE, SPECIAL, OVA... (null si pas encore connu)
            status: node.status,
            startYear: node.startDate?.year ?? null,
        })),
    externalIds: { mal: m.idMal ?? undefined },
});

export async function getAnime(anilistId) {
    const response = await fetch(ANILIST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: QUERY, variables: { id: anilistId } }),
        signal: AbortSignal.timeout(5000), // 5 s max : une source bloquée ne bloque pas la fiche
    });
    if (response.status === 404) return { success: false, reason: 'not_found', msg: 'œuvre AniList introuvable' };
    if (!response.ok) return { success: false, reason: 'upstream', msg: `AniList a répondu ${response.status}` };
    const { data } = await response.json();
    if (!data?.Media) return { success: false, reason: 'not_found', msg: 'œuvre AniList introuvable' };
    return { success: true, show: toShow(data.Media) };
}

/**
 * Plusieurs fiches AniList en une requête (vérification de nuit)
 * @param ids au plus BATCH_SIZE identifiants
 * @returns {Promise<Map<number, {success: boolean, show?, reason?, msg?}>>} une réponse par id demandé :
 *   absent de la réponse → not_found ; AniList en erreur → upstream pour tous. Une panne réseau est levée.
 */
export async function getAnimeBatch(ids) {
    if (ids.length > BATCH_SIZE) throw new Error(`getAnimeBatch : au plus ${BATCH_SIZE} ids (${ids.length} reçus)`);
    const response = await fetch(ANILIST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: BATCH_QUERY, variables: { ids } }),
        signal: AbortSignal.timeout(15000), // 50 fiches : plus long qu'une seule
    });
    if (!response.ok) {
        const failure = { success: false, reason: 'upstream', msg: `AniList a répondu ${response.status}` };
        return new Map(ids.map((id) => [id, failure]));
    }
    const { data } = await response.json();
    const found = new Map((data?.Page?.media ?? []).map((m) => [m.id, m]));
    return new Map(ids.map((id) => [id, found.has(id)
        ? { success: true, show: toShow(found.get(id)) }
        : { success: false, reason: 'not_found', msg: 'œuvre AniList introuvable' }]));
}

// ── Recherche d'anime (pour la recherche unifiée), avec cache mémoire de 10 min ──
// Renvoie { success: true, media, titles } ou { success: false, msg }.
// `titles` (id → titres anglais/romaji/japonais) sert à repérer les doublons côté TMDB.

const SEARCH_QUERY = `
query ($q: String) {
  Page(perPage: 10) {
    media(search: $q, type: ANIME, sort: SEARCH_MATCH) {
      id
      title { romaji english native }
      coverImage { large }
      startDate { year month day }
      averageScore
      description(asHtml: false)
      status
      format
    }
  }
}`;

const searchCache = new Map();
const SEARCH_TTL = 10 * 60 * 1000; // 10 min, comme la recherche TMDB

const pad = (n) => String(n).padStart(2, '0');
// 'AAAA-MM-JJ' si la date est complète, 'AAAA' si seule l'année est connue
function toReleaseDate({ year, month, day } = {}) {
    if (!year) return null;
    return month && day ? `${year}-${pad(month)}-${pad(day)}` : String(year);
}

const toSearchResult = (m) => ({
    source: 'anilist',
    id: m.id,
    type: 'anime',
    title: m.title.english ?? m.title.romaji,
    overview: (m.description ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(),
    releaseDate: toReleaseDate(m.startDate),
    rating: m.averageScore ? m.averageScore / 10 : null, // AniList note sur 100, on affiche sur 10
    poster: m.coverImage?.large ?? null,
    // la date ne suffit pas (AniList ne connaît parfois que l'année) : le statut dit si c'est sorti
    upcoming: m.status === 'NOT_YET_RELEASED',
    format: m.format ?? null, // MOVIE : un film, que la recherche préfère prendre chez TMDB
});

export async function searchAnime(q) {
    const key = q.toLowerCase();
    const hit = searchCache.get(key);
    if (hit && Date.now() - hit.time < SEARCH_TTL) return { success: true, ...hit.data };

    const response = await fetch(ANILIST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: SEARCH_QUERY, variables: { q } }),
        signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return { success: false, msg: `AniList a répondu ${response.status}` };
    const { data } = await response.json();
    const list = data?.Page?.media ?? [];
    const result = {
        media: list.map(toSearchResult),
        titles: new Map(list.map((m) => [m.id, [m.title.english, m.title.romaji, m.title.native].filter(Boolean)])),
    };
    if (searchCache.size >= 500) searchCache.delete(searchCache.keys().next().value); // la plus ancienne
    searchCache.set(key, { data: result, time: Date.now() });
    return { success: true, ...result };
}
