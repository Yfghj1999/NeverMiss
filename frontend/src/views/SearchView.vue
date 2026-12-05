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
    return
  }
  if (!res.ok && res.status !== 409) {
    const data = await res.json().catch(() => null)
    throw new Error(data?.error ?? `Erreur ${res.status}`)
  }
  const key = keyOf(film)
  favoriteKeys.value.add(key)
  if (res.status === 409) return
  justAdded.value.set(key, fields.status)
  setTimeout(() => justAdded.value.delete(key), 2000)
}

// « + Déjà vu » : appelée par l'événement "submit" de la modale (note, commentaire)
async function addFavorite({ rating, comment }) {
  modalError.value = ''
  try {
    await postEntry(selectedFilm.value, { status: 'watched', rating, comment })
    closeModal()
  } catch (e) {
    modalError.value = e.message   // la modale reste ouverte : l'utilisateur peut réessayer
  }
}

// Série ou anime pas encore sorti (date future ou inconnue) → À suivre, sinon → En cours
function followStatus(film) {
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