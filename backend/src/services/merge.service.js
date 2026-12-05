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

// 36 h : TMDB donne une date locale sans heure (lue à minuit UTC), alors qu'une série US diffusée
// à 21 h à New York sort le lendemain à 02:00 UTC chez TVmaze (26 h d'écart, mais même épisode)
const DATE_TOLERANCE = 36 * 60 * 60 * 1000;

// Épisode TMDB d'un anime → numérotation AniList (une saison AniList = une œuvre).
// Ex. Kusuriya S3 : TMDB S1 ép. 59, décalage 48 → ép. 11 AniList.
// Renvoie null si l'épisode n'appartient pas à cette saison AniList (pas comparable) :
//   - autre saison TMDB ;
//   - numéro converti < 1 ou > nombre d'épisodes de la saison AniList. Ex. Kusuriya S1 (24 ép.)
//     et S3 partagent la saison 1 TMDB : l'ép. 59 TMDB appartient à S3, pas à S1.
// Sans correspondance (vérification TVmaze), l'épisode est déjà dans la bonne numérotation.
export function toReferenceNumbering(episode, mapping, maxEpisodes = null) {
    if (!episode) return null;
    if (!mapping) return episode;
    if (mapping.tmdbSeason !== null && episode.season !== mapping.tmdbSeason) return null;
    const number = episode.number - mapping.tmdbEpisodeOffset;
    if (number < 1 || (maxEpisodes && number > maxEpisodes)) return null;
    return { ...episode, season: null, number };
}

function sameEpisode(a, b, compareDate) {
    if (a.number !== b.number) return false;
    if (a.season !== null && b.season !== null && a.season !== b.season) return false;
    // Dates comparées seulement si les deux sont connues (un épisode peut ne pas être daté)
    if (compareDate && a.airsAt && b.airsAt
        && Math.abs(new Date(a.airsAt) - new Date(b.airsAt)) > DATE_TOLERANCE) return false;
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
    const convert = (episode) => (check ? toReferenceNumbering(episode, mapping, ref.episodes) : null);
    return {
        source: ref.source,
        id: ref.id,
        title: ref.title,
        poster: ref.poster,
        status: ref.status,
        episodes: ref.episodes,
        seasons: ref.seasons ?? null, // séries TMDB seulement (un anime AniList n'a qu'une saison)
        sequels: ref.sequels,
        nextEpisode: compareEpisode(ref.nextEpisode, convert(check?.nextEpisode), { compareDate: true }),
        lastEpisode: compareEpisode(ref.lastEpisode, convert(check?.lastEpisode), { compareDate: false }),
        checkedWith: check ? { source: check.source, id: check.id, match: 'high' } : null,
    };
}
