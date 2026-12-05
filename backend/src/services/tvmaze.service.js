// Accès à l'API TVmaze (gratuite, sans clé) : sert à VÉRIFIER les séries non-anime de TMDB.
// La série est retrouvée par son identifiant IMDb, que TMDB fournit (correspondance sûre).
// Renvoie { success: true, show } au format commun des séries, ou { success: false, reason, msg }.

const TVMAZE_URL = 'https://api.tvmaze.com';

const STATUS = {
    'Running': 'airing',
    'Ended': 'finished',
    'In Development': 'upcoming',
    'To Be Determined': 'paused',
};

const toEpisode = (e) => ({ season: e.season, number: e.number });
const toIsoDate = (date) => (date ? new Date(date).toISOString() : null); // TVmaze : null si pas daté
const options = () => ({ signal: AbortSignal.timeout(5000) }); // 5 s max par appel

function failure(response) {
    if (response.status === 404) return { success: false, reason: 'not_found', msg: 'série TVmaze introuvable' };
    return { success: false, reason: 'upstream', msg: `TVmaze a répondu ${response.status}` };
}

export async function getShowByImdb(imdbId) {
    // 1) id IMDb → id TVmaze
    const lookup = await fetch(`${TVMAZE_URL}/lookup/shows?imdb=${encodeURIComponent(imdbId)}`, options());
    if (!lookup.ok) return failure(lookup);
    const { id } = await lookup.json();

    // 2) fiche avec le prochain et le dernier épisode intégrés
    const res = await fetch(`${TVMAZE_URL}/shows/${id}?embed[]=nextepisode&embed[]=previousepisode`, options());
    if (!res.ok) return failure(res);
    const s = await res.json();
    const next = s._embedded?.nextepisode;
    const last = s._embedded?.previousepisode;
    return {
        success: true,
        show: {
            source: 'tvmaze',
            id: s.id,
            title: s.name,
            poster: s.image?.medium ?? null,
            status: STATUS[s.status] ?? 'unknown',
            episodes: null,
            nextEpisode: next ? { ...toEpisode(next), airsAt: toIsoDate(next.airstamp) } : null,
            lastEpisode: last ? toEpisode(last) : null,
            sequels: [],
            externalIds: { imdb: s.externals?.imdb ?? undefined },
        },
    };
}
