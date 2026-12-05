// Fusion de deux sources pour une même série, avec un indice de confiance par information.
// Fonctions pures (ni réseau, ni base) : faciles à tester et à relire.
//
// La « référence » fait foi (AniList pour les anime, TMDB pour le reste) ;
// la « vérification » (TMDB pour les anime, TVmaze pour le reste) sert à recouper.
//
//   confirmed   : les deux sources sont d'accord
//   normal      : seule la référence a l'info (ou aucune des deux)
//   unconfirmed : seule la vérification a l'info → on la prend, « à confirmer »
//   conflict    : désaccord → on garde la référence, l'autre valeur est dans `other`

const ONE_DAY = 24 * 60 * 60 * 1000;

// Épisode TMDB d'un anime → numérotation AniList (une saison AniList = une œuvre).
// Ex. Kusuriya S3 : TMDB S1 ép. 59, décalage 48 → ép. 11 AniList.
// Renvoie null si l'épisode est dans une autre saison TMDB (pas comparable).
// Sans correspondance (vérification TVmaze), l'épisode est déjà dans la bonne numérotation.
export function toReferenceNumbering(episode, mapping) {
    if (!episode) return null;
    if (!mapping) return episode;
    if (mapping.tmdbSeason !== null && episode.season !== mapping.tmdbSeason) return null;
    return { ...episode, season: null, number: episode.number - mapping.tmdbEpisodeOffset };
}

function sameEpisode(a, b, compareDate) {
    if (a.number !== b.number) return false;
    if (a.season !== null && b.season !== null && a.season !== b.season) return false;
    // ±1 jour : AniList donne l'heure de diffusion au Japon, TMDB une date sans heure
    if (compareDate && Math.abs(new Date(a.airsAt) - new Date(b.airsAt)) > ONE_DAY) return false;
    return true;
}

export function compareEpisode(ref, check, { compareDate }) {
    if (!ref && !check) return { value: null, confidence: 'normal', other: null };
    if (!check) return { value: ref, confidence: 'normal', other: null };
    if (!ref) return { value: check, confidence: 'unconfirmed', other: null };
    if (sameEpisode(ref, check, compareDate)) return { value: ref, confidence: 'confirmed', other: null };
    return { value: ref, confidence: 'conflict', other: check };
}

// Fiche œuvre : les infos générales viennent de la référence seule (le statut n'est pas comparé :
// une saison AniList « terminée » et une série TMDB « en cours » ne se contredisent pas),
// les épisodes sont comparés.
export function mergeShow(ref, check, mapping) {
    const convert = (episode) => (check ? toReferenceNumbering(episode, mapping) : null);
    return {
        source: ref.source,
        id: ref.id,
        title: ref.title,
        poster: ref.poster,
        status: ref.status,
        episodes: ref.episodes,
        sequels: ref.sequels,
        nextEpisode: compareEpisode(ref.nextEpisode, convert(check?.nextEpisode), { compareDate: true }),
        lastEpisode: compareEpisode(ref.lastEpisode, convert(check?.lastEpisode), { compareDate: false }),
        checkedWith: check ? { source: check.source, id: check.id, match: 'high' } : null,
    };
}
