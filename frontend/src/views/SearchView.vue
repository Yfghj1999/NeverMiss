<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import FavoriteModal from '@/components/FavoriteModal.vue'
import MediaCard from '@/components/MediaCard.vue'
import { DEFAULT_FILTERS, isUpcoming, applyFilters, isDefault } from '@/searchFilters'
import { frenchReleaseLabel } from '@/labels'

const auth = useAuthStore()
const router = useRouter()
const query = ref('')
const results = ref([])
const searched = ref(false)
const loading = ref(false)
const error = ref('')
const favoriteKeys = ref(new Set())
// œuvres ajoutées à l'instant (clé → statut choisi) : le bouton cliqué affiche "✓ Ajouté !" pendant 2 s
const justAdded = ref(new Map())
const selectedFilm = ref(null)   // œuvre affichée dans la modale (null = modale fermée)
const modalError = ref('')       // erreur API affichée DANS la modale

// ---- Filtres : appliqués aux résultats déjà reçus, gardés d'une recherche à l'autre ----
const filters = reactive({ ...DEFAULT_FILTERS })
const TYPE_CHIPS = [['all', 'Tout'], ['movie', 'Films'], ['tv', 'Séries'], ['anime', 'Anime']]

// « Masquer mes listes » : une œuvre ajoutée à l'instant reste visible le temps de son « ✓ Ajouté ! »
const hiddenKeys = computed(() => new Set([...favoriteKeys.value].filter((key) => !justAdded.value.has(key))))
// Déconnecté (session expirée, page restée ouverte) : la pastille est cachée, le filtre ne doit plus agir
const shown = computed(() =>
  applyFilters(results.value, { ...filters, hideListed: filters.hideListed && auth.isLoggedIn }, hiddenKeys.value, keyOf),
)

function resetFilters() {
  Object.assign(filters, DEFAULT_FILTERS)
}

function openModal(film) {
  modalError.value = ''
  selectedFilm.value = film
}

function closeModal() {
  selectedFilm.value = null
}

function isJustAdded(film, status) {
  return justAdded.value.get(keyOf(film)) === status
}

// une œuvre = sa source + son id dans la source (un id TMDB et un id AniList peuvent être égaux)
function keyOf(film) {
  return `${film.source}-${film.type}-${film.id}`
}

function isFavorite(film) {
  return favoriteKeys.value.has(keyOf(film))
}

async function loadFavorites() {
  if (!auth.isLoggedIn) return
  try {
    const res = await auth.authFetch('/api/me/entries')  // toutes les listes
    if (res.status === 401) {
      auth.logout()        // token invalide : on déconnecte, mais sans rediriger
      return
    }
    if (!res.ok) return    // pas bloquant : la recherche marche quand même
    const entries = await res.json()
    favoriteKeys.value = new Set(entries.map((e) => `${e.source}-${e.type}-${e.sourceId}`))
  } catch {
    // pas bloquant non plus : au pire, les boutons ne sont pas grisés
  }
}

onMounted(loadFavorites)

async function search() {
  const q = query.value.trim()
  if (!q) return

  loading.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({ q })
    const res = await fetch(`/api/media/search?${params}`)
    const data = await res.json().catch(() => null)

    if (!res.ok) {
      throw new Error(data?.error ?? `Erreur ${res.status}`)
    }
    results.value = data
  } catch (e) {
    results.value = []
    error.value = e.message
  } finally {
    loading.value = false
    searched.value = true
  }
}

// Envoie une nouvelle entrée de liste. Erreur API → exception (message à afficher).
// 409 (déjà dans les listes) : rien n'est ajouté, on grise le bouton sans confirmation.
// Renvoie l'entrée créée, ou null si rien n'a été créé (409, session expirée).
async function postEntry(film, fields) {
  const res = await auth.authFetch('/api/me/entries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: film.source,
      sourceId: film.id,
      type: film.type,
      title: film.title,
      poster: film.poster,
      ...fields,
    }),
  })
  if (res.status === 401) {
    auth.logout()
    router.push({ name: 'auth', query: { redirect: '/search' } })
    return null
  }
  if (!res.ok && res.status !== 409) {
    const data = await res.json().catch(() => null)
    throw new Error(data?.error ?? `Erreur ${res.status}`)
  }
  const key = keyOf(film)
  favoriteKeys.value.add(key)
  if (res.status === 409) return null
  justAdded.value.set(key, fields.status)
  setTimeout(() => justAdded.value.delete(key), 2000)
  return res.json()
}

