// Accès à l'API GraphQL d'AniList (gratuite, sans clé) : la source de référence pour les anime.
// Renvoie { success: true, show } au format commun des séries, ou { success: false, reason, msg }
// (reason = 'not_found' | 'upstream'). Une panne réseau est levée.
// Sur AniList, chaque saison d'un anime est une œuvre à part : season vaut donc toujours null.

const ANILIST_URL = 'https://graphql.anilist.co';

const QUERY = `
query ($id: Int) {
  Media(id: $id, type: ANIME) {
    id idMal
    title { romaji english }
    coverImage { large }
    status episodes
    nextAiringEpisode { episode airingAt }
    relations { edges { relationType node { id type title { romaji } status startDate { year } } } }
  }
}`;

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
            title: node.title.romaji,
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
