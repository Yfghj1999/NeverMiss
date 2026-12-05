# Étape 4 — Nouveau modèle de listes : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** les favoris deviennent des **entrées de liste** : une par œuvre suivie (TMDB ou AniList), avec un statut (En cours / À suivre / Déjà vu), une progression, une note et un commentaire. Les favoris existants deviennent des entrées « Déjà vu ».

**Architecture :** le modèle Prisma `Favorite` est remplacé par `Entry` (migration SQL qui recopie les données), `/me/favorites` devient `/me/entries`, même découpage `routes/ → services/ → database/`. Le front garde ses pages : « Mes favoris » devient « Déjà vu », et la recherche ajoute aussi les anime.

**Spec :** [docs/specs/nevermiss-suivi-sorties.md](../../specs/nevermiss-suivi-sorties.md) §2, §2 bis, §3 (étape 4).

## Global Constraints

- Statuts (API) : `watching` (En cours), `waiting` (À suivre), `watched` (Déjà vu).
- Une entrée par utilisateur et par œuvre : unique `(userId, source, type, sourceId)` (TMDB numérote films et séries séparément).
- `source = 'anilist'` ⇔ `type = 'anime'` ; `source = 'tmdb'` ⇔ `type ∈ {movie, tv}`.
- Note 0-5 (0 = pas de note), commentaire ≤ 280 caractères (règles actuelles des favoris).
- **Tests minimum** : pas de test front ; au back, l'isolation entre utilisateurs, le doublon (409), le filtre par statut, la modification de la progression.
- Messages d'erreur en français, format `{ "error": "..." }` ; `openapi.yaml` valide ; commits sur `main`.

## Décisions de ce plan

- **`/me/favorites` disparaît** au profit de `/me/entries` (pas de compatibilité : un seul client, le front, mis à jour dans la même étape).
- **Migration des données** : SQL écrit à la main dans la migration Prisma (`INSERT INTO Entry … SELECT … FROM Favorite` avant de supprimer `Favorite`), vérifiée à la main sur la base de dev (qui contient les favoris du compte de démo).
- **Seed** : les favoris de démo deviennent des entrées `watched`, plus une entrée `watching` (Kusuriya S3, AniList 195516, vu jusqu'à l'ép. 10) pour préparer l'étape 5.
- **Front, minimal** : la page « Mes favoris » devient « Déjà vu » (`/deja-vu`, `/favorites` redirige) et affiche les entrées `watched`. Dans la recherche, le bouton devient « + Déjà vu » et marche aussi pour les anime ; le lien « Voir la fiche » reste sur les anime. Les onglets En cours et À suivre viennent aux étapes 5 et 6.

## Modèle

```prisma
model Entry {
  id               Int      @id @default(autoincrement())
  userId           Int
  user             User     @relation(fields: [userId], references: [id])
  source           String   // 'tmdb' | 'anilist'
  sourceId         Int
  type             String   // 'movie' | 'tv' | 'anime'
  title            String
  poster           String?
  status           String   // 'watching' | 'waiting' | 'watched'
  progressSeason   Int?     // séries TMDB ; null pour un anime (une saison = une œuvre)
  progressEpisode  Int      @default(0)  // dernier épisode vu
  rating           Int      @default(0)
  comment          String   @default("")
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt
  @@unique([userId, source, type, sourceId])
}
```
(`User.favorite` devient `User.entries`.)

## API

