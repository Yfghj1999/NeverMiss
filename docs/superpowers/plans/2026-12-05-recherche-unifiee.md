# Étape 3 — Recherche unifiée : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** `GET /media/search?q=` cherche sur TMDB **et** AniList ; les anime viennent d'AniList, et un anime trouvé des deux côtés n'apparaît qu'une fois.

**Architecture :** une fonction de recherche AniList dans `anilist.service.js` ; un nouveau `search.service.js` qui lance les deux recherches en parallèle, retire les doublons TMDB (correspondance Fribb = sûr ; titre + année = probable) et mélange les résultats ; la route `/media/search` appelle ce service au lieu de `searchMedia`. Le front affiche la provenance et le lien vers la fiche.

**Tech Stack :** Node 24 (ESM), Express 4, Vitest + Supertest ; Vue 3 + Vitest côté front.

**Spec :** [docs/specs/nevermiss-suivi-sorties.md](../../specs/nevermiss-suivi-sorties.md) §3 (étape 3) et §5 (correspondance, indice de confiance).

## Global Constraints

- Référence : AniList pour les anime, TMDB pour le reste (spec §5).
- Correspondance « est-ce la même œuvre ? » : liste Fribb = `high` ; titre + année = `medium` ; titre seul = `low` → **jamais fusionné** (spec §5).
- Format d'erreur `{ "error": "message" }`, messages en français ; contrat des services `{ success, ... }`.
- Limite AniList : 30 req/min → la recherche AniList a son propre cache mémoire de **10 min** (même règle que TMDB).
- **Tests minimum** (décision du 05/12) : pas de test front ; au back, seulement la logique qui casserait sans bruit (doublons, panne d'une source). `fetch` simulé ; couverture ≥ 50 % ; `openapi.yaml` valide.
- Commits sur `main`, format `TYPE(scope): description`.

## Décisions de ce plan (à valider par Edouard)

- **La réponse reste un tableau** (le front ne casse pas). Chaque résultat gagne `source: 'tmdb' | 'anilist'` ; les anime ont `type: 'anime'`.
- **Ordre** : les deux listes sont **alternées** (1ᵉʳ TMDB, 1ᵉʳ AniList, 2ᵉ TMDB…), chacune gardant l'ordre de pertinence de sa source.
- **Doublon par titre (`medium`)** : un résultat TMDB est retiré s'il est d'animation japonaise (`genre_ids` contient 16 **et** `original_language === 'ja'`), qu'un résultat AniList a la même année de début **et** le même titre normalisé (minuscules, sans accents ni ponctuation) en français, anglais ou romaji.
- **Une source en panne** : on renvoie les résultats de l'autre (200). Les deux en panne → 502 avec le message TMDB (comme aujourd'hui).
- **Bouton favori sur un anime** : masqué pour l'instant (le modèle « favori » est basé sur l'id TMDB). Il reviendra avec le nouveau modèle de listes (étape 4). Les anime affichent à la place un lien « Voir la fiche ».
- **Note AniList** : `averageScore` (sur 100) divisé par 10 pour s'afficher comme la note TMDB (★ 8.7).

## Review Focus

1. **AniList en panne ou 429 pendant une recherche** → les résultats TMDB s'affichent quand même. Test : tâche 2.
2. **Anime absent de la liste Fribb mais trouvé des deux côtés** (ex. un anime récent) → un seul résultat, celui d'AniList, grâce au titre + année. Test : tâche 2.
3. **Film d'animation non japonais** (ex. « Vice-Versa ») portant le même titre qu'un anime → **jamais** retiré. Test : tâche 2.
4. **Titre AniList sans anglais** (`english: null`) → le titre romaji est utilisé partout, pas de « null ». Test : tâche 1.
5. **Recherche répétée** → AniList n'est pas réinterrogé pendant 10 min. (Pas de test : même mécanique de cache que la recherche TMDB, déjà testée.)

---

## Format d'un résultat de recherche

```js
// SearchResult (le format actuel `Media` + source)
{
  source: 'tmdb' | 'anilist',
  id: number,               // id TMDB ou AniList selon source
  type: 'movie' | 'tv' | 'anime',
  title: string,
  overview: string,         // AniList : description sans balises HTML
  releaseDate: string|null, // 'AAAA-MM-JJ' ou 'AAAA' si AniList ne connaît que l'année
  rating: number|null,      // sur 10
  poster: string|null,
}
```

---

### Task 1 : Recherche AniList

**Files :**
- Modify : `backend/src/services/anilist.service.js`
- Test : `backend/tests/anilist.spec.js`

**Interfaces :**
- Produces : `searchAnime(q: string): Promise<{success: true, media: SearchResult[], titles: Map<number, string[]>} | {success: false, msg: string}>`
  - Requête `Page(perPage: 10) { media(search: $q, type: ANIME, sort: SEARCH_MATCH) { id title{romaji english native} coverImage{large} startDate{year month day} averageScore description(asHtml: false) } }`.
  - `title = english ?? romaji` ; `titles` (pour la détection de doublons) = liste de `english`, `romaji` non nuls, par id.
  - `releaseDate` : `AAAA-MM-JJ` si année, mois et jour connus, sinon `AAAA`, sinon `null`. `rating = averageScore / 10` ou `null`. `overview` : `description` sans balises (`<br>`, `<i>`…).
  - Cache mémoire 10 min par mot-clé en minuscules, max 500 entrées (même mécanique que `searchMedia`).
  - Réponse non `ok` → `{success: false, msg: 'AniList a répondu <status>'}`.

