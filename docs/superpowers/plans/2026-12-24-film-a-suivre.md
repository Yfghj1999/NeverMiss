# Film à suivre — plan d'implémentation

> Exécution native (comme les livrables précédents). Spec : `docs/superpowers/specs/2026-12-24-film-a-suivre-design.md`.

**But :** suivre un film jusqu'à sa sortie au cinéma en France (À suivre → alertes → En cours → noter).

**Architecture :** la fiche d'un film (source interne `tmdb-movie`) imite celle d'une série : `nextEpisode.value.airsAt` = date française. Toute la mécanique existante (cache, photo de la nuit, `dateEvents`, mails) marche alors sans cas particulier, sauf le passage en En cours et le libellé des mails.

## Contraintes

- Date française = la plus ancienne des `release_dates` TMDB pays `FR`, types 2 ou 3.
- Clé interne d'un film : `tmdb-movie:<id>` (cache, photos, événements). L'entrée garde `source: 'tmdb'`, `type: 'movie'`.
- Seuls les films **À suivre** sont rafraîchis la nuit.
- Recherche : un film est « à venir » si sa date française est future ; sans date française, s'il est sorti ailleurs il y a moins de 2 ans (ou pas encore).

## Points à surveiller (relecture)

1. Film et série TMDB avec le même numéro suivis par la même personne : ne doivent pas se mélanger (cache, photo, événement).
2. TMDB en panne pendant l'enrichissement de la recherche : la recherche répond quand même (pas de date → règle du front par défaut).
3. Film sans date française qui en reçoit une : alerte « date fixée » (photo `nextAirsAt: null` → date).
4. Film déjà sorti en France ajouté À suivre par erreur : passe en À voir à l'ouverture.
5. Résultat AniList « film » doublon du film TMDB : on garde le film TMDB (le seul qui sait la date française).

## Tâches

1. **TMDB** — `frenchReleaseDate(releaseDates) → 'AAAA-MM-JJ' | null` (pure) et `getMovie(id)` (`/movie/{id}?language=fr-FR&append_to_response=release_dates`) → `{ success, movie }` au format fiche : `source: 'tmdb-movie'`, `status` (`upcoming`/`released`), `frReleaseDate`, `nextEpisode: { value: { season: null, number: null, airsAt } | null, confidence: 'normal' }`, `lastEpisode: { value: null }`, `seasons: []`, `sequels: []`. `getFrReleaseDate(id)` (cache mémoire 24 h) pour la recherche. Tests : `tests/tmdb-movie.spec.js`.
2. **Fiches** — `workSource(entry)` (`'tmdb-movie'` pour un film) ; `getWork`/`refreshWork` acceptent `'tmdb-movie'`. Test dans `works.spec.js`.
3. **Nuit** — `getFollowedWorks` renvoie aussi les films À suivre (distinct avec le type), `getAllEntries` inclut les films ; `refreshAll`, `detectEvents`, `nightly` utilisent `workSource`. Tests : `surveillance.spec.js`, `nightly.spec.js`.
4. **À voir** — statut `wishlist` accepté ; `loadWork` charge la fiche d'un film ; un film À suivre dont la date française est passée (jour de Paris) passe en À voir. Test : `watching.spec.js`, `entries.spec.js`.
5. **Mails** — `alertLine` d'un film : « X sort au cinéma en France … » / « date de sortie en France fixée : … ». Test : `alerts.spec.js`.
6. **Recherche** — chaque film reçoit `frReleaseDate` et `upcoming` ; un film AniList (format MOVIE) est retiré s'il y a un film TMDB de la même année. Tests : `search.spec.js`.
7. **Front** — bouton « À suivre » sur un film à venir, « À voir » sur ce qui est sorti ; onglet À voir (« Vu — noter », « Je commence ») ; libellés À suivre. Tour dans le navigateur.
8. OpenAPI, README, relecture finale, déploiement après le push d'Edouard.
