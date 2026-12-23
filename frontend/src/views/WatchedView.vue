<script setup>
// Page « Déjà vu » : les entrées de liste au statut watched (note et commentaire = mes goûts)
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import MediaCard from '@/components/MediaCard.vue'
import FavoriteModal from '@/components/FavoriteModal.vue'
import { useConfirmClick } from '@/confirmClick'

const auth = useAuthStore()
const router = useRouter()
const query = ref('')
const appliedQuery = ref('')
const sortOrder = ref('title-asc')
const favorites = ref([])
const error = ref('')
const loading = ref(true)

const titleCollator = new Intl.Collator('fr', { sensitivity: 'base' })

const filteredFavorites = computed(() => {
  const q = appliedQuery.value.toLowerCase()
  const matches = q
    ? favorites.value.filter((fav) => fav.title.toLowerCase().includes(q))
    : favorites.value

  return [...matches].sort((a, b) => {
    if (sortOrder.value === 'rating-asc') return a.rating - b.rating
    if (sortOrder.value === 'rating-desc') return b.rating - a.rating
    const comparison = titleCollator.compare(a.title, b.title)
    return sortOrder.value === 'title-desc' ? -comparison : comparison
  })
})

// "1 œuvre" / "3 œuvres" : recalculé automatiquement à chaque suppression
const countLabel = computed(() => {
  const n = favorites.value.length
  return `${n} œuvre${n > 1 ? 's' : ''}`
})

function search() {
  appliedQuery.value = query.value.trim().toLowerCase()
}

// « Retirer » → « Confirmer ? » (double clic partagé avec En cours et À suivre)
const { confirmingId, ask } = useConfirmClick()

// favori en cours de modification (null = modale fermée)
const editing = ref(null)
const modalError = ref('')

function openEdit(fav) {
  modalError.value = ''
  editing.value = fav
}

function closeEdit() {
  editing.value = null
}

