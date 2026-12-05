# Étape 5 — Onglet En cours : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** un onglet « En cours » qui montre, pour chaque œuvre que je regarde, où j'en suis, ce qui est sorti et ce qui arrive ; un clic sur « ✓ ép. N » marque l'épisode suivant comme vu ; un clic sur « vu : ép. N » permet de taper le numéro ; le résumé du dernier épisode **vu** se déplie au clic.

**Architecture :** le back calcule l'état de chaque œuvre en cours (`GET /me/watching` : entrée + fiche fusionnée de l'étape 2 + progression calculée, liste déjà triée) et donne le résumé d'un épisode (`GET /media/:source/:id/episodes/:number`). La mise à jour reste le `PATCH /me/entries/:id` de l'étape 4 : le back renvoie l'épisode suivant tout prêt, le front n'a qu'à le renvoyer. Même découpage `routes/ → services/ → database/`.

**Tech Stack :** Node 24 (ESM), Express 4, Zod 4, Vitest + Supertest ; Vue 3 + Pinia.

**Spec :** [docs/specs/nevermiss-suivi-sorties.md](../../specs/nevermiss-suivi-sorties.md) §2 bis (onglet En cours, résumé du dernier épisode vu), §3 (étape 5), §5 (confiance).

## Global Constraints

- Statuts : `watching` = En cours. Progression : `progressEpisode` (dernier épisode vu, 0 = rien vu) ; `progressSeason` pour une série TMDB, `null` pour un anime (une saison AniList = une œuvre).
- Confiance affichée telle que la fiche la donne : `confirmed`, `normal`, `unconfirmed` (« à confirmer »), `conflict` (« les sources ne sont pas d'accord »).
- **Pas de spoiler** : seul le résumé de l'épisode vu est demandé et affiché, jamais celui du suivant.
- Limite AniList 30 req/min : on passe par `getWork` (cache en base de 6 h), jamais par AniList directement.
- **Tests minimum** : pas de test front ; au back, la logique qui casserait sans bruit (calcul de progression, tri, conversion d'épisode anime → TMDB, langue du résumé, une fiche en panne ne casse pas la liste).
- Messages d'erreur en français, format `{ "error": "..." }` ; `openapi.yaml` valide ; commits sur `main`.

## Décisions de ce plan

- **Le back calcule, le front affiche.** La progression (épisodes dispo, épisode suivant, passage à la saison suivante) et le tri sont de la logique : côté back, dans des fonctions pures testées. Le front reçoit `next: {season, number}` et le renvoie tel quel dans le `PATCH`.
- **Séries TMDB : changement de saison.** La fiche TMDB gagne `seasons: [{number, episodes}]` (saisons « spéciales » 0 ignorées). Vu le dernier épisode d'une saison → l'épisode suivant est l'ép. 1 de la saison suivante. Une fiche en cache sans `seasons` (moins de 6 h) → on reste dans la saison courante.
- **Films** : une entrée `watching` de type `movie` est renvoyée sans fiche ni progression (`work: null`, `progress: null`). On ne bloque pas l'API pour autant.
- **Une fiche en panne** (source injoignable, pas de cache) → l'entrée reste dans la liste avec `work: null` ; le bouton « ✓ ép. N » marche quand même (épisode courant + 1).
- **Résumé** : TMDB en français, sinon TMDB en anglais (avec `language: 'en'`), sinon `overview: null` (« pas de résumé disponible »). **TVmaze n'est pas utilisé ici** : il ne donne que de l'anglais et passe lui aussi par l'id TMDB/IMDb, donc il ne couvrirait presque rien de plus que TMDB en anglais. Cache mémoire 24 h.
- **Anime → épisode TMDB** : correspondance Fribb, inverse de `toReferenceNumbering` : saison `tmdbSeason ?? 1`, numéro `number + tmdbEpisodeOffset`. Pas de correspondance → `overview: null`.
- **Ajout depuis la recherche** : bouton « Je regarde » (séries et anime seulement) → entrée `watching` à l'ép. 0 ; le rattrapage se fait ensuite sur la carte. (La spec le place dans l'onglet En cours : sans lui, on ne pourrait rien y mettre.)
- **Ordre** : d'abord les œuvres avec des épisodes à voir (les plus récemment modifiées d'abord), puis celles à jour, par date du prochain épisode (les non datées à la fin).
- **Page d'accueil** : non modifiée ; lien « En cours » ajouté en premier dans la navigation.
- **Mesure de la spec (§2 bis, ouvert)** « proportion d'épisodes d'anime avec un résumé français » : impossible sans clé TMDB dans `.env`, reportée.

## Format renvoyé par `GET /me/watching`

