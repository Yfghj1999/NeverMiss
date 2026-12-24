// Filtres de la recherche : fonctions pures (pas de Vue), appliquées côté navigateur
// aux résultats déjà reçus. Changer un filtre ne relance donc aucune requête.

export const DEFAULT_FILTERS = {
  type: 'all',          // 'all' | 'movie' | 'tv' | 'anime'
  released: false,      // « Sorti »
  upcoming: false,      // « À venir »
  hideListed: false,    // « Masquer mes listes »
  sort: 'relevance',    // 'relevance' | 'rating' | 'recent'
  yearFrom: '',         // '' = pas de borne
  yearTo: '',
}

// Pas encore sorti : AniList le dit (upcoming), ou la date est dans le futur, ou inconnue.
// Un film : le back dit s'il est à venir AU CINÉMA EN FRANCE (upcoming absent si TMDB n'a pas répondu)
export function isUpcoming(result, today = new Date()) {
  if (result.type === 'movie' && result.upcoming !== undefined) return result.upcoming
  if (result.upcoming) return true
  const day = today.toISOString().slice(0, 10)
  return !result.releaseDate || result.releaseDate > day
}

// Un champ année vide, effacé ou en cours de frappe (« 2 », « 20 », « 201 ») ne filtre pas :
// une borne ne compte qu'à partir de 4 chiffres, sinon la liste se viderait à chaque touche
const isSet = (bound) => Number(bound) >= 1000
const yearOf = (result) => (result.releaseDate ? Number(result.releaseDate.slice(0, 4)) : null)

// Tri qui met toujours les valeurs manquantes à la fin, quel que soit le sens
function byDesc(valueOf) {
  return (a, b) => {
    const va = valueOf(a)
    const vb = valueOf(b)
    if (va == null && vb == null) return 0
    if (va == null) return 1
    if (vb == null) return -1
    return va < vb ? 1 : va > vb ? -1 : 0
  }
}

// Renvoie une NOUVELLE liste : filter() en crée une, que sort() peut trier sur place sans toucher à results
export function applyFilters(results, filters, listedKeys, keyOf) {
  const list = results.filter((r) => {
    if (filters.type !== 'all' && r.type !== filters.type) return false
    // Sorti seul ou À venir seul filtrent ; les deux ou aucun = tout
    if (filters.released !== filters.upcoming) {
      if (filters.released && isUpcoming(r)) return false
      if (filters.upcoming && !isUpcoming(r)) return false
    }
    if (filters.hideListed && listedKeys.has(keyOf(r))) return false
    if (isSet(filters.yearFrom) || isSet(filters.yearTo)) {
      const year = yearOf(r)
      if (year === null) return false               // dès qu'une borne est posée : sans date = masqué
      if (isSet(filters.yearFrom) && year < Number(filters.yearFrom)) return false
      if (isSet(filters.yearTo) && year > Number(filters.yearTo)) return false
    }
    return true
  })

  if (filters.sort === 'rating') list.sort(byDesc((r) => r.rating ?? null))
  if (filters.sort === 'recent') list.sort(byDesc((r) => r.releaseDate || null))
  return list
}

export function isDefault(filters) {
  return Object.entries(DEFAULT_FILTERS).every(([key, value]) => String(filters[key]) === String(value))
}