- [ ] **Step 1 : test qui échoue** :
  - `normalise les résultats d’une recherche` : un résultat `{id: 154587, title: {romaji: 'Sousou no Frieren', english: null}, startDate: {year: 2023, month: 9, day: 29}, averageScore: 90, description: 'Une elfe<br>voyage.'}` → `{source: 'anilist', id: 154587, type: 'anime', title: 'Sousou no Frieren', releaseDate: '2023-09-29', rating: 9, overview: 'Une elfe voyage.'}` (couvre aussi Review Focus 4).
- [ ] **Step 2 :** `cd backend && npx vitest run tests/anilist.spec.js` → FAIL (`searchAnime` absent).
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** relancer → PASS.
- [ ] **Step 5 :** `git commit -m "FEAT(anilist): recherche d'anime sur AniList avec cache"`

---

### Task 2 : Recherche unifiée et doublons

**Files :**
- Modify : `backend/src/services/tmdb.service.js` (`toMedia` ajoute `source: 'tmdb'` ; `searchMedia` renvoie aussi les champs bruts utiles aux doublons)
- Create : `backend/src/services/search.service.js`
- Modify : `backend/src/routes/media.routes.js` (`/search` appelle `searchAll`)
- Modify : `backend/openapi.yaml` (schéma `Media` : `source`, `type` + `anime`, description de la route)
- Test : `backend/tests/search.spec.js` ; mise à jour de `backend/tests/media.spec.js` (les résultats attendus contiennent `source: 'tmdb'`)

**Interfaces :**
- Consumes : `searchAnime` (tâche 1), `searchMedia` (existant), `findAnilistForTmdb` (étape 2, `mapping.service.js`).
- Produces :
  - `searchMedia(q)` renvoie désormais `{success, media, raw: Map<number, {genreIds: number[], originalLanguage: string}>}` (clé = id TMDB) — `media` inchangé à part `source`.
  - `normalizeTitle(title: string): string` (exportée pour les tests) — minuscules, accents retirés (`normalize('NFD')`), tout ce qui n'est pas lettre/chiffre retiré.
  - `searchAll(q): Promise<{success: true, media: SearchResult[]} | {success: false, msg}>` — `Promise.allSettled` sur les deux recherches ; pour chaque résultat TMDB `tv` : retiré si `findAnilistForTmdb(id)` contient un id présent dans les résultats AniList (`high`), ou si doublon `medium` (règle des Décisions) ; puis alternance TMDB/AniList.

- [ ] **Step 1 : tests qui échouent** (`search.spec.js`, `fetch` simulé par URL comme dans `works.spec.js`, base vidée avant chaque test) :
  - `retire le doublon TMDB d’un anime connu de la liste` : TMDB Frieren `tv` id 209867, AniList Frieren id 154587, Fribb relie 154587 ↔ 209867 → un seul résultat, `source: 'anilist'`.
  - *(Review Focus 2)* `retire le doublon TMDB par titre et année` : liste Fribb vide ; TMDB `{id: 1, media_type: 'tv', name: 'Frieren', original_name: 'Sousou no Frieren', first_air_date: '2023-09-29', genre_ids: [16], original_language: 'ja'}` ; AniList Frieren 2023 → un seul résultat AniList.
  - *(Review Focus 3)* `garde un film d’animation non japonais` : TMDB « Vice-Versa » `genre_ids: [16]`, `original_language: 'en'`, AniList au même titre normalisé et même année → les deux restent.
  - *(Review Focus 1)* `AniList en panne → résultats TMDB seuls` : AniList 429 → uniquement `source: 'tmdb'`.
  - Route (`media.spec.js`) : adapter le test existant `renvoie les films et séries au format de l’application` (résultats avec `source: 'tmdb'`, AniList simulé vide).
- [ ] **Step 2 :** `npx vitest run tests/search.spec.js tests/media.spec.js` → FAIL.
- [ ] **Step 3 :** implémenter, documenter dans `openapi.yaml`.
- [ ] **Step 4 :** `npm run docs:lint` → valide ; `npm run test:coverage` → vert.
- [ ] **Step 5 :** `git commit -m "FEAT(search): recherche unifiée TMDB + AniList sans doublons"`

---

### Task 3 : Affichage dans le front

**Files :**
- Modify : `frontend/src/views/SearchView.vue`, `frontend/src/components/MediaCard.vue` (libellé du type)

**Interfaces :**
- Consumes : `SearchResult` (tâche 2).
- Produces : clé de résultat `` `${source}-${type}-${id}` `` ; libellés de type : `movie → Film`, `tv → Série`, `anime → Anime`.

- [ ] **Step 1 :** implémenter (pas de test front). Libellé « Anime » sur les cartes AniList ; pas de bouton favori sur un anime, un lien « Voir la fiche » à la place, qui pointe vers `/api/media/anilist/<id>` pour l'instant (la page fiche viendra avec l'onglet En cours, étape 5).
- [ ] **Step 2 :** `cd frontend && npm run lint && npm run build` → OK, et `git diff --exit-code` après le lint (la CI refuse du code non linté).
- [ ] **Step 3 :** `git commit -m "FEAT(search): anime dans les résultats de recherche"`

---

## Vérification finale

- `cd backend && npm run test:coverage && npm run docs:lint`
- `cd frontend && npm run lint && npm run build`
- À la main : `npm run dev` (back + front), chercher « frieren » → un seul Frieren (AniList), libellé « Anime » ; chercher « the bear » → résultats TMDB.
