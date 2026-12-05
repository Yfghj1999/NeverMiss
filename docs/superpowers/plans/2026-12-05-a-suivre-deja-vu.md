# Étape 6 — À suivre, Déjà vu et passages automatiques : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** un onglet « À suivre » pour ce qui n'est pas encore sorti ; les œuvres passent d'une liste à l'autre au bon moment : la diffusion commence → En cours (d'elle-même) ; dernier épisode d'une œuvre terminée vu → l'app propose de la noter → Déjà vu ; une suite existe → l'app propose de l'ajouter à À suivre.

**Architecture :** le back réutilise le calcul de progression de l'étape 5. Une entrée À suivre qui a des épisodes sortis à voir (`available > 0`) passe en En cours au chargement des listes (`GET /me/waiting` et `GET /me/watching`) ; `progress` gagne `finished`. Le front ajoute la page À suivre et, sur En cours, le bouton « Terminé — noter » et la proposition de suite. Les écritures restent `POST`/`PATCH`/`DELETE /me/entries` (étape 4).

**Tech Stack :** Node 24 (ESM), Express 4, Vitest + Supertest ; Vue 3.

**Spec :** [docs/specs/nevermiss-suivi-sorties.md](../../specs/nevermiss-suivi-sorties.md) §2, §2 bis (fin d'une œuvre, À suivre → En cours), §3 (étape 6), §7 (question 5 : À suivre ne garde que ce qui n'est pas encore sorti).

## Global Constraints