| Méthode | Route | Corps / paramètres | Réponses |
|---|---|---|---|
| GET | `/me/entries` | `?status=` facultatif | 200 liste (plus récentes d'abord) |
| POST | `/me/entries` | `{source, sourceId, type, title, poster?, status, rating?, comment?, progressSeason?, progressEpisode?}` | 201 entrée · 409 `Cette œuvre est déjà dans vos listes` |
| PATCH | `/me/entries/:id` | au moins un de `status, rating, comment, progressSeason, progressEpisode` | 200 entrée · 404 `Entrée non trouvée` |
| DELETE | `/me/entries/:id` | — | 204 · 404 `Entrée non trouvée` |

Toutes protégées par `authenticate` (401 sans token), comme aujourd'hui.

---

### Task 1 : Modèle, migration, fonctions de base

**Files :** `backend/database/prisma/schema.prisma`, nouvelle migration `entries` (`npx prisma migrate dev --create-only --name entries`, puis SQL complété à la main), `backend/database/database.js` (région favoris → entrées), `backend/database/scripts/seed.mjs`.

**Produces (database.js) :** `createEntry(userId, data)`, `getEntriesByUserId(userId, status?)`, `updateEntry(userId, entryId, data) → entrée|null`, `deleteEntryById(userId, entryId) → {count}`. Les anciennes fonctions favoris sont supprimées.

- [ ] **Step 1 :** modèle + migration créée sans être appliquée ; compléter le SQL pour recopier `Favorite` → `Entry` (`source='tmdb'`, `sourceId=tmdbId`, `status='watched'`, `updatedAt=createdAt`) avant le `DROP TABLE "Favorite"`.
- [ ] **Step 2 :** sur la base de dev : compter les favoris avant (`sqlite3` ou Prisma Studio), `npx prisma migrate dev`, vérifier que le même nombre d'entrées `watched` existe avec les mêmes titres.
- [ ] **Step 3 :** fonctions `database.js` + seed ; `npm run seed` deux fois → pas de doublon, l'entrée `watching` Kusuriya existe.
- [ ] **Step 4 :** `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` → 0.
- [ ] **Step 5 :** `git commit -m "FEAT(db): entrées de liste à la place des favoris, avec migration des données"`

### Task 2 : Routes `/me/entries`

**Files :** créer `backend/src/schemas/entry.schemas.js`, `backend/src/services/entries.service.js`, `backend/src/routes/entries.routes.js` ; supprimer `favorite.schemas.js`, `favorites.service.js`, `favorites.routes.js` ; `backend/src/app.js` (monte `entries.routes`) ; `backend/openapi.yaml` (remplace les routes et schémas favoris) ; `.github/workflows/ci.yml` (appels de fumée `/me/favorites` → `/me/entries`) ; tests : `backend/tests/favorites.spec.js` → `backend/tests/entries.spec.js`.

**Consumes :** fonctions de la tâche 1. **Produces :** l'API du tableau ci-dessus.

- [ ] **Step 1 : tests qui échouent** (`entries.spec.js`, adapter les 7 tests existants des favoris + 2 nouveaux) :
  - `refuse de lister sans utilisateur authentifié` → 401.
  - `retourne uniquement les entrées de l’utilisateur authentifié`.
  - `ajoute une entrée` (anime AniList `watching`, `progressEpisode: 3`) → 201, champs renvoyés.
  - `signale un conflit si l’œuvre est déjà dans les listes` → 409.
  - `ne supprime pas l’entrée d’un autre utilisateur` → 404, entrée toujours en base.
  - `modifie la progression et le statut` : PATCH `{progressEpisode: 4, status: 'watched'}` → 200, valeurs à jour.
  - `ne modifie pas l’entrée d’un autre utilisateur` → 404.
  - `filtre par statut` : une `watching` + une `watched` → `GET /me/entries?status=watching` n'en renvoie qu'une.
  - `refuse un anime venant de TMDB` : `{source: 'tmdb', type: 'anime'}` → 400.
- [ ] **Step 2 :** `npx vitest run tests/entries.spec.js` → FAIL.
- [ ] **Step 3 :** schémas Zod, service (contrat actuel : `null` = doublon / introuvable), routes, `app.js`, OpenAPI, CI.
- [ ] **Step 4 :** `npm run test:coverage && npm run docs:lint` → vert.
- [ ] **Step 5 :** `git commit -m "FEAT(listes): routes /me/entries à la place de /me/favorites"`

### Task 3 : Front

**Files :** `frontend/src/views/FavoritesView.vue` → `frontend/src/views/WatchedView.vue`, `frontend/src/router/index.js`, `frontend/src/App.vue`, `frontend/src/views/SearchView.vue`, `README.md`.

- [ ] **Step 1 :** « Déjà vu » : liste `GET /api/me/entries?status=watched`, modification et suppression via `/api/me/entries/:id` ; route `/deja-vu` (nom `watched`), `/favorites` redirige ; lien de navigation « Déjà vu ».
- [ ] **Step 2 :** recherche : clé `` `${source}-${type}-${id}` `` ; les entrées de l'utilisateur (tous statuts) grisent le bouton « Dans mes listes » ; « + Déjà vu » ouvre la modale (note, commentaire) puis `POST /api/me/entries` avec `{source, sourceId: id, type, title, poster, status: 'watched', rating, comment}` — pour les anime aussi.
- [ ] **Step 3 :** `npm run lint && npm run build` → OK, `git diff --exit-code` après le lint ; vérification à la main (compte démo : Déjà vu affiche les anciens favoris ; ajouter un anime depuis la recherche).
- [ ] **Step 4 :** README (fonctionnalités, structure, routes) ; `git commit -m "FEAT(listes): page Déjà vu et ajout d'anime depuis la recherche"`