// « + Déjà vu » : appelée par l'événement "submit" de la modale (note, commentaire)
async function addFavorite({ rating, comment }) {
  modalError.value = ''
  try {
    const film = selectedFilm.value
    const entry = await postEntry(film, { status: 'watched', rating, comment })
    closeModal()
    if (entry && film.type !== 'movie') loadCatchUp(film, entry)
  } catch (e) {
    modalError.value = e.message   // la modale reste ouverte : l'utilisateur peut réessayer
  }
}

// ---- Rattrapage à l'ajout : « attention, la saison 3 est déjà sortie il y a un an » ----

// { film, entry, notices: [...catchUp de la fiche, done] } ; null = pas de bandeau
const catchUp = ref(null)

// La fiche dit ce qui est déjà sorti après cette œuvre. Pas bloquant : si elle ne répond pas,
// l'ajout reste réussi et on n'affiche simplement rien.
async function loadCatchUp(film, entry) {
  try {
    const res = await fetch(`/api/media/${film.source}/${film.id}`)
    if (!res.ok) return
    const work = await res.json()
    if (work.catchUp?.length) {
      catchUp.value = { film, entry, notices: work.catchUp.map((notice) => ({ ...notice, result: null })) }
    }
  } catch {
    // rien : le rattrapage est un bonus
  }
}

const relativeTime = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' })
const longDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

// « il y a 3 jours », « il y a 9 mois », « l'année dernière », « il y a 2 ans »
function sinceLabel(date) {
  const days = Math.round((new Date(date) - Date.now()) / 86_400_000)   // négatif : dans le passé
  if (Math.abs(days) < 31) return relativeTime.format(days, 'day')
  if (Math.abs(days) < 365) return relativeTime.format(Math.round(days / 30), 'month')
  return relativeTime.format(Math.round(days / 365), 'year')
}

function noticeLabel(notice) {
  if (notice.kind === 'season') {
    const { title } = catchUp.value.film
    return `la saison ${notice.number} de ${title} est sortie le ${longDate.format(new Date(notice.airDate))} (${sinceLabel(notice.airDate)})`
  }
  if (notice.status === 'RELEASING') return `la suite ${notice.title} est en diffusion`
  return `la suite ${notice.title} est déjà sortie${notice.startYear ? ` (${notice.startYear})` : ''}`
}