```js
[{
  entry: Entry,                       // l'entrée de l'étape 4
  work: Work | null,                  // fiche fusionnée (GET /media/:source/:id), null si film ou panne
  progress: {
    available: number | null,         // épisodes sortis pas encore vus ; null si inconnu
    next: { season: number|null, number: number } | null,  // épisode à marquer en un clic
  } | null,                           // null pour un film
}]
```

## Review Focus

1. **Fin de saison d'une série** (vu S1 ép. 10, la saison 1 a 10 épisodes, S2 en cours) → « ✓ S2 ép. 1 », et les épisodes dispo de S2 comptent. Test : tâche 1.
2. **Anime à jour** (vu ép. 10, dernier sorti 10, ép. 11 jeudi) → `available: 0`, la carte affiche la date du prochain épisode. Test : tâche 1.
3. **Une fiche qui ne répond pas** → la liste s'affiche quand même. Test : tâche 1.
4. **Kusuriya S3 ép. 10** → résumé de l'ép. 58 TMDB (décalage 48), saison 1. Test : tâche 2.
5. **Résumé français vide** sur TMDB → résumé anglais, marqué `en`. Test : tâche 2.

---

### Task 1 : Progression et liste En cours (back)

**Files :**
- Modify : `backend/src/services/tmdb.service.js` (`getTvShow` : `seasons`), `backend/src/services/merge.service.js` (`mergeShow` recopie `seasons` de la référence, `null` sinon)
- Create : `backend/src/services/watching.service.js`
- Modify : `backend/src/routes/entries.routes.js` (`GET /watching`), `backend/openapi.yaml` (route + schémas `WatchingItem`, `Progress`)
- Test : `backend/tests/watching.spec.js`

**Interfaces :**
- Consumes : `getWork(source, id)` (étape 2), `getEntriesByUserId(userId, 'watching')` (étape 4).
- Produces :
  - `computeProgress(entry, work) → { available, next }` (pure). `work` peut être `null`.
  - `sortWatching(items) → items` (pure, nouvelle liste).
  - `getWatching(userId) → Promise<WatchingItem[]>` (fiches chargées en parallèle, une erreur levée par `getWork` ou un `success: false` → `work: null`).

Règles de `computeProgress` (`last` = `work.lastEpisode.value`) :
- anime : `next = { season: null, number: p + 1 }` ; `available = last ? max(0, last.number - p) : 0` si la fiche est là, `null` sinon. Si `work.episodes` est connu et `p >= episodes` → `next = null`.
- série : `s = progressSeason ?? 1`. Si `seasons` connaît la saison `s` et `p >= episodes(s)` et la saison `s + 1` existe → `next = {season: s + 1, number: 1}`, sinon `{season: s, number: p + 1}`. `available` = épisodes entre `(s, p)` exclu et `last` inclus, en comptant les saisons intermédiaires complètes via `seasons` ; `0` si `last` est avant ou égal ; `null` si `seasons` manque et que `last.season ≠ s`.

- [ ] **Step 1 : tests qui échouent** (`watching.spec.js`)
  - `anime : compte les épisodes sortis non vus` : vu 4, dernier sorti 7 → `{available: 3, next: {season: null, number: 5}}`.
  - *(RF 2)* `anime à jour : rien à voir` : vu 10, dernier 10 → `available: 0`, `next.number: 11`.
  - *(RF 1)* `série : passe à la saison suivante` : vu S1 ép. 10, `seasons: [{number:1, episodes:10},{number:2, episodes:8}]`, dernier S2 ép. 3 → `{available: 3, next: {season: 2, number: 1}}`.
  - `trie : à voir d'abord, puis par date du prochain épisode` : trois items (un à voir, deux à jour avec dates 12/12 et 11/12, un sans date) → ordre à voir, 11/12, 12/12, sans date.
  - *(RF 3)* `une fiche en panne ne casse pas la liste` : route `GET /me/watching` avec une entrée anime, `fetch` AniList simulé en erreur réseau, pas de cache → 200, `work: null`, `progress.next.number = progressEpisode + 1`.
- [ ] **Step 2 :** `cd backend && npx vitest run tests/watching.spec.js` → FAIL (module absent).
- [ ] **Step 3 :** implémenter (service, `seasons`, route `GET /me/watching` derrière `requireUser`, OpenAPI).
- [ ] **Step 4 :** `npx vitest run && npm run docs:lint` → vert.
- [ ] **Step 5 :** `git commit -m "FEAT(en-cours): liste En cours avec progression calculée (GET /me/watching)"`

### Task 2 : Résumé d'un épisode (back)

