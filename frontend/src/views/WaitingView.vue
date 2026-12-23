<script setup>
// Page « À suivre » : ce que j'attends, pas encore sorti. Dès que la diffusion commence, le back
// fait passer l'œuvre dans En cours (GET /api/me/waiting) : elle disparaît d'ici d'elle-même.
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { nextEpisodeLabel, confidenceLabel } from '@/labels'
import { useConfirmClick } from '@/confirmClick'

const auth = useAuthStore()
const router = useRouter()
const items = ref([])
const error = ref('')
const loading = ref(true)
const { confirmingId, ask } = useConfirmClick()

function sessionExpired() {
  auth.logout()
  router.push({ name: 'auth', query: { redirect: '/a-suivre' } })
}

async function load() {
  try {
    const res = await auth.authFetch('/api/me/waiting')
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

const posterOf = ({ entry, work }) => entry.poster ?? work?.poster ?? null

// « ép. 1 · jeudi 11 déc. 15:00 », sinon « pas encore datée »
function stateLabel({ entry, work }) {
  if (entry.type === 'movie') return ''
  if (!work) return 'infos indisponibles'
  return nextEpisodeLabel(entry, work) || 'pas encore datée'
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
    items.value = items.value.filter((i) => i.entry.id !== entry.id)
  } catch (e) {
    error.value = e.message
  }
}
</script>

<template>
  <h1>À suivre</h1>

  <p v-if="loading" class="info">Chargement…</p>
  <p v-if="error" class="error">{{ error }}</p>
  <p v-if="!loading && !error && items.length === 0" class="info">
    Rien à suivre. Les suites annoncées arrivent ici.
  </p>

  <ul class="waiting-list">
    <li v-for="item in items" :key="item.entry.id" class="row">
      <!-- l'entrée peut ne pas avoir d'affiche (suite ajoutée depuis un bandeau) : celle de la fiche sinon -->
      <img v-if="posterOf(item)" class="poster" :src="posterOf(item)" :alt="item.entry.title" />
      <div v-else class="poster no-poster" />

      <div class="body">
        <h2 class="title">{{ item.entry.title }}</h2>
        <p class="line">
          <span class="state">{{ stateLabel(item) }}</span>
          <span v-if="confidenceLabel(item.work)" class="doubt">{{ confidenceLabel(item.work) }}</span>
          <span v-if="item.work?.stale" class="doubt">source injoignable, infos peut-être anciennes</span>
        </p>
      </div>

      <button class="link-like" @click="ask(item.entry.id, () => removeEntry(item.entry))">
        {{ confirmingId === item.entry.id ? 'Confirmer ?' : 'Retirer' }}
      </button>
    </li>
  </ul>
</template>

<style scoped>
/* Même présentation en lignes que la page En cours */
.info {
  color: var(--text-muted);
}

.waiting-list {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.row {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.75rem;
  background: var(--surface);
  border-radius: var(--radius);
}

.poster {
  width: 60px;
  aspect-ratio: 2 / 3;
  object-fit: cover;
  flex-shrink: 0;
}

.no-poster {
  background: var(--disabled);
}

.body {
  flex: 1;
  min-width: 0;
}

.title {
  font-size: 1.4rem;
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.line {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin: 0.25rem 0;
}

.state {
  color: var(--text-muted);
}

.doubt {
  color: var(--error);
  font-size: 0.9rem;
}

.link-like {
  flex-shrink: 0;
  background: none;
  border: none;
  padding: 0;
  font-weight: normal;
  color: var(--text-muted);
  font-size: 0.85rem;
  text-decoration: underline dotted;
}
</style>
