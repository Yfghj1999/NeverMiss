<script setup>
// Page « À suivre » : ce que j'attends, pas encore sorti. Dès que la diffusion commence, le back
// fait passer l'œuvre dans En cours (un film : dans À voir, le jour de sa sortie au cinéma en France)
// (GET /api/me/waiting) : elle disparaît d'ici d'elle-même.
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { nextEpisodeLabel, confidenceLabel, frenchReleaseLabel } from '@/labels'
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
  if (!work) return 'infos indisponibles'
  if (entry.type === 'movie') return frenchReleaseLabel(work)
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
    <li v-for="item in items" :key="item.entry.id" class="card row">
      <!-- l'entrée peut ne pas avoir d'affiche (suite ajoutée depuis un bandeau) : celle de la fiche sinon -->
      <img v-if="posterOf(item)" class="poster" :src="posterOf(item)" :alt="item.entry.title" />
      <div v-else class="poster no-poster" />

      <div class="body">
        <h2 class="title">{{ item.entry.title }}</h2>
        <p class="line">{{ stateLabel(item) }}</p>
        <div v-if="confidenceLabel(item.work) || item.work?.stale" class="badges">
          <span v-if="confidenceLabel(item.work)" class="badge warn">{{ confidenceLabel(item.work) }}</span>
          <span v-if="item.work?.stale" class="badge warn">source injoignable, infos peut-être anciennes</span>
        </div>
      </div>

      <button class="link-like" @click="ask(item.entry.id, () => removeEntry(item.entry))">
        {{ confirmingId === item.entry.id ? 'Confirmer ?' : 'Retirer' }}
      </button>
    </li>
  </ul>
</template>

<style scoped>
/* Même présentation en lignes que la page En cours */
.waiting-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.row {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  padding: 0.65rem;
}

.poster {
  width: 58px;
  height: 84px;
  object-fit: cover;
  border-radius: 8px;
  flex-shrink: 0;
}

.no-poster {
  background: var(--surface-2);
}

.body {
  flex: 1;
  min-width: 0;
}

.title {
  font-size: 1rem;
  font-weight: 650;
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.line {
  margin: 0.2rem 0;
  font-size: 0.88rem;
  color: var(--text-muted);
}

.badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.row > .link-like {
  flex-shrink: 0;
  font-size: 0.8rem;
}
</style>
