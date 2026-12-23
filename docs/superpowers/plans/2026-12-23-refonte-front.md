# Refonte du front et filtres de recherche Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every NeverMiss page the "Sombre épuré" style (violet accent), add the spotlight on En cours, and add 5 filters to the search.

**Architecture:** The new palette and the shared look go into global variables and classes in `main.css`: `.card`, `.chip`, `.badge`, buttons. Each page keeps its own `<style scoped>` for its layout only. The filter logic lives in a pure module, `src/searchFilters.js`, used by `SearchView`. The API is not touched.

**Tech Stack:** Vue 3 + Vite + Pinia, plain CSS. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-23-refonte-front-design.md`

## Global Constraints

- Palette, verbatim from the spec:
  - surfaces: background `#0d0e12`, surface `#15171d`, raised surface `#1c1e25`;
  - borders: `#22252e`, and `#2a2d37` for fields and chips;
  - text: `#eceef3`, secondary text `#9aa0ad`;
  - accent: `#8b7cff` with `#0d0e12` text on top, light accent `#b9b0ff`;
  - "confirmé" badge: `rgba(80,200,140,.14)` / `#5fd49b`;
  - doubt badge: `rgba(255,190,80,.14)` / `#f5bf5a`.
- System font everywhere (Bebas Neue is removed). Logo `never` + **`miss`** in violet, lowercase, weight 800.
- Card radius 14 px with a 1 px border; buttons 10 px; chips and badges fully rounded.
- Mobile first (~390 px). Up to 4–6 columns for the grids on a computer.
- **No front tests.** Checks: `npm run lint` and `npm run build` in `frontend/` (exit 0), plus a browser tour with screenshots (drivers in the scratchpad, demo account `alice@example.org` / `Passw0rd!`).
- No information may disappear:
  - confidence ("confirmé" / "à confirmer" / "en désaccord");
  - "source injoignable";
  - available episodes;
  - banners (sequel, catch-up);
  - the "Retirer" → "Confirmer ?" step.
- Marking an episode still takes **one click**.
- Comments in French that explain the why.

## Review Focus

1. **Spotlight**: it must be the same item as in the list, not an extra copy. Its "✓ Ép. N" must behave exactly like a card's button, and it must leave the list once the episode is clicked. No episode to watch → no spotlight. Checked in the Task 3 tour.
2. **Filters on 0 or 1 results**: the row shows as soon as there is at least one result. A filter that hides everything shows "Aucun résultat avec ces filtres" plus a "Réinitialiser les filtres" link, not a bare empty page. Checked in the Task 5 tour.
3. **Year**: a date can be `AAAA` or `AAAA-MM-JJ`, or missing. An empty bound means no bound. Once a bound is set, results without a date are hidden. Checked in the Task 5 tour.
4. **"Masquer mes listes" while logged out**: the chip is hidden, and the filter has no effect.
5. **On a phone (390 px)**: the navigation fits on one line (horizontal scroll allowed), nothing runs off the screen, and the buttons can be pressed with a thumb (≥ 40 px tall). Checked with 390 px screenshots in every task.

---

### Task 1: Base (variables, global elements, navigation)

**Files:**
- Modify: `frontend/src/assets/main.css` (full rewrite, same commented-section structure), `frontend/src/App.vue`

**Produces** (used by every following task):
- **Variables**: `--bg --surface --surface-2 --border --border-strong --text --text-muted --accent --accent-ink --accent-soft --ok-bg --ok --warn-bg --warn --error --radius-card (14px) --radius-btn (10px)`.
- **Global classes**:
  - `.card` (surface + border + 14 px radius);
  - `.chip` and `.chip.on` (accent background);
  - `.badge`, `.badge.ok`, `.badge.warn`;
  - buttons: `button` (accent), `.btn-ghost` (transparent, bordered), `.link-like` (looks like a link);
  - `.info`, `.error`, `.media-grid` (2 columns on mobile, `auto-fill minmax(150px,1fr)` from 600 px).
- **Navigation**: logo `never<b>miss</b>`, then tabs as pills (`.tab`, active tab = `router-link-active` with the raised-surface background): En cours, À suivre, Déjà vu, ⌕ Recherche. Then Déconnexion as a discreet `.link-like`, or Connexion. On mobile, the tab bar scrolls sideways (`overflow-x: auto`).

