# Étape 2 — Socle données : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** une route `GET /media/:source/:id` qui renvoie la fiche d'une série (anime ou non) vérifiée sur deux sources, chaque info sur les épisodes portant son indice de confiance.

**Architecture :** un service par source externe (AniList, TMDB, TVmaze) qui normalise les réponses au même format ; un service de correspondance AniList ↔ TMDB alimenté par la liste Fribb et stocké en base ; une fonction pure de fusion qui calcule la confiance ; un service orchestrateur qui assemble le tout et met la fiche en cache en base. Même découpage qu'aujourd'hui : `routes/ → services/ → database/`.

**Tech Stack :** Node 24 (ESM), Express 4, Zod 4, Prisma 7 + SQLite, Vitest 5 + Supertest, `fetch` natif.

**Spec :** [docs/specs/nevermiss-suivi-sorties.md](../../specs/nevermiss-suivi-sorties.md), §5 et feuille de route §3 (étape 2).

## Global Constraints

- Référence : **AniList pour les anime, TMDB pour le reste**. Vérification : **TMDB pour les anime, TVmaze pour le reste** (TVmaze = choix de ce plan, voir « Décisions »).
- Valeurs de confiance d'une info : `confirmed` (les deux d'accord), `normal` (seule la référence), `unconfirmed` (seule la vérification), `conflict` (désaccord : on garde la valeur de la référence, l'autre est dans `other`).
- Confiance d'une correspondance : `high` (liste Fribb ou même id IMDb) ; une correspondance `low` n'est jamais utilisée.
- Contrat des services du projet : échec prévu renvoyé en valeur `{ success: false, ... }`, erreur imprévue levée → middleware d'erreur. Format d'erreur HTTP : `{ "error": "message" }`, messages en français.
- Tests : Vitest, `fetch` remplacé par `vi.stubGlobal('fetch', ...)` (jamais d'appel réseau réel), base `tests/nevermiss-test.db`. Couverture ≥ 50 % (seuil existant de `vitest.config.js`).
- `openapi.yaml` doit rester valide (`npm run docs:lint`, vérifié par la CI).
- Limite AniList actuelle : 30 requêtes/min → toute fiche passe par le cache (durée de vie **6 h**).
- Liste Fribb : `https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-full.json`, rafraîchie si elle a plus de **7 jours**.
- Commits sur `main`, format `TYPE(scope): description`.

## Décisions de ce plan (à valider par Edouard)

- **TVmaze vérifie les séries non-anime** : AniList ne connaît que les anime, donc pour « vérifier sur les deux pour tous les sujets » il faut une 2ᵉ source pour The Bear & co. TVmaze : gratuit, sans clé, relié à TMDB par l'id IMDb (confiance `high`).
- **Séries uniquement** : les films (sagas, `/collection`) viendront plus tard ; ils n'ont pas d'« épisode suivant ».
- **On compare les épisodes, pas les statuts** : une saison AniList « terminée » et une série TMDB « en cours » ne se contredisent pas (TMDB regroupe les saisons). Les infos comparées : `nextEpisode` (numéro + date) et `lastEpisode` (numéro). Le statut et les suites viennent de la référence seule.
- **Dates « d'accord » à ±1 jour** : AniList donne l'heure de diffusion au Japon, TMDB une date sans heure.
- **Anime non présent dans la liste Fribb** (~28 %) : pas de vérification pour l'instant (tout en `normal`). La correspondance par titre + année (confiance `medium`) arrive avec la recherche unifiée (étape 3).
- **Fiche TMDB d'un anime** : la route la renvoie quand même, avec `anilistIds` (les saisons AniList correspondantes) pour que le front bascule sur la référence AniList.

## Review Focus

1. **La source de vérification est en panne ou répond 429** → la fiche est quand même renvoyée (200), infos en `normal`, `checkedWith: null`. Test : tâche 6.
2. **La référence est en panne mais une fiche (même périmée) est en cache** → on renvoie la fiche en cache avec `stale: true` (« dernière info connue », spec §5). Test : tâche 6.
3. **Épisode d'anime numéroté différemment sur TMDB** (Kusuriya S3 : ép. 11 AniList = S1 ép. 59 TMDB, décalage 48) → les numéros sont convertis avant comparaison, sinon tout serait en `conflict`. Test : tâche 5.
4. **Œuvre terminée, sans épisode à venir** → `nextEpisode: null` partout, pas de `conflict` fabriqué entre deux absences. Test : tâche 5.
5. **Téléchargement de la liste Fribb en échec** → l'ancienne liste en base reste utilisée, aucune erreur pour l'utilisateur. Test : tâche 2.

---

## Format commun d'une série normalisée (produit par les tâches 3 et 4)

```js
// SourceShow
{
  source: 'anilist' | 'tmdb' | 'tvmaze',
  id: number,
  title: string,
  poster: string | null,
  status: 'upcoming' | 'airing' | 'finished' | 'paused' | 'unknown',
  episodes: number | null,                               // nombre total connu
  nextEpisode: { season: number|null, number: number, airsAt: string } | null,  // airsAt ISO 8601
  lastEpisode: { season: number|null, number: number, overview?: string } | null,
  sequels: [{ id: number, title: string, status: string, startYear: number|null }], // AniList seulement, [] sinon
  externalIds: { imdb?: string, mal?: number },
}
```
`season` vaut `null` côté AniList (une saison = une œuvre).

---

### Task 1 : Tables de correspondance et de cache en base

**Files :**
- Modify : `backend/database/prisma/schema.prisma`
- Create : migration via `npx prisma migrate dev --name socle_donnees` (dans `backend/database`)
- Modify : `backend/database/database.js` (nouvelle région `//region Correspondances et cache`)
- Test : `backend/tests/database.spec.js`

**Interfaces :**
- Produces (dans `database.js`) :
  - `replaceAnimeMappings(rows: {anilistId, tmdbId, tmdbSeason: number|null, tmdbEpisodeOffset: number}[]): Promise<void>` — remplace toute la table dans une transaction.
  - `getAnimeMapping(anilistId: number): Promise<row|null>`
  - `getAnilistIdsForTmdb(tmdbId: number): Promise<number[]>`
  - `getAnimeMappingsUpdatedAt(): Promise<Date|null>` — date du plus récent `updatedAt`, `null` si table vide.
  - `getCachedWork(source: string, sourceId: number): Promise<{data: object, fetchedAt: Date}|null>` — `data` déjà parsé.
  - `saveCachedWork(source: string, sourceId: number, data: object): Promise<void>` — upsert, `fetchedAt = now`.

Modèles :
```prisma
model AnimeMapping {
  anilistId          Int      @id
  tmdbId             Int
  tmdbSeason         Int?
  tmdbEpisodeOffset  Int      @default(0)
  updatedAt          DateTime @updatedAt
  @@index([tmdbId])
}

model WorkCache {
  source     String
  sourceId   Int
  data       String   // JSON de la fiche fusionnée
  fetchedAt  DateTime
  @@id([source, sourceId])
}
```

- [ ] **Step 1 : tests qui échouent** dans `database.spec.js` (vider aussi `animeMapping` et `workCache` dans le `beforeEach` existant) :
  - `remplace toute la table de correspondance` : `replaceAnimeMappings([{anilistId:1,...},{anilistId:2,...}])` puis `replaceAnimeMappings([{anilistId:3, tmdbId:30, tmdbSeason:1, tmdbEpisodeOffset:48}])` → `getAnimeMapping(1)` est `null`, `getAnimeMapping(3)` a `tmdbEpisodeOffset: 48`.
  - `retrouve les saisons AniList d'une série TMDB` : deux lignes avec `tmdbId: 209867` → `getAnilistIdsForTmdb(209867)` contient les deux `anilistId`.
  - `date de mise à jour nulle si la table est vide` → `getAnimeMappingsUpdatedAt()` est `null`.
  - `sauvegarde puis relit une fiche en cache` : `saveCachedWork('anilist', 20, {title:'Naruto'})` deux fois avec des titres différents → `getCachedWork('anilist', 20)` renvoie le 2ᵉ titre et un `fetchedAt` de type `Date`.
- [ ] **Step 2 :** `cd backend && npx vitest run tests/database.spec.js` → FAIL (fonctions non exportées).
- [ ] **Step 3 :** ajouter les modèles, créer la migration, implémenter les six fonctions.
- [ ] **Step 4 :** relancer → PASS. Puis `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` dans `backend/database` → code 0.
- [ ] **Step 5 :** `git commit -m "FEAT(db): tables de correspondance anime et de cache des fiches"`

---

### Task 2 : Service de correspondance AniList ↔ TMDB (liste Fribb)

**Files :**
- Create : `backend/src/services/mapping.service.js`
- Test : `backend/tests/mapping.spec.js`

**Interfaces :**
- Consumes : fonctions de la tâche 1.
- Produces :
  - `refreshMappings(): Promise<{success: boolean, count?: number, msg?: string}>` — télécharge la liste, garde les entrées ayant `anilist_id` **et** `themoviedb_id.tv`, convertit (`tmdbSeason = season?.tmdb ?? null`, `tmdbEpisodeOffset = episode_offset?.tmdb ?? 0`), appelle `replaceAnimeMappings`.
  - `findTmdbForAnilist(anilistId): Promise<{tmdbId, tmdbSeason, tmdbEpisodeOffset, match: 'high'}|null>`
  - `findAnilistForTmdb(tmdbId): Promise<number[]>`
  - Les deux `find*` appellent d'abord `ensureFresh()` (interne) : si `getAnimeMappingsUpdatedAt()` est `null` ou date de plus de 7 jours → `refreshMappings()`. Un échec du rafraîchissement est journalisé (`console.warn`) et **n'empêche pas** la lecture de l'ancienne table.

- [ ] **Step 1 : tests qui échouent** (`fetch` simulé renvoyant un extrait de liste Fribb) :
  - `garde seulement les anime reliés à une série TMDB` : 3 entrées (une avec `themoviedb_id: {tv: 220542}, season: {tmdb: 1}, episode_offset: {tmdb: 48}` pour `anilist_id: 195516` ; une sans `anilist_id` ; une avec seulement `themoviedb_id: {movie: 1}`) → `count: 1` ; `findTmdbForAnilist(195516)` → `{tmdbId: 220542, tmdbSeason: 1, tmdbEpisodeOffset: 48, match: 'high'}`.
  - `décalage 0 et saison inconnue par défaut` : entrée sans `season` ni `episode_offset` → `tmdbSeason: null`, `tmdbEpisodeOffset: 0`.
  - `ne retélécharge pas une liste de moins de 7 jours` : deux `findTmdbForAnilist` d'affilée → `fetch` appelé 1 fois.
  - *(Review Focus 5)* `garde l'ancienne liste si le téléchargement échoue` : table déjà remplie, `updatedAt` forcé à il y a 8 jours (via `testDatabase.animeMapping.updateMany`), `fetch` répond `{ok: false, status: 503}` → `findTmdbForAnilist` renvoie toujours l'ancienne ligne, pas d'exception.
  - `inconnu → null` : `findTmdbForAnilist(999999)` → `null`.
- [ ] **Step 2 :** `npx vitest run tests/mapping.spec.js` → FAIL.
- [ ] **Step 3 :** implémenter `mapping.service.js`.
- [ ] **Step 4 :** relancer → PASS.
- [ ] **Step 5 :** `git commit -m "FEAT(mapping): correspondance AniList-TMDB depuis la liste Fribb"`

---

### Task 3 : Service AniList

**Files :**
- Create : `backend/src/services/anilist.service.js`
- Test : `backend/tests/anilist.spec.js`

**Interfaces :**
- Produces : `getAnime(anilistId: number): Promise<{success: true, show: SourceShow} | {success: false, reason: 'not_found'|'upstream', msg: string}>`
  - `POST https://graphql.anilist.co`, une seule requête GraphQL `Media(id: $id, type: ANIME)` demandant : `id idMal title{romaji english} coverImage{large} status episodes nextAiringEpisode{episode airingAt} relations{edges{relationType node{id type title{romaji} status startDate{year}}}}`.
  - Titre : `english ?? romaji`. Statut : `NOT_YET_RELEASED→upcoming`, `RELEASING→airing`, `FINISHED|CANCELLED→finished`, `HIATUS→paused`, autre → `unknown`.
  - `nextEpisode` : depuis `nextAiringEpisode` (`airsAt = new Date(airingAt*1000).toISOString()`, `season: null`).
  - `lastEpisode` : `next.episode - 1` si un prochain épisode existe et vaut > 1 ; sinon `episodes` si `FINISHED` ; sinon `null`.
  - `sequels` : arêtes `relationType === 'SEQUEL'` dont `node.type === 'ANIME'`.
  - AniList répond 404 (ou `data.Media === null`) → `not_found` ; autre réponse non `ok` (dont 429) → `upstream`, `msg: 'AniList a répondu <status>'`.

- [ ] **Step 1 : tests qui échouent** (réponses simulées reprenant les vraies données vérifiées le 05/12) :
  - `normalise un anime en diffusion` : Kusuriya S3 (`id 195516`, `RELEASING`, `episodes 12`, `nextAiringEpisode {episode: 11, airingAt: 1796997600}`) → `status: 'airing'`, `nextEpisode: {season: null, number: 11, airsAt: '2026-12-11T14:00:00.000Z'}`, `lastEpisode.number: 10`.
  - `repère une suite annoncée` : Frieren (`FINISHED`, `episodes 28`, relation `SEQUEL` vers `{id: 209939, status: 'NOT_YET_RELEASED', startDate: {year: 2027}}` et une relation `ADAPTATION` vers un manga) → `sequels` = `[{id: 209939, title: ..., status: 'NOT_YET_RELEASED', startYear: 2027}]`, `lastEpisode.number: 28`, `nextEpisode: null`.
  - `inconnu → not_found` : réponse 404.
  - `limite atteinte → upstream` : réponse 429 → `{success: false, reason: 'upstream', msg: 'AniList a répondu 429'}`.
- [ ] **Step 2 :** `npx vitest run tests/anilist.spec.js` → FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** relancer → PASS.
- [ ] **Step 5 :** `git commit -m "FEAT(anilist): fiche anime normalisée depuis AniList"`

---

### Task 4 : Fiche série TMDB et TVmaze

**Files :**
- Modify : `backend/src/services/tmdb.service.js` (ajout, sans toucher à `searchMedia`)
- Create : `backend/src/services/tvmaze.service.js`
- Test : `backend/tests/tmdb-show.spec.js`, `backend/tests/tvmaze.spec.js`

**Interfaces :**
- Produces :
  - `getTvShow(tmdbId): Promise<{success: true, show: SourceShow} | {success: false, reason, msg}>` — `GET /3/tv/{id}?language=fr-FR&append_to_response=external_ids`, même en-tête `Authorization` que `searchMedia`. Statut : `Planned|In Production|Pilot→upcoming`, `Returning Series→airing`, `Ended|Canceled→finished`. `nextEpisode`/`lastEpisode` depuis `next_episode_to_air`/`last_episode_to_air` (`season: season_number`, `number: episode_number`, `airsAt: air_date` en ISO, `overview` pour le dernier). `episodes: number_of_episodes`, `externalIds.imdb: external_ids.imdb_id`. 404 → `not_found`, autre erreur → `upstream` (`'TMDB a répondu <status>'`).
  - `getShowByImdb(imdbId): Promise<{success: true, show: SourceShow} | {success: false, reason, msg}>` — `GET https://api.tvmaze.com/lookup/shows?imdb=<id>` puis `GET https://api.tvmaze.com/shows/<id>?embed[]=nextepisode&embed[]=previousepisode`. `airsAt: airstamp`. Statut : `Running→airing`, `Ended→finished`, `In Development→upcoming`, `To Be Determined→paused`.

- [ ] **Step 1 : tests qui échouent** :
  - TMDB `normalise une série avec épisode à venir` : `next_episode_to_air {season_number: 5, episode_number: 1, air_date: '2027-06-24'}` → `nextEpisode: {season: 5, number: 1, airsAt: '2027-06-24T00:00:00.000Z'}`, `status: 'airing'` pour `Returning Series`.
  - TMDB `garde le résumé du dernier épisode` : `last_episode_to_air.overview` se retrouve dans `lastEpisode.overview`.
  - TMDB `404 → not_found`.
  - TVmaze `retrouve une série par son id IMDb` : 1ᵉʳ `fetch` (lookup) → `{id: 12345}`, 2ᵉ → show avec `_embedded.previousepisode {season: 5, number: 8, airstamp: ...}` et sans `nextepisode` → `lastEpisode: {season: 5, number: 8}`, `nextEpisode: null` ; l'URL du 1ᵉʳ appel contient `imdb=tt14452776`.
  - TVmaze `id IMDb inconnu → not_found` : lookup répond 404.
- [ ] **Step 2 :** `npx vitest run tests/tmdb-show.spec.js tests/tvmaze.spec.js` → FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** relancer → PASS, et `npx vitest run tests/media.spec.js` toujours vert (recherche intacte).
- [ ] **Step 5 :** `git commit -m "FEAT(sources): fiche série TMDB et vérification TVmaze"`

---

### Task 5 : Fusion et indice de confiance

**Files :**
- Create : `backend/src/services/merge.service.js` (fonctions pures, aucun appel réseau ni base)
- Test : `backend/tests/merge.spec.js`

**Interfaces :**
- Consumes : `SourceShow` (tâches 3-4), objet de correspondance de la tâche 2.
- Produces :
  - `toReferenceNumbering(episode, mapping): episode|null` — pour un épisode TMDB d'un anime : si `mapping.tmdbSeason` est connu et différent de `episode.season` → `null` (pas comparable) ; sinon `{...episode, season: null, number: episode.number - mapping.tmdbEpisodeOffset}`. Sans `mapping` (cas TVmaze) : renvoie l'épisode tel quel.
  - `compareEpisode(ref, check, {compareDate}): {value, confidence, other}` — règles :

    | ref | check | résultat |
    |---|---|---|
    | null | null | `{value: null, confidence: 'normal', other: null}` |
    | présent | null | `ref`, `normal` |
    | null | présent | `check`, `unconfirmed` |
    | numéros égaux (et dates à ±1 jour si `compareDate`) | | `ref`, `confirmed` |
    | sinon | | `ref`, `conflict`, `other: check` |

    Les saisons ne sont comparées que si les deux sont non nulles.
  - `mergeShow(ref: SourceShow, check: SourceShow|null, mapping|null): Work` — `Work` = champs de `ref` (`source, id, title, poster, status, episodes, sequels`) + `nextEpisode = compareEpisode(ref.next, conv(check.next), {compareDate: true})` + `lastEpisode = compareEpisode(ref.last, conv(check.last), {compareDate: false})` + `checkedWith: check ? {source: check.source, id: check.id, match: 'high'} : null`. Avec `check === null` : tout en `normal`.

- [ ] **Step 1 : tests qui échouent** :
  - `deux sources d'accord → confirmed` : ép. 11 le 11/12 14:00Z vs ép. 11 le 11/12 00:00Z → `confirmed`.
  - *(Review Focus 3)* `convertit la numérotation TMDB d'un anime` : AniList ép. 11 ; TMDB `{season: 1, number: 59}` ; mapping `{tmdbSeason: 1, tmdbEpisodeOffset: 48}` → `confirmed`.
  - `saison TMDB différente → pas comparable` : TMDB `{season: 2, number: 3}`, mapping `tmdbSeason: 1` → `nextEpisode.confidence: 'normal'`.
  - `seule la vérification a une date → unconfirmed` : ref `nextEpisode: null`, TVmaze ép. S5E1 → `value` = épisode TVmaze, `unconfirmed`.
  - `désaccord → conflict, valeur de la référence` : ép. 11 vs ép. 12 → `value.number: 11`, `other.number: 12`.
  - `dates à plus d'un jour → conflict` : même numéro, 3 jours d'écart.
  - *(Review Focus 4)* `œuvre terminée des deux côtés → pas de conflit` : `nextEpisode` null partout → `{value: null, confidence: 'normal', other: null}`.
  - `sans source de vérification → tout normal, checkedWith null`.
- [ ] **Step 2 :** `npx vitest run tests/merge.spec.js` → FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** relancer → PASS.
- [ ] **Step 5 :** `git commit -m "FEAT(confiance): fusion de deux sources avec indice de confiance"`

---

### Task 6 : Service fiche œuvre (orchestration + cache)

**Files :**
- Create : `backend/src/services/works.service.js`
- Test : `backend/tests/works.spec.js`

**Interfaces :**
- Consumes : tâches 1 à 5.
- Produces : `getWork(source: 'anilist'|'tmdb', id: number): Promise<{success: true, work: Work & {stale?: true, anilistIds?: number[]}} | {success: false, reason: 'not_found'|'upstream', msg}>`
  - Cache frais (< 6 h, `getCachedWork`) → renvoyé sans appel réseau.
  - `anilist` : `getAnime(id)` ; correspondance `findTmdbForAnilist(id)` ; si trouvée → `getTvShow(tmdbId)` en vérification ; `mergeShow(ref, check, mapping)`.
  - `tmdb` : `getTvShow(id)` ; si `externalIds.imdb` → `getShowByImdb` en vérification ; `mergeShow(ref, check, null)` ; `anilistIds = await findAnilistForTmdb(id)` ajouté s'il est non vide.
  - Vérification en échec (quel que soit `reason`) → `check = null`, sans erreur.
  - Référence en échec `upstream` + fiche en cache même périmée → `{success: true, work: {...cache, stale: true}}`. Sans cache → l'échec tel quel. `not_found` n'utilise jamais le cache.
  - Succès → `saveCachedWork(source, id, work)`.

- [ ] **Step 1 : tests qui échouent** (`fetch` simulé qui répond selon l'URL : `graphql.anilist.co`, `api.themoviedb.org`, `api.tvmaze.com`, `raw.githubusercontent.com`) :
  - `anime vérifié sur TMDB` : Kusuriya S3, liste Fribb contenant la correspondance décalage 48, TMDB S1E59 même jour → `work.nextEpisode.confidence: 'confirmed'`, `work.checkedWith: {source: 'tmdb', id: 220542, match: 'high'}`.
  - `série vérifiée sur TVmaze` : TMDB avec `imdb_id: 'tt14452776'` → `checkedWith.source: 'tvmaze'`.
  - `deuxième appel servi par le cache` : deux `getWork('anilist', 195516)` → l'URL AniList n'est appelée qu'une fois.
  - *(Review Focus 1)* `vérification en panne → fiche quand même` : TMDB répond 500 → `success: true`, `checkedWith: null`, `nextEpisode.confidence: 'normal'`.
  - *(Review Focus 2)* `référence en panne → dernière info connue` : cache écrit via `saveCachedWork` avec `fetchedAt` forcé à il y a 7 h (`testDatabase.workCache.update`), AniList répond 429 → `success: true`, `work.stale: true`.
  - `référence en panne sans cache → upstream`.
  - `fiche TMDB d'un anime signale ses saisons AniList` : TMDB id 209867 présent deux fois dans la liste → `work.anilistIds` contient `154587` et `209939`.
- [ ] **Step 2 :** `npx vitest run tests/works.spec.js` → FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** relancer → PASS.
- [ ] **Step 5 :** `git commit -m "FEAT(fiche): fiche œuvre vérifiée sur deux sources, avec cache"`

---

### Task 7 : Route `GET /media/:source/:id`, documentation, spec

**Files :**
- Modify : `backend/src/schemas/media.schemas.js`, `backend/src/routes/media.routes.js`, `backend/openapi.yaml`, `docs/specs/nevermiss-suivi-sorties.md` (§5 : TVmaze = vérification des séries non-anime), `README.md` (ligne « Fonctionnalités » + tableau Architecture : AniList et TVmaze)
- Test : `backend/tests/media.spec.js` (nouveau `describe('Fiche œuvre', ...)`)

**Interfaces :**
- Consumes : `getWork` (tâche 6).
- Produces : `workParamsSchema = z.object({ source: z.enum(['anilist', 'tmdb']), id: z.coerce.number().int().positive() })` ; route publique (comme `/media/search`) déclarée **après** `/search` : 200 → `work` ; `not_found` → 404 `{error: msg}` ; `upstream` → 502 `{error: msg}` ; exceptions → `next(err)`.

- [ ] **Step 1 : tests qui échouent** :
  - `renvoie la fiche fusionnée` : `GET /media/anilist/195516` → 200, `body.nextEpisode.confidence` défini.
  - `source inconnue → 400` : `GET /media/imdb/1` → 400, `error` commence par `source : `.
  - `id non numérique → 400` : `GET /media/tmdb/abc` → 400, `error` commence par `id : `.
  - `œuvre inconnue → 404` ; `source en panne sans cache → 502`.
  - `la recherche marche toujours` : la suite existante de `media.spec.js` reste verte (`/media/search` n'est pas capturé par `/:source/:id`).
- [ ] **Step 2 :** `npx vitest run tests/media.spec.js` → FAIL.
- [ ] **Step 3 :** schéma + route ; documenter la route dans `openapi.yaml` (paramètres, schéma `Work` avec `confidence` en `enum: [confirmed, normal, unconfirmed, conflict]`, réponses 200/400/404/502) ; mettre à jour spec et README.
- [ ] **Step 4 :** dans `backend` : `npm run docs:lint` → valide ; `npm run test:coverage` → tout vert, seuils atteints.
- [ ] **Step 5 :** `git commit -m "FEAT(media): route fiche œuvre vérifiée, doc et spec à jour"`

---

## Vérification finale

- `cd backend && npm run test:coverage && npm run docs:lint`
- `cd frontend && npx vitest run && npm run lint` (rien ne doit changer côté front)
- À la main (clé TMDB dans `.env`) : `npm run dev` puis `curl http://localhost:3000/media/anilist/195516` → fiche avec `checkedWith.source: "tmdb"`.
