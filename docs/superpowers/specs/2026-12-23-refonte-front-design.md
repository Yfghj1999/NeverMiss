# Front redesign and search filters — design

Date: 23/12/2026. Choices made with Edouard in the browser (visual companion).
Mockups: `.superpowers/brainstorm/7537-1798041406/content/` (not versioned).

## 1. Intent

The current front looks like a school project: dark burgundy, bright red, Bebas Neue. Edouard wants something **modern**.
Nothing changes in how the app is used. Every rule already in place stays as it is: "✓ Ép. N" in one click, catch-up, banners, confidence.
Search gets **filters** so you can find a work fast (for example "frieren" without the German films).

## 2. Goals, non-goals, anti-goals

- **Goals**
  - A consistent new look across **all** pages: login, home, En cours, À suivre, Déjà vu, search, and the rating dialog.
  - Comfortable on a phone.
  - The 5 search filters.
- **Non-goals**
  - No change to the API or the backend.
  - No new features.
  - No light theme.
- **Anti-goals**
  - Things that would make it a failure even if it technically works:
    - one extra click to mark an episode;
    - information that disappears (confidence, "source injoignable", available episodes);
    - a generic "library" look;
    - CSS nobody can understand anymore.

## 3. Approaches

1. **Restyle with what we already have** (Edouard's choice): new variables in `main.css`, styles rewritten page by page, and a few shared components. No new dependency, and the CSS stays commented.
2. Tailwind CSS: faster to write, but a new way of writing, and every template gets loaded with classes.
3. A component library (PrimeVue, Vuetify): heavy, with a generic look, which is the opposite of what he wants.

## 4. Visual direction (decided)

**Direction A, "Sombre épuré"**, with **C's spotlight** on En cours.

- **Palette** (to put in the `main.css` variables):

  | Role | Value |
  |---|---|
  | Background | `#0d0e12` |
  | Surface (cards) | `#15171d` |
  | Raised surface (active tab, hover) | `#1c1e25` |
  | Border | `#22252e`, with `#2a2d37` on fields and chips |
  | Text | `#eceef3` |
  | Secondary text | `#9aa0ad` |
  | **Accent** | violet `#8b7cff` (dark text `#0d0e12` on top), light violet `#b9b0ff` for small accented text |
  | "confirmé" badge (green) | `rgba(80,200,140,.14)` / `#5fd49b` |
  | "à confirmer / en désaccord" badge (amber) | `rgba(255,190,80,.14)` / `#f5bf5a` |
  | Errors | soft red, readable on the background |

- **Text**: the system font (`system-ui…`) everywhere, with no external download. Bebas Neue is dropped. Titles are bold (700) with slightly tightened letter spacing. Logo: `never` + **`miss`** in violet, lowercase, weight 800.
- **Shapes**: cards rounded at 14 px with a 1 px border, round chips and badges, buttons at 10 px. Soft shadows only on the spotlight.
- **Navigation**: the logo, then the tabs as rounded "pills", with a filled background on the active tab. The tabs are En cours, À suivre, Déjà vu, then ⌕ (search). The logout button stays out of the way.
- **Spotlight (En cours)**: the **first work that has episodes to watch** (the first of group 0 in the existing sort) is shown big at the top:
  - a larger poster;
  - the "À voir maintenant" label;
  - the "✓ Ép. N" button.

  If no work has an episode to watch, there is no spotlight. The other works follow as cards (poster, title, status line, button). The spotlight is **the same item** with the same buttons and the same information, just bigger: it is not an extra list.

## 5. Search filters (decided: all 5)

The filters work **in the browser, on the results already received**, with no extra request. They appear as soon as there are results, as a row of chips under the search field:

1. **Type**: Tout / Films / Séries / Anime (one choice, Tout by default).
2. **Sortie**: Sorti / À venir. You can turn on one, the other, or neither (= everything). "À venir" uses the same rule as the "À suivre" button today: `upcoming`, or a future or unknown date.
3. **Masquer mes listes**: hides the works that are already in one of my lists. It reuses the lists already loaded by the page, and only shows when logged in.
4. **Tri**: pertinence (the order received, by default) / note (highest first, unrated last) / plus récent (release date, missing dates last; a date can be just a year `AAAA`).
5. **Année**: two small "de" / "à" fields on the release year. A result with no date is hidden as soon as a bound is set.

The filters **stay in place** from one search to the next. A "N résultats sur M" counter shows up when a filter hides something, with a "Réinitialiser les filtres" link.

## 6. Constraints

- Vue 3 + Vite + Pinia, as it is today. No new dependency.
- Project rules: **no front tests**. Checks are `npm run lint` and `npm run build` (both must exit with 0), plus a browser tour with screenshots.
- Code comments stay in French and explain the why, as they do today, because Edouard learns from his code.
- Accessibility kept: contrast ≥ 4.5:1 for text, a visible keyboard focus outline, `aria-label` attributes already in place.
- **Mobile first** (my call): the layout is designed for about 390 px wide and then widened, with up to 4 to 6 columns for the grids on a computer. On a phone the tabs fit on one line, scrolling sideways if needed.

## 7. What's left to the builder

- How the shared components are split (for example `PosterCard`, `SpotlightCard`, `Chip`, buttons). The intended split: one component per element that repeats across several pages.
- The exact spacing and sizes, in the spirit of the mockups.
- How the year fields and the sort selector look (native `<select>`, or chips).
- The home page and the login page: same style, with a short one-line description of what NeverMiss does.