// Suite → nouvelle entrée En cours ; saison → l'entrée qu'on vient d'ajouter passe en cours à cette saison
async function watchNotice(notice) {
  error.value = ''
  try {
    const res = notice.kind === 'sequel'
      ? await auth.authFetch('/api/me/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'anilist', sourceId: notice.id, type: 'anime', title: notice.title,
          status: 'watching', progressEpisode: 0,
        }),
      })
      : await auth.authFetch(`/api/me/entries/${catchUp.value.entry.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'watching', progressSeason: notice.number, progressEpisode: 0 }),
      })
    if (res.status === 401) {
      auth.logout()
      router.push({ name: 'auth', query: { redirect: '/search' } })
      return
    }
    if (!res.ok && res.status !== 409) {   // 409 : la suite est déjà dans mes listes, c'est bon aussi
      const data = await res.json().catch(() => null)
      throw new Error(data?.error ?? `Erreur ${res.status}`)
    }
    notice.result = res.status === 409 ? 'already' : 'added'   // 409 : peut-être dans Déjà vu, pas En cours
  } catch (e) {
    error.value = e.message
  }
}

// Pas encore sorti (date future ou inconnue ; un film : pas encore au cinéma en France) → À suivre,
// sinon → En cours (même règle que le filtre « À venir » : elle vit dans searchFilters.js)
function followStatus(film) {
  return isUpcoming(film) ? 'waiting' : 'watching'
}

// Boutons d'une carte : À suivre si pas encore sorti ; sinon Je regarde (pas pour un film :
// il ne se regarde pas épisode par épisode) et À voir (la wishlist)
const canFollow = (film) => followStatus(film) === 'waiting' || film.type !== 'movie'
const canWish = (film) => followStatus(film) === 'watching'

// « Je regarde » / « À suivre » / « À voir » : en un clic, à l'ép. 0 ; on rattrape ensuite depuis En cours
async function addFollow(film, status = followStatus(film)) {
  error.value = ''
  try {
    await postEntry(film, {
      status,
      progressEpisode: 0,
      ...(film.type === 'tv' && { progressSeason: 1 }),
    })
  } catch (e) {
    error.value = e.message
  }
}

// « En France le jeudi 18 févr. 2027 » / « En France : pas encore de date » ; '' si sorti ou inconnu
function frenchDateLabel(film) {
  if (film.type !== 'movie' || film.frReleaseDate === undefined || !isUpcoming(film)) return ''
  const label = frenchReleaseLabel(film)
  return label[0].toUpperCase() + label.slice(1)
}

</script>

<template>
  <h1>Recherche</h1>

  <form class="search-bar" @submit.prevent="search">
    <input v-model="query" placeholder="Titre d'un film, d'une série ou d'un anime" aria-label="Titre" />
    <button type="submit" :disabled="loading">
      {{ loading ? 'Recherche…' : 'Rechercher' }}
    </button>
  </form>

  <!-- rattrapage après un ajout à Déjà vu -->
  <div v-if="catchUp" class="card catch-up">
    <p v-for="notice in catchUp.notices" :key="`${notice.kind}-${notice.id ?? notice.number}`">
      ⚠ Attention : {{ noticeLabel(notice) }}.
      <button v-if="!notice.result" @click="watchNotice(notice)">
        {{ notice.kind === 'season' ? `Je regarde la saison ${notice.number}` : 'Je regarde' }}
      </button>
      <span v-else class="info">{{ notice.result === 'added' ? '✓ dans En cours' : '✓ déjà dans tes listes' }}</span>
    </p>
    <button class="link-like" @click="catchUp = null">Fermer</button>
  </div>

  <!-- Filtres : visibles dès qu'il y a des résultats ; ils trient ce qui est déjà affiché -->
  <div v-if="results.length" class="filters" role="group" aria-label="Filtres">
    <button
      v-for="[value, label] in TYPE_CHIPS"
      :key="value"
      type="button"
      :class="['chip', { on: filters.type === value }]"
      :aria-pressed="filters.type === value"
      @click="filters.type = value"
    >
      {{ label }}
    </button>

    <span class="sep" aria-hidden="true" />
    <button type="button" :class="['chip', { on: filters.released }]" :aria-pressed="filters.released"
      @click="filters.released = !filters.released">Sorti</button>
    <button type="button" :class="['chip', { on: filters.upcoming }]" :aria-pressed="filters.upcoming"
      @click="filters.upcoming = !filters.upcoming">À venir</button>

    <template v-if="auth.isLoggedIn">
      <span class="sep" aria-hidden="true" />
      <button type="button" :class="['chip', { on: filters.hideListed }]" :aria-pressed="filters.hideListed"
        @click="filters.hideListed = !filters.hideListed">Masquer mes listes</button>
    </template>

    <span class="sep" aria-hidden="true" />
    <select v-model="filters.sort" class="chip-select" aria-label="Trier">
      <option value="relevance">Pertinence</option>
      <option value="rating">Note</option>
      <option value="recent">Plus récent</option>
    </select>
    <label class="years">
      de <input v-model="filters.yearFrom" type="number" min="1900" max="2100" placeholder="aaaa" aria-label="Année de début" />
      à <input v-model="filters.yearTo" type="number" min="1900" max="2100" placeholder="aaaa" aria-label="Année de fin" />
    </label>
  </div>

  <!-- l'erreur à part : une erreur d'ajout ne doit pas cacher la ligne des filtres -->
  <p v-if="error" class="error">{{ error }}</p>
  <p v-if="!error && searched && !loading && results.length === 0" class="info">Aucun résultat</p>
  <p v-else-if="results.length && shown.length === 0" class="info">
    Aucun résultat avec ces filtres ·
    <button type="button" class="link-like" @click="resetFilters">Réinitialiser les filtres</button>
  </p>
  <p v-else-if="!isDefault(filters) && shown.length < results.length" class="info count">
    {{ shown.length }} résultat{{ shown.length > 1 ? 's' : '' }} sur {{ results.length }} ·
    <button type="button" class="link-like" @click="resetFilters">Réinitialiser les filtres</button>
  </p>

  <ul class="media-grid wide">
    <MediaCard
      v-for="film in shown"
      :key="keyOf(film)"
      :title="film.title"
      :poster="film.poster"
      :type="film.type"
      :year="film.releaseDate?.slice(0, 4)"
    >
      <template #badge>
        <span v-if="film.rating" class="rating">★ {{ film.rating.toFixed(1) }}</span>
      </template>

      <p v-if="frenchDateLabel(film)" class="fr-date">{{ frenchDateLabel(film) }}</p>

      <template #actions>
        <template v-if="auth.isLoggedIn">
          <span v-if="isFavorite(film) && !justAdded.has(keyOf(film))" class="in-lists">Dans mes listes</span>
          <template v-else>
            <!-- pas encore sorti : À suivre ; sorti : Je regarde (séries, anime) et À voir -->
            <button
              v-if="canFollow(film)"
              class="fav-button"
              :class="{ 'just-added': isJustAdded(film, followStatus(film)) }"
              :disabled="isFavorite(film)"
              @click="addFollow(film)"
            >
              {{ isJustAdded(film, followStatus(film)) ? '✓ Ajouté !' : followStatus(film) === 'waiting' ? 'À suivre' : 'Je regarde' }}
            </button>
            <button
              v-if="canWish(film)"
              class="fav-button btn-ghost"
              :class="{ 'just-added': isJustAdded(film, 'wishlist') }"
              :disabled="isFavorite(film)"
              title="À voir un jour"
              @click="addFollow(film, 'wishlist')"
            >
              {{ isJustAdded(film, 'wishlist') ? '✓ Ajouté !' : 'À voir' }}
            </button>
            <button
              class="fav-button btn-ghost"
              :class="{ 'just-added': isJustAdded(film, 'watched') }"
              :disabled="isFavorite(film)"
              @click="openModal(film)"
            >
              {{ isJustAdded(film, 'watched') ? '✓ Ajouté !' : '+ Déjà vu' }}
            </button>
          </template>
        </template>
      </template>
    </MediaCard>
  </ul>
  <FavoriteModal
    v-if="selectedFilm"
    :film="selectedFilm"
    :error="modalError"
    @submit="addFavorite"
    @close="closeModal"
  />
</template>

<style scoped>
/* ---- Barre de recherche : grand champ, bouton collé à droite ---- */
.search-bar {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.search-bar input {
  flex: 1;                       /* le champ prend toute la place restante */
  min-width: 0;                  /* sinon il refuse de rétrécir sur téléphone */
  min-height: 48px;
  font-size: 1rem;
  border-radius: var(--radius-card);
}

.search-bar button {
  min-height: 48px;
  border-radius: var(--radius-card);
}

/* ---- Filtres : pastilles qui passent à la ligne sur téléphone ---- */
.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 1rem;
}

/* petit trait vertical entre deux groupes de filtres */
.sep {
  width: 1px;
  height: 1.4rem;
  margin: 0 0.15rem;
  background: var(--border-strong);
}

/* select et années à la taille des pastilles */
.chip-select,
.years input {
  min-height: 40px;
  padding: 0.2em 0.6em;
  border-radius: 999px;
  font-size: 0.85rem;
}

.years {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.85rem;
  color: var(--text-muted);
}

.years input {
  width: 6.5ch;
  padding: 0.2em 0.4em;
  text-align: center;
  appearance: textfield;         /* pas de petites flèches : on tape l'année */
}

.years input::-webkit-inner-spin-button,
.years input::-webkit-outer-spin-button {
  appearance: none;
  margin: 0;
}

.count {
  font-size: 0.9rem;
}

/* Badge note TMDB (slot "badge" de MediaCard) */
.rating {
  position: absolute;            /* placé par rapport à .poster de MediaCard */
  top: 0.45rem;
  right: 0.45rem;
  padding: 0.1em 0.5em;
  border-radius: 999px;
  background: rgba(13, 14, 18, 0.8);
  backdrop-filter: blur(4px);
  font-size: 0.78rem;
  font-weight: 650;
}

/* ---- Bandeau de rattrapage ---- */
.catch-up {
  margin-bottom: 1rem;
  padding: 0.75rem 1rem;
  border-left: 3px solid var(--accent);
}

.catch-up p {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin: 0.4rem 0;
}

/* Film pas encore sorti chez nous : sa date française (la date affichée en haut est la 1re sortie mondiale) */
.fr-date {
  margin: 0.15rem 0 0;
  font-size: 0.78rem;
  color: var(--accent-soft);
}

/* ---- Boutons d'ajout (taille et position gérées par .actions dans MediaCard) ---- */
.in-lists {
  flex: 1;
  padding: 0.55em 0.4em;
  border-radius: var(--radius-btn);
  text-align: center;
  font-size: 0.82rem;
  background: var(--surface-2);
  color: var(--text-muted);
}

.fav-button:disabled {
  background: var(--surface-2);
  color: var(--text-muted);
  opacity: 1;                    /* annule le 0.5 global : ici on veut du gris franc */
  cursor: default;
}

/* Confirmation d'ajout : prend le dessus sur le gris de :disabled
   (3 sélecteurs combinés contre 2 → plus spécifique) */
.fav-button.just-added:disabled {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-ink);
  animation: pop 0.3s ease-out;
}

@keyframes pop {
  0%   { transform: scale(1); }
  50%  { transform: scale(1.05); }
  100% { transform: scale(1); }
}
</style>
