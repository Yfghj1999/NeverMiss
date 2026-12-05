// Rattrapage à l'ajout : ce qui est déjà sorti après l'œuvre qu'on vient d'ajouter à Déjà vu
// (« attention, la saison 3 est déjà sortie il y a un an »). Fonction pure : ni réseau, ni base.

const RELEASED = ['RELEASING', 'FINISHED']; // statuts AniList d'une suite déjà sortie (ou en diffusion)

/**
 * Avertissements de rattrapage pour une fiche fusionnée (GET /media/:source/:id)
 * @param work fiche : sequels (anime AniList), seasons (série TMDB)
 * @param now date de référence (paramètre pour les tests)
 * @returns {({kind: 'sequel', id, title, status, startYear}|{kind: 'season', number, airDate})[]}
 */
export function computeCatchUp(work, now = new Date()) {
    const notices = [];

    // Anime : suites directes déjà sorties. Une suite seulement annoncée n'est pas un rattrapage
    // (l'onglet En cours la propose déjà quand on finit l'œuvre).
    for (const sequel of work.sequels ?? []) {
        if (RELEASED.includes(sequel.status)) {
            notices.push({ kind: 'sequel', id: sequel.id, title: sequel.title, status: sequel.status, startYear: sequel.startYear });
        }
    }

    // Série : la saison la plus récente déjà commencée, si ce n'est pas la première
    const started = (work.seasons ?? []).filter((season) => season.airDate && new Date(season.airDate) <= now);
    const latest = started.at(-1);
    if (latest && latest.number > 1) {
        notices.push({ kind: 'season', number: latest.number, airDate: latest.airDate });
    }

    return notices;
}
