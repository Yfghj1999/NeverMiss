<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import FavoriteModal from '@/components/FavoriteModal.vue'
import MediaCard from '@/components/MediaCard.vue'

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

// Série ou anime pas encore sorti (date future ou inconnue) → À suivre, sinon → En cours
function followStatus(film) {
  if (film.upcoming) return 'waiting'      // anime « pas encore sorti » pour AniList, quelle que soit la date
  const today = new Date().toISOString().slice(0, 10)
  return !film.releaseDate || film.releaseDate > today ? 'waiting' : 'watching'
}

// « Je regarde » / « À suivre » : en un clic, à l'ép. 0 ; on rattrape ensuite depuis l'onglet En cours
async function addFollow(film) {
  error.value = ''
  try {
    await postEntry(film, {
      status: followStatus(film),
      progressEpisode: 0,
      ...(film.type === 'tv' && { progressSeason: 1 }),
    })
  } catch (e) {
    error.value = e.message
  }
}

</script>

<template>
  <h1>Recherche</h1>

  <form class="search-bar" @submit.prevent="search">
    <input v-model="query" placeholder="Titre d'un film ou d'une série" />
    <button type="submit" :disabled="loading">
      {{ loading ? 'Recherche…' : 'Rechercher' }}
    </button>
  </form>

  <!-- rattrapage après un ajout à Déjà vu -->
  <div v-if="catchUp" class="catch-up">
    <p v-for="notice in catchUp.notices" :key="`${notice.kind}-${notice.id ?? notice.number}`">
      ⚠ Attention : {{ noticeLabel(notice) }}.
      <button v-if="!notice.result" @click="watchNotice(notice)">
        {{ notice.kind === 'season' ? `Je regarde la saison ${notice.number}` : 'Je regarde' }}
      </button>
      <span v-else class="info">{{ notice.result === 'added' ? '✓ dans En cours' : '✓ déjà dans tes listes' }}</span>
    </p>
    <button class="close" @click="catchUp = null">Fermer</button>
  </div>

  <p v-if="error" class="error">{{ error }}</p>
  <p v-else-if="searched && !loading && results.length === 0" class="info">Aucun résultat</p>

  <ul class="media-grid">
    <MediaCard
      v-for="film in results"
      :key="keyOf(film)"
      :title="film.title"
      :poster="film.poster"
      :type="film.type"
      :year="film.releaseDate?.slice(0, 4)"
    >
      <template #badge>
        <span v-if="film.rating" class="rating">★ {{ film.rating.toFixed(1) }}</span>
      </template>

      <template #actions>
        <template v-if="auth.isLoggedIn">
          <span v-if="isFavorite(film) && !justAdded.has(keyOf(film))" class="in-lists">Dans mes listes</span>
          <template v-else>
            <!-- séries et anime : En cours s'ils sont sortis, À suivre sinon -->
            <button
              v-if="film.type !== 'movie'"
              class="fav-button"
              :class="{ 'just-added': isJustAdded(film, followStatus(film)) }"
              :disabled="isFavorite(film)"
              @click="addFollow(film)"
            >
              {{ isJustAdded(film, followStatus(film)) ? '✓ Ajouté !' : followStatus(film) === 'waiting' ? 'À suivre' : 'Je regarde' }}
            </button>
            <button
              class="fav-button"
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
/* ---- Barre de recherche ---- */
.search-bar {
  display: flex;
  margin-bottom: 2rem;
}

.search-bar input {
  flex: 1;                       /* le champ prend toute la place restante */
}

.info {
  color: var(--text-muted);
}

/* Badge note TMDB (slot "badge" de MediaCard) */
.rating {
  position: absolute;            /* placé par rapport à .poster de MediaCard */
  top: 0.5rem;
  right: 0.5rem;
  padding: 0.15em 0.5em;
  background: rgba(0, 0, 0, 0.75);
  font-size: 0.85rem;
  font-weight: 600;
}

/* ---- Bandeau de rattrapage ---- */
.catch-up {
  margin-bottom: 1.5rem;
  padding: 0.75rem 1rem;
  background: var(--surface);
  border-left: 4px solid var(--accent);
  border-radius: var(--radius);
}

.catch-up p {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  margin: 0.4rem 0;
}

.catch-up .close {
  background: none;
  border: none;
  padding: 0;
  font-weight: normal;
  color: var(--text-muted);
  text-decoration: underline dotted;
}

/* ---- Boutons d'ajout (taille et position gérées par .actions dans MediaCard) ---- */
.in-lists {
  flex: 1;
  padding: 0.4em;
  text-align: center;
  background: var(--disabled);
  color: var(--text-muted);
}

.fav-button:disabled {
  background: var(--disabled);
  border-color: var(--disabled);
  color: var(--text-muted);
  opacity: 1;                    /* annule le 0.5 global : ici on veut du gris franc */
  cursor: default;
}

/* Confirmation d'ajout : prend le dessus sur le gris de :disabled
   (3 sélecteurs combinés contre 2 → plus spécifique) */
.fav-button.just-added:disabled {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
  animation: pop 0.3s ease-out;
}

@keyframes pop {
  0%   { transform: scale(1); }
  50%  { transform: scale(1.05); }
  100% { transform: scale(1); }
}
</style>