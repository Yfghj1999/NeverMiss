# Étape 7 — Rattrapage à l'ajout : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** quand j'ajoute une œuvre que j'ai vue, l'app me prévient de ce qui est déjà sorti après : « attention, la saison 3 est déjà sortie il y a un an », « la suite Frieren 2nd Season est sortie en 2026 » — et me laisse la mettre en cours en un clic.

**Architecture :** une fonction pure `computeCatchUp(work, now)` calcule les avertissements à partir de la fiche fusionnée (suites AniList déjà sorties ; dernière saison TMDB déjà commencée). La route `GET /media/:source/:id` les ajoute à la réponse (`catchUp`), calculés à chaque appel (la date « maintenant » ne doit pas venir du cache). Le front appelle cette route juste après un ajout à Déjà vu et affiche un bandeau.

**Spec :** [docs/specs/nevermiss-suivi-sorties.md](../../specs/nevermiss-suivi-sorties.md) §3 (étape 7), §4 (« rattrapage à l'ajout »), §1 (pourquoi : découvrir trop tard qu'une saison est sortie depuis un an).

## Global Constraints

- Ajouts manuels (spec §2) : l'app **prévient et propose**, elle n'ajoute rien d'elle-même.
- **Tests minimum** : pas de test front ; au back, `computeCatchUp` (ce qui casserait sans bruit : signaler une suite pas encore sortie, ou rater une saison sortie).
- Messages en français ; `openapi.yaml` valide ; commits sur `main`.

## Décisions de ce plan

- **Quand** : après « + Déjà vu » depuis la recherche, pour une série ou un anime. C'est le cas de la spec : j'enregistre ce que j'ai vu, l'app me dit que la suite existe. Après « Je regarde » / « À suivre », l'œuvre est déjà suivie par En cours et À suivre : pas d'avertissement.
- **Anime** : chaque suite directe (`work.sequels`) au statut AniList `RELEASING` ou `FINISHED` → `{kind: 'sequel', id, title, status, startYear}`. AniList ne donne que l'année de début : « sortie en 2026 ». Les suites seulement annoncées ne sont pas des rattrapages (l'étape 6 les propose déjà en fin d'œuvre).
- **Série TMDB** : la saison la plus récente déjà commencée (`seasons[].airDate ≤ maintenant`), si ce n'est pas la saison 1 → `{kind: 'season', number, airDate}`. Pour ça, `seasons` gagne `airDate` (date de début TMDB, `null` si inconnue).
- **Bouton du bandeau** : suite → « Je regarde » (`POST` entrée AniList `watching`, ép. 0) ; saison → « Je regarde la saison N » (`PATCH` de l'entrée qu'on vient de créer : `status: 'watching'`, `progressSeason: N`, `progressEpisode: 0` ; si j'ai aussi raté la saison d'avant, je corrige sur la carte En cours). « Fermer » sinon.
- **Fiches en cache sans `airDate`** (≤ 6 h après la mise à jour) : pas d'avertissement de saison. Transitoire, accepté.

## Review Focus

1. **Suite annoncée seulement** (`NOT_YET_RELEASED`) → pas d'avertissement. Test : tâche 1.
2. **Saison 3 qui commence dans un mois** → l'avertissement parle de la saison 2, pas de la 3. Test : tâche 1.
3. **Série d'une seule saison** → pas d'avertissement. Test : tâche 1.
4. **La fiche ne répond pas** après l'ajout → l'ajout reste réussi, pas de bandeau, pas d'erreur affichée. Front, pas de test.
5. **Film** → aucun appel de fiche. Front, pas de test.

---

### Task 1 : Avertissements de rattrapage (back)

**Files :** create `backend/src/services/catchup.service.js` ; modify `backend/src/services/tmdb.service.js` (`seasons[].airDate`), `backend/src/routes/media.routes.js` (`catchUp` dans la réponse de `GET /:source/:id`), `backend/openapi.yaml` (`Work.catchUp`, `CatchUpNotice`, `seasons[].airDate`) ; test `backend/tests/catchup.spec.js`.

**Produces :** `computeCatchUp(work, now = new Date()) → CatchUpNotice[]` (pure), avec `CatchUpNotice = {kind: 'sequel', id, title, status, startYear} | {kind: 'season', number, airDate}`.

- [ ] **Step 1 : tests qui échouent** (`catchup.spec.js`, `now = 2026-12-05`)
  - *(RF 1)* `anime : signale seulement les suites sorties` : suites `FINISHED` (id 1), `RELEASING` (id 2), `NOT_YET_RELEASED` (id 3) → kinds `sequel`, ids `[1, 2]`.
  - *(RF 2)* `série : signale la dernière saison déjà commencée` : S1 2023-06-01, S2 2025-06-25, S3 2027-01-10 → `[{kind: 'season', number: 2, airDate: '2025-06-25'}]`.
  - *(RF 3)* `série d'une seule saison : rien à signaler` : S1 2023-06-01 → `[]`.
- [ ] **Step 2 :** `cd backend && npx vitest run tests/catchup.spec.js` (depuis `C:`) → FAIL.
- [ ] **Step 3 :** implémenter, documenter.
- [ ] **Step 4 :** suite complète + `npm run docs:lint` → vert.
- [ ] **Step 5 :** `git commit -m "FEAT(rattrapage): avertissements de ce qui est déjà sorti (catchUp)"`

### Task 2 : Bandeau de rattrapage dans la recherche (front)

**Files :** modify `frontend/src/views/SearchView.vue`, `README.md`.

- [ ] **Step 1 :** après un « + Déjà vu » réussi (201, pas 409) d'une série ou d'un anime : `GET /api/media/:source/:id` ; erreur → rien. `catchUp` non vide → bandeau en haut des résultats :
  - suite : « Attention : la suite <titre> est déjà sortie (2026) » / « … est en diffusion » + « Je regarde » ;
  - saison : « Attention : la saison N de <titre> est sortie le <date> (il y a <durée>) » + « Je regarde la saison N » ;
  - « Fermer ». Après un clic : « ✓ dans En cours ». 409 sur une suite = déjà dans mes listes, considérée comme faite.
  - Durée : « il y a N jours / mois / an(s) » (`Intl.RelativeTimeFormat('fr', { numeric: 'auto' })`).
- [ ] **Step 2 :** `cd frontend && npm run lint && npm run build` → OK, `git diff --exit-code` ; vérification de l'API à la main.
- [ ] **Step 3 :** README ; `git commit -m "FEAT(rattrapage): bandeau après un ajout à Déjà vu"`