// appelée par l'événement "submit" de la modale
async function saveEdit({ rating, comment }) {
  const fav = editing.value
  modalError.value = ''
  try {
    const res = await auth.authFetch(`/api/me/entries/${fav.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ rating, comment }),
    })
    if (res.status === 401) {
      closeEdit()
      return sessionExpired()
    }
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      modalError.value = data?.error ?? `Erreur ${res.status}`
      return
    }
    // on remplace l'ancien favori par la version renvoyée par le serveur
    favorites.value = favorites.value.map((f) => (f.id === data.id ? data : f))
    closeEdit()
  } catch (e) {
    modalError.value = e.message   // la modale reste ouverte pour réessayer
  }
}

function sessionExpired() {
  auth.logout()
  router.push({ name: 'auth', query: { redirect: '/deja-vu' } })
}

async function loadFavorites() {
  try {
    const res = await auth.authFetch('/api/me/entries?status=watched')
    if (res.status === 401) return sessionExpired()
    if (!res.ok) {
      error.value = `Erreur ${res.status}`
      return
    }
    favorites.value = await res.json()
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

async function removeFavorite(id) {
  error.value = ''
  try {
    const res = await auth.authFetch(`/api/me/entries/${id}`, { method: 'DELETE' })
    if (res.status === 401) return sessionExpired()
    if (!res.ok && res.status !== 404) {
      error.value = `Erreur ${res.status}`
      return
    }
    favorites.value = favorites.value.filter((f) => f.id !== id)
  } catch (e) {
    error.value = e.message
  }
}

//  1er clic : demande confirmation pendant 3 s — 2e clic : supprime
function askRemove(fav) {
  ask(fav.id, () => removeFavorite(fav.id))
}

onMounted(loadFavorites)
</script>

<template>
  <div class="page-head">
    <h1>Déjà vu</h1>
    <span v-if="!loading && favorites.length" class="count">{{ countLabel }}</span>
  </div>

  <p v-if="loading" class="info">Chargement…</p>

  <template v-else>
    <p v-if="error" class="error">{{ error }}</p>

    <div v-if="favorites.length" class="favorites-controls">
      <form class="search-bar" @submit.prevent="search">
        <input
          v-model="query"
          placeholder="Titre d'un film, d'une série ou d'un anime"
          aria-label="Chercher dans Déjà vu"
          @input="search"
        />
        <button type="submit" class="btn-ghost" :disabled="loading">
          {{ loading ? 'Recherche…' : 'Rechercher' }}
        </button>
      </form>
      <div class="sort-control">
        <select v-model="sortOrder" aria-label="Trier">
          <option value="rating-asc">Note la plus basse</option>
          <option value="rating-desc">Note la plus haute</option>
          <option value="title-asc">Ordre alphabétique A → Z</option>
          <option value="title-desc">Ordre alphabétique inverse Z → A</option>
        </select>
      </div>
    </div>

    <p v-if="favorites.length === 0 && !error" class="info">
      Rien dans Déjà vu pour l'instant.
      <RouterLink to="/search">Rechercher une œuvre →</RouterLink>
    </p>

    <p v-else-if="filteredFavorites.length === 0 && !error" class="info">Aucun résultat</p>

    <ul v-else-if="!error" class="media-grid">
      <MediaCard
        v-for="fav in filteredFavorites"
        :key="fav.id"
        :title="fav.title"
        :poster="fav.poster"
        :type="fav.type"
      >
        <!-- slot par défaut : ta note et ton commentaire -->
        <div class="stars" :aria-label="`Note : ${fav.rating} sur 5`">
          <span v-for="n in 5" :key="n" :class="{ on: n <= fav.rating }">★</span>
        </div>
        <p v-if="fav.comment" class="comment" :title="fav.comment">« {{ fav.comment }} »</p>

        <template #actions>
          <button class="btn-ghost" @click="openEdit(fav)">
            Modifier
          </button>
          <button
            class="btn-ghost remove-button"
            :class="{ confirming: confirmingId === fav.id }"
            @click="askRemove(fav)"
          >
            {{ confirmingId === fav.id ? 'Confirmer ?' : 'Retirer' }}
          </button>
        </template>
      </MediaCard>
    </ul>
  </template>

  <!-- même modale que la recherche, pré-remplie avec la note et le commentaire actuels -->
  <FavoriteModal
    v-if="editing"
    :film="editing"
    :initial-rating="editing.rating"
    :initial-comment="editing.comment"
    submit-label="Enregistrer"
    :error="modalError"
    @submit="saveEdit"
    @close="closeEdit"
  />
</template>

<style scoped>
.page-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;         /* aligne le compteur sur la ligne de base du titre */
  gap: 1rem;
}

.count {
  color: var(--text-muted);
  font-size: 0.9rem;
}

/* Recherche + tri : une ligne sur ordinateur, deux sur téléphone (flex-wrap) */
.favorites-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin-bottom: 1.5rem;
}

.search-bar {
  display: flex;
  gap: 0.5rem;
  flex: 1 1 260px;               /* prend la place libre, passe seule sur sa ligne sous 260 px */
  min-width: 0;
}

.search-bar input {
  flex: 1;
  min-width: 0;                  /* sinon le champ refuse de rétrécir et la page déborde */
}

.sort-control {
  flex: 1 1 200px;
  display: flex;
}

/* select sans la flèche du système : on la dessine avec deux dégradés */
.sort-control select {
  flex: 1;
  padding-right: 2.2em;
  background-image:
    linear-gradient(45deg, transparent 50%, var(--text-muted) 50%),
    linear-gradient(135deg, var(--text-muted) 50%, transparent 50%);
  background-position:
    calc(100% - 1.05em) 50%,
    calc(100% - 0.8em) 50%;
  background-size: 0.25em 0.25em;
  background-repeat: no-repeat;
  cursor: pointer;
  appearance: none;
}

.sort-control select option {
  background: var(--surface);
  color: var(--text);
}

/* ---- Ta note : étoiles violettes, comme dans la fenêtre de notation ---- */
.stars {
  margin: 0 0 0.3rem;
  color: var(--text-faint);      /* étoiles éteintes */
  letter-spacing: 0.1em;
}

.stars .on {
  color: var(--accent);
}

/* ---- Ton commentaire : 2 lignes max puis « … » ---- */
.comment {
  margin: 0 0 0.5rem;
  font-size: 0.85rem;
  font-style: italic;
  color: var(--text-muted);
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}

/* ---- Retirer : rouge quand il attend la confirmation ---- */
.remove-button.confirming {
  border-color: var(--error);
  color: var(--error);
}
</style>