**Files :**
- Modify : `backend/src/services/tmdb.service.js` (`getEpisode`)
- Create : `backend/src/services/episodes.service.js`
- Modify : `backend/src/schemas/media.schemas.js` (`episodeParamsSchema`, `episodeQuerySchema`), `backend/src/routes/media.routes.js` (route déclarée avant `/:source/:id`), `backend/openapi.yaml` (route + schéma `EpisodeSummary`)
- Test : `backend/tests/episodes.spec.js`

**Interfaces :**
- Consumes : `findTmdbForAnilist(anilistId)` (étape 2 : `{tmdbId, tmdbSeason, tmdbEpisodeOffset}` ou `null`).
- Produces :
  - `getEpisode(tmdbId, season, number, language) → {success: true, episode: {title, overview}} | {success: false, reason: 'not_found'|'upstream', msg}` (timeout 5 s).
  - `getEpisodeSummary(source, id, season, number) → {success: true, summary: {season, number, title, overview, language: 'fr'|'en'|null}} | {success: false, reason, msg}`. Anime sans correspondance ou épisode introuvable → `success: true` avec `overview: null, language: null`.
  - Route `GET /media/:source/:id/episodes/:number?season=` (`season` obligatoire pour `tmdb`, ignoré pour `anilist`) → 200 `EpisodeSummary`, 502 si TMDB répond une erreur.

- [ ] **Step 1 : tests qui échouent** (`episodes.spec.js`, `fetch` simulé par URL, base vidée)
  - *(RF 4)* `anime : convertit l'épisode avec le décalage Fribb` : Kusuriya 195516, ép. 10 → appel TMDB `/tv/220542/season/1/episode/58`, résumé renvoyé avec `language: 'fr'`.
  - *(RF 5)* `résumé français vide → résumé anglais` : `fr-FR` renvoie `overview: ''`, `en-US` renvoie un texte → `language: 'en'`.
  - `anime sans correspondance → pas de résumé` : liste Fribb vide → `overview: null`, aucun appel TMDB.
- [ ] **Step 2 :** `npx vitest run tests/episodes.spec.js` → FAIL.
- [ ] **Step 3 :** implémenter (cache mémoire 24 h par `source-id-season-number`, max 500 entrées).
- [ ] **Step 4 :** `npx vitest run && npm run docs:lint` → vert.
- [ ] **Step 5 :** `git commit -m "FEAT(en-cours): résumé d'un épisode (GET /media/:source/:id/episodes/:number)"`

### Task 3 : Onglet En cours (front)

**Files :** create `frontend/src/views/WatchingView.vue` ; modify `frontend/src/router/index.js` (`/en-cours`, nom `watching`, protégée), `frontend/src/App.vue` (lien « En cours » en premier), `frontend/src/views/SearchView.vue` (bouton « Je regarde »), `README.md`.

- [ ] **Step 1 :** page En cours, une ligne par œuvre (maquette de la spec §2 bis) :
  - affiche, titre, « vu : ép. N / total » (série : « S2 ép. 3 ») ;
  - état : « N dispo » si `available > 0`, sinon « à jour · ép. X le <jour heure> » (prochain épisode) ou « à jour » ; mention « à confirmer » / « les sources ne sont pas d'accord » selon la confiance du prochain épisode ; « infos du <date> » si `work.stale` ; « infos indisponibles » si `work: null` ;
  - bouton « ✓ ép. N » si `progress.next` et (`available > 0` ou `available === null`) → `PATCH /api/me/entries/:id` `{progressSeason, progressEpisode}` = `next`, puis recharge la liste ;
  - clic sur « vu : … » → champ(s) numériques (saison pour une série), Entrée = `PATCH`, Échap = annuler ;
  - « ▸ Résumé de l'ép. N » (si `progressEpisode > 0`) → `GET /api/media/:source/:id/episodes/:N?season=` au premier clic, affiche le texte, « (en anglais) » si `language === 'en'`, « Pas de résumé disponible » si `null`.
  - liste vide → « Rien en cours. Ajoute une série depuis la recherche. »
- [ ] **Step 2 :** recherche : bouton « Je regarde » (types `tv` et `anime`, connecté) → `POST /api/me/entries` `{…, status: 'watching', progressEpisode: 0, progressSeason: type === 'tv' ? 1 : undefined}` ; même grisage « Dans mes listes » que « + Déjà vu ».
- [ ] **Step 3 :** `cd frontend && npm run lint && npm run build` → OK, `git diff --exit-code` après le lint ; vérification à la main (compte démo : Kusuriya S3 en cours).
- [ ] **Step 4 :** README (fonctionnalités, routes) ; `git commit -m "FEAT(en-cours): onglet En cours, suivant en un clic, rattrapage et résumé"`