- Statuts : `watching` (En cours), `waiting` (À suivre), `watched` (Déjà vu).
- Les ajouts restent manuels (spec §2) : l'app **propose** (noter, ajouter la suite), seul le passage À suivre → En cours est automatique — c'est moi qui avais mis l'œuvre à suivre.
- Limite AniList 30 req/min : fiches via `getWork` (cache 6 h).
- **Tests minimum** : pas de test front ; au back, le passage automatique (une entrée qui démarre passe en En cours, une qui n'a pas démarré reste) et le calcul `finished`.
- Messages en français, `{ "error": "..." }` ; `openapi.yaml` valide ; commits sur `main`.

## Décisions de ce plan

- **« A démarré » = des épisodes sortis à voir** (`computeProgress(...).available > 0`). Une seule règle pour tous les cas : suite d'anime ajoutée à l'ép. 0 (démarre à la sortie de l'ép. 1), série mise à suivre après la saison 4 (démarre à la sortie de la saison 5). L'entrée garde sa progression ; seul le statut change. Un film n'a pas de progression : il ne bouge jamais tout seul.
- **Quand** : au chargement de `GET /me/waiting` **et** de `GET /me/watching` (l'app n'a pas de tâche de nuit tant qu'elle n'est pas hébergée, spec §3 : « rafraîchies à l'ouverture de l'app »). Un GET qui modifie la base n'est pas pur REST, mais c'est le seul moment où l'app tourne ; documenté dans l'OpenAPI.
- **`finished`** (nouveau champ de `progress`) : fiche `status === 'finished'` et `available === 0` (plus rien de sorti à voir, plus rien à venir). Inconnu (`work: null`) → `false`.
- **Fin d'une œuvre (front)** : si `finished`, la carte En cours affiche « Terminé — noter » à la place de « ✓ ép. N » → modale note/commentaire (celle de Déjà vu) → `PATCH {status: 'watched', rating, comment}`. Puis, si la fiche a des suites (`work.sequels`, anime seulement), un bandeau propose chacune : « À suivre » → `POST {source: 'anilist', sourceId, type: 'anime', title, status: 'waiting'}` (sans affiche : la relation AniList n'en donne pas), ou « Non merci ». Une suite déjà sortie part elle aussi en À suivre et passera en En cours au prochain chargement : une seule règle.
- **Série terminée sur TMDB mais saison suivante annoncée ailleurs** : hors périmètre (TMDB ne donne pas de suites).
- **Recherche** : pour une série ou un anime, le bouton dépend de la date de sortie : future ou inconnue → « À suivre » (`waiting`), sinon « Je regarde » (`watching`). Les films gardent seulement « + Déjà vu ».
- **Retirer** une œuvre : bouton « Retirer » (double clic de confirmation, comme Déjà vu) sur En cours et À suivre — sans lui, une série abandonnée resterait pour toujours.
- **Navigation** dans l'ordre de la spec : En cours, À suivre, Déjà vu, Recherche.
- **Modale** : elle affiche « Anime » pour un anime (au lieu de « Film », minor différée de l'étape 4), puisqu'elle sert maintenant à la fin de chaque anime. Libellés partagés avec `MediaCard`.

## Review Focus

1. **Suite d'anime annoncée** (À suivre, ép. 0, AniList `NOT_YET_RELEASED`) → reste dans À suivre. Test : tâche 1.
2. **La suite commence** (l'ép. 1 est sorti) → apparaît dans `GET /me/watching`, statut `watching` en base. Test : tâche 1.
3. **Anime terminé, tout vu** → `finished: true` ; **anime terminé avec des épisodes à voir** → `finished: false`. Test : tâche 1.
4. **Fiche indisponible** pour une entrée À suivre → elle reste à suivre (pas de passage sur une info absente). Couvert par la règle `available > 0` (`available: null`), pas de test dédié.
5. **Suite déjà dans les listes** (409) → le bandeau la considère ajoutée, sans erreur. Front, pas de test.

---

### Task 1 : Passage automatique et fin d'œuvre (back)

**Files :** modify `backend/src/services/watching.service.js`, `backend/src/routes/entries.routes.js` (`GET /waiting`), `backend/openapi.yaml` (route `/me/waiting`, `Progress.finished`, description de `/me/watching`) ; test `backend/tests/watching.spec.js`.

**Interfaces :**
- Consumes : `computeProgress`, `sortWatching`, `getWork` (étape 5), `updateEntry(userId, entryId, data)` (étape 4).
- Produces :
  - `computeProgress(entry, work) → { available, next, finished }` (`finished: boolean`).
  - `getWaiting(userId) → Promise<{entry, work, progress}[]>` : charge les entrées `waiting`, passe en `watching` celles qui ont démarré, renvoie les autres triées par `sortWatching`.
  - `getWatching(userId)` appelle `getWaiting` d'abord.
  - Route `GET /me/waiting` (derrière `requireUser`).

- [ ] **Step 1 : tests qui échouent** (`watching.spec.js`)
  - *(RF 3)* `fin d'œuvre : terminé seulement si tout est vu` : fiche `status: 'finished'`, 12 ép., dernier 12 → vu 12 : `finished: true` ; vu 10 : `finished: false`.
  - *(RF 1, 2)* `une suite À suivre passe en En cours quand elle démarre` : deux entrées `waiting` ép. 0 — AniList 1 (`RELEASING`, prochain ép. 2) et AniList 2 (`NOT_YET_RELEASED`, sans épisode) ; `fetch` AniList simulé selon l'id demandé, Fribb vide → `GET /me/watching` contient l'entrée 1 ; `GET /me/waiting` ne contient que l'entrée 2 ; l'entrée 1 a `status: 'watching'` en base.
- [ ] **Step 2 :** `cd backend && npx vitest run tests/watching.spec.js` (depuis `C:`) → FAIL.
- [ ] **Step 3 :** implémenter, documenter dans l'OpenAPI.
- [ ] **Step 4 :** suite complète + `npm run docs:lint` → vert.
- [ ] **Step 5 :** `git commit -m "FEAT(a-suivre): passage automatique À suivre → En cours, fin d'œuvre détectée"`

### Task 2 : Onglet À suivre, fin d'œuvre et proposition de suite (front)

**Files :** create `frontend/src/views/WaitingView.vue`, `frontend/src/constants.js` (`TYPE_LABELS`) ; modify `frontend/src/views/WatchingView.vue`, `frontend/src/views/SearchView.vue`, `frontend/src/components/FavoriteModal.vue`, `frontend/src/components/MediaCard.vue`, `frontend/src/router/index.js` (`/a-suivre`, nom `waiting`, protégée), `frontend/src/App.vue`, `README.md`.

- [ ] **Step 1 :** page À suivre (même présentation en lignes que En cours) : affiche, titre, « ép. 1 le <date> » ou « pas encore datée », mention de confiance, « Retirer » (double clic). Liste vide → « Rien à suivre. Les suites annoncées arrivent ici. »
- [ ] **Step 2 :** En cours : « Terminé — noter » si `progress.finished` (modale → `PATCH` statut `watched`, note, commentaire) ; bandeau de suites après la notation (« À suivre » / « Non merci », 409 = déjà ajoutée) ; « Retirer » (double clic).
- [ ] **Step 3 :** recherche : « À suivre » / « Je regarde » selon la date de sortie ; modale et carte : `TYPE_LABELS` partagés (« Anime ») ; navigation En cours, À suivre, Déjà vu, Recherche.
- [ ] **Step 4 :** `cd frontend && npm run lint && npm run build` → OK, `git diff --exit-code` ; vérification de l'API à la main (compte démo).
- [ ] **Step 5 :** README ; `git commit -m "FEAT(a-suivre): onglet À suivre, fin d'œuvre notée, suite proposée"`