- [ ] **Step 1:** Rewrite `main.css` with the variables and classes from the Produces block. Remove the Google Fonts `@import`.
- [ ] **Step 2:** Rewrite `App.vue` (template + style) as described in the Produces block.
- [ ] **Step 3:** In `frontend`, run `npm run lint` then `npm run build`. Expected: exit 0 for both.
- [ ] **Step 4:** Screenshots at 390 px and 1280 px of `/en-cours` (logged in), backend + Vite started. Expected: new background, logo, pill tabs on one line. The pages themselves are not restyled yet.
- [ ] **Step 5:** Commit `STYLE(front): nouvelle base (palette, boutons, navigation)`.

### Task 2: Work cards (MediaCard) and rating dialog

**Files:**
- Modify: `frontend/src/components/MediaCard.vue`, `frontend/src/components/FavoriteModal.vue`

- **MediaCard**:
  - 2:3 poster, 10 px radius, title on one line (ellipsis), meta line "Type · année";
  - the type shows as a small pill (`.pill`);
  - the `badge` slot sits on the top-right corner of the poster;
  - the `actions` slot holds full-width buttons.

  Same props and same slots as today (`title poster type year`, slots `badge`, default, `actions`).
- **FavoriteModal**: dark semi-transparent backdrop, `.card` panel, 5 clickable stars in violet, comment field, buttons Annuler (`.btn-ghost`) and Enregistrer. Same props and events.

- [ ] **Step 1:** Restyle both components without touching their `<script>`, apart from template classes.
- [ ] **Step 2:** `npm run lint` + `npm run build`. Expected: exit 0.
- [ ] **Step 3:** Screenshots at 390 / 1280 px of `/deja-vu` and of the open rating dialog. Expected: grid of cards in the new style, readable dialog.
- [ ] **Step 4:** Commit `STYLE(front): cartes d'œuvre et fenêtre de notation`.

### Task 3: En cours, with the spotlight

**Files:**
- Modify: `frontend/src/views/WatchingView.vue`

- **Header**: "En cours" (h1) plus a line "N œuvres · M épisodes à voir". `M` = the sum of `progress.available > 0`; omit "· M …" if it is 0.
- **Spotlight**: `spotlight = computed(() => items.value.find((item) => (item.progress?.available ?? 0) > 0) ?? null)`. It is rendered at the top in a `.spotlight` block:
  - larger poster (≈ 82×118);
  - "À voir maintenant" label (light violet, uppercase);
  - title, status line and badges, same buttons.

  The list below shows `items` **without** the spotlight item (`item !== spotlight`). The status line, the "vu : …" catch-up, the summary and the buttons come from **the same template fragment** for both: extract the inside of a row into a sub-component or into a shared `<template>`, so there is no duplication.
- **Rows**: `.card` with poster 58×84, title, status line, badges (`.badge.ok` for confirmé, `.badge.warn` for doubt / stale), main button on the right (one tap).
- **Sequel banner and "Terminé — noter"**: `.card` with the accent border.

- [ ] **Step 1:** Restyle and add the spotlight as described above. Do not change the data logic (`load`, `markNext`, `finish`, and so on).
- [ ] **Step 2:** `npm run lint` + `npm run build`. Expected: exit 0.
- [ ] **Step 3:** Tour with the demo account, at 390 and 1280 px. Click "✓" on the spotlight, then check:
  - (a) the number of episodes left drops, or the work leaves the spotlight;
  - (b) the summary still shows;
  - (c) the "vu : …" catch-up works, and Esc closes it.

  Expected: no JS error.
- [ ] **Step 4:** Commit `STYLE(front): En cours avec mise en avant`.

### Task 4: À suivre and Déjà vu

**Files:**
- Modify: `frontend/src/views/WaitingView.vue`, `frontend/src/views/WatchedView.vue`

- **À suivre**: the same `.card` rows as En cours (poster, title, status, badges), with "Retirer" as a `.link-like`.
- **Déjà vu**: header with a counter. The search field and the sort `<select>` sit in a row that wraps on mobile. The `.media-grid` of `MediaCard` keeps its violet stars, its comment, and its Modifier / Retirer buttons.

- [ ] **Step 1:** Restyle both pages. No change to the logic.
- [ ] **Step 2:** `npm run lint` + `npm run build`. Expected: exit 0.
- [ ] **Step 3:** Screenshots at 390 / 1280 px. Check the 3-second "Retirer" → "Confirmer ?" step on Déjà vu.
- [ ] **Step 4:** Commit `STYLE(front): À suivre et Déjà vu`.

