<script setup>
// Page « À voir » (la wishlist) : ce qui est déjà sorti et que je veux voir un jour.
// Un film y arrive aussi tout seul le jour de sa sortie au cinéma en France (il était À suivre).
//   film          : « Vu — noter » → Déjà vu, avec la note
//   série, anime  : « Je commence » → En cours, à l'épisode 0
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import MediaCard from '@/components/MediaCard.vue'
import FavoriteModal from '@/components/FavoriteModal.vue'
import { useConfirmClick } from '@/confirmClick'

const auth = useAuthStore()
const router = useRouter()
const items = ref([])
const error = ref('')
const loading = ref(true)
const busyId = ref(null)        // un clic à la fois par carte (pas de double envoi)
const started = ref(null)       // titre de la série qu'on vient de commencer (lien vers En cours)
const { confirmingId, ask } = useConfirmClick()

const countLabel = computed(() => `${items.value.length} œuvre${items.value.length > 1 ? 's' : ''}`)

function sessionExpired() {
  auth.logout()
  router.push({ name: 'auth', query: { redirect: '/a-voir' } })
}

async function load() {
  try {
    const res = await auth.authFetch('/api/me/entries?status=wishlist')
    if (res.status === 401) return sessionExpired()
    if (!res.ok) {
      error.value = `Erreur ${res.status}`
      return
    }
    items.value = await res.json()
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

onMounted(load)

// Modifie l'entrée ; true si c'est fait (elle quitte alors la page)
async function patch(entry, changes) {
  const res = await auth.authFetch(`/api/me/entries/${entry.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  })
  if (res.status === 401) {
    sessionExpired()
    return false
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new Error(data?.error ?? `Erreur ${res.status}`)
  }
  items.value = items.value.filter((i) => i.id !== entry.id)
  return true
}

// « Je commence » : la série ou l'anime passe dans En cours, rien de vu
async function start(entry) {
  error.value = ''
  busyId.value = entry.id
  try {
    const changes = { status: 'watching', progressEpisode: 0, progressSeason: entry.type === 'tv' ? 1 : null }
    if (await patch(entry, changes)) started.value = entry.title
  } catch (e) {
    error.value = e.message
  } finally {
    busyId.value = null
  }
}

// « Vu — noter » : même modale que la fin d'une série dans En cours
const rating = ref(null)
const modalError = ref('')

function openRating(entry) {
  started.value = null // le message d'avant ne concerne plus ce qu'on fait
  modalError.value = ''
  rating.value = entry
}

async function saveRating({ rating: stars, comment }) {
  modalError.value = ''
  try {
    if (await patch(rating.value, { status: 'watched', rating: stars, comment })) rating.value = null
  } catch (e) {
    modalError.value = e.message // la modale reste ouverte pour réessayer
  }
}

async function removeEntry(entry) {
  error.value = ''
  try {
    const res = await auth.authFetch(`/api/me/entries/${entry.id}`, { method: 'DELETE' })
    if (res.status === 401) return sessionExpired()
    if (!res.ok && res.status !== 404) {
      error.value = `Erreur ${res.status}`
      return
    }
    items.value = items.value.filter((i) => i.id !== entry.id)
  } catch (e) {
    error.value = e.message
  }
}
</script>

<template>
  <div class="page-head">
    <h1>À voir</h1>
    <span v-if="!loading && items.length" class="count">{{ countLabel }}</span>
  </div>

  <p v-if="loading" class="info">Chargement…</p>
  <p v-if="error" class="error">{{ error }}</p>
  <p v-if="started" class="info">
    {{ started }} est dans En cours. <RouterLink to="/en-cours">Y aller →</RouterLink>
  </p>

  <p v-if="!loading && !error && items.length === 0" class="info">
    Rien à voir pour l'instant. Ce qui est déjà sorti s'ajoute ici depuis la
    <RouterLink to="/search">recherche</RouterLink>, et un film suivi y arrive le jour de sa sortie en France.
  </p>

  <ul v-if="items.length" class="media-grid">
    <MediaCard
      v-for="entry in items"
      :key="entry.id"
      :title="entry.title"
      :poster="entry.poster"
      :type="entry.type"
    >
      <template #actions>
        <button v-if="entry.type === 'movie'" @click="openRating(entry)">Vu — noter</button>
        <button v-else :disabled="busyId === entry.id" @click="start(entry)">Je commence</button>
        <button
          class="btn-ghost remove-button"
          :class="{ confirming: confirmingId === entry.id }"
          @click="ask(entry.id, () => removeEntry(entry))"
        >
          {{ confirmingId === entry.id ? 'Confirmer ?' : 'Retirer' }}
        </button>
      </template>
    </MediaCard>
  </ul>

  <FavoriteModal
    v-if="rating"
    :film="rating"
    submit-label="Enregistrer"
    :error="modalError"
    @submit="saveRating"
    @close="rating = null"
  />
</template>

<style scoped>
.page-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 1rem;
}

.count {
  color: var(--text-muted);
  font-size: 0.9rem;
}

/* Retirer : rouge quand il attend la confirmation (comme Déjà vu) */
.remove-button.confirming {
  border-color: var(--error);
  color: var(--error);
}
</style>