### Task 5: Search + filters

**Files:**
- Create: `frontend/src/searchFilters.js`
- Modify: `frontend/src/views/SearchView.vue`

**Produces** (`searchFilters.js`, pure, no Vue):
- `DEFAULT_FILTERS = { type: 'all', released: false, upcoming: false, hideListed: false, sort: 'relevance', yearFrom: '', yearTo: '' }`.
- `isUpcoming(result, today = new Date()): boolean`. Same rule as `followStatus` in `SearchView` today: `upcoming` is true, or the date is in the future or missing. Move that rule here and make `followStatus` use it.
- `applyFilters(results, filters, listedKeys: Set<string>, keyOf: (r) => string): object[]`. Returns a **new** list:
  - `type` ≠ `'all'` → `r.type === type` (`movie` / `tv` / `anime`);
  - `released` alone → `!isUpcoming(r)`, `upcoming` alone → `isUpcoming(r)`, both or neither → no filter;
  - `hideListed` → removes the results whose `keyOf(r)` is in `listedKeys`;
  - year: `Number(releaseDate.slice(0, 4))` compared with `yearFrom` / `yearTo` when they are not empty. Once a bound is set, a result without a date is removed;
  - `sort`:
    - `'relevance'`: order received;
    - `'rating'`: `rating` descending, `null` last;
    - `'recent'`: `releaseDate` descending as a string, missing dates last.
- `isDefault(filters): boolean`.

**SearchView:**
- A large search field (`.card`-style field) with the button.
- The chips show as soon as `results.length > 0`:
  - Tout / Films / Séries / Anime;
  - separator, Sorti, À venir;
  - separator, "Masquer mes listes" (only when `auth.isLoggedIn`);
  - separator, sort `<select>` (Pertinence / Note / Plus récent), and two number fields « de » / « à » for the year (`min=1900`, `max=2100`, width ≈ 5 ch).
- Displayed list: `shown = computed(() => applyFilters(results.value, filters, favoriteKeys.value, keyOf))`.
- When `!isDefault(filters)` and `shown.length < results.length`: show "N résultats sur M · Réinitialiser les filtres".
- `shown.length === 0` while `results.length > 0`: show "Aucun résultat avec ces filtres" + Réinitialiser.
- `filters` (a `reactive`) is **kept** between two searches.
- The catch-up banner and the "Je regarde / À suivre / + Déjà vu" buttons stay as they are, in the new style.

- [ ] **Step 1:** Write `searchFilters.js` (Produces block) and move the `followStatus` rule into it.
- [ ] **Step 2:** Rewrite the `SearchView` template and style, and wire up `shown`.
- [ ] **Step 3:** `npm run lint` + `npm run build`. Expected: exit 0.
- [ ] **Step 4:** Tour, searching for "frieren":
  - Anime → only anime;
  - À venir → only the upcoming season;
  - "Masquer mes listes" hides what the demo account follows;
  - Note sort, highest first;
  - year from 2000 → the old films disappear;
  - a filter that hides everything → message + Réinitialiser, which brings everything back;
  - a second search keeps the filters.

  Screenshots at 390 / 1280 px. Expected: no JS error.
- [ ] **Step 5:** Commit `FEAT(recherche): filtres type, sortie, mes listes, tri, année`.

### Task 6: Home, login, deployment

**Files:**
- Modify: `frontend/src/views/HomeView.vue`, `frontend/src/views/AuthView.vue`, `docs/specs/nevermiss-suivi-sorties.md` (§3 bis, one line)

- **Home**: the logo in large, the line "Les sorties de tes séries et anime, sans en rater une.", and the Rechercher / Connexion buttons (or Mes séries en cours when logged in).
- **Login**: a centered `.card` form, fields in the new style, error in `.error`.

- [ ] **Step 1:** Restyle both pages.
- [ ] **Step 2:** `npm run lint` + `npm run build`. Expected: exit 0. Then a final tour of all pages at 390 / 1280 px. Expected: no JS error, no page in the old style.
- [ ] **Step 3:** Spec §3 bis: front redesign (date) + filters. Commit `STYLE(front): accueil et connexion`.
- [ ] **Step 4:** Final review (fresh reviewer), fixes, then deployment after Edouard pushes (`bash deploy.sh`) and a smoke check on `https://nevermiss.emaigne.fr`.
