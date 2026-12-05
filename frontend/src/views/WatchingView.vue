<script setup>
// Page « En cours » : ce que je regarde, où j'en suis, ce qui est sorti, et « suivant » en un clic.
// Le back calcule tout (GET /api/me/watching : progression, épisode suivant, ordre) : la page affiche.
import { ref, onMounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const items = ref([])
const error = ref('')
const loading = ref(true)
const busyId = ref(null)          // entrée en cours d'enregistrement (bouton désactivé)

// Rattrapage : entrée dont on tape la progression (null = aucune)
const editingId = ref(null)
const editSeason = ref(1)
const editEpisode = ref(0)
const editInput = ref(null)

// Résumés : id de l'entrée → { loading, data, error } ; openSummaries = résumés dépliés
const summaries = ref({})
const openSummaries = ref(new Set())

function sessionExpired() {
  auth.logout()
  router.push({ name: 'auth', query: { redirect: '/en-cours' } })
}

async function load() {
  try {
    const res = await auth.authFetch('/api/me/watching')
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

// ---- Libellés ----

// « ép. 4 » pour un anime, « S2 ép. 4 » pour une série
function episodeLabel(season, number) {
  return season ? `S${season} ép. ${number}` : `ép. ${number}`
}

function seenLabel({ entry, work }) {
  if (entry.type === 'anime') {
    const total = work?.episodes ? ` / ${work.episodes}` : ''
    return `ép. ${entry.progressEpisode}${total}`
  }
  return episodeLabel(entry.progressSeason ?? 1, entry.progressEpisode)
}

// AniList donne l'heure exacte ; TMDB seulement le jour (lu à minuit UTC : l'heure serait fausse)
function formatDate(airsAt, withTime) {
  const options = { weekday: 'long', day: 'numeric', month: 'short' }
  if (withTime) Object.assign(options, { hour: '2-digit', minute: '2-digit' })
  return new Intl.DateTimeFormat('fr-FR', options).format(new Date(airsAt))
}

function stateLabel({ entry, work, progress }) {
  if (!progress) return ''                           // film : rien à suivre
  if (!work) return 'infos indisponibles'
  if (progress.available > 0) return `${progress.available} dispo`
  const next = work.nextEpisode?.value
  if (!next) return 'à jour'
  const when = next.airsAt ? ` · ${formatDate(next.airsAt, entry.source === 'anilist')}` : ' · pas encore daté'
  return `à jour · ${episodeLabel(next.season, next.number)}${when}`
}

// Indice de confiance du prochain épisode (spec §5) : affiché seulement s'il y a un doute
const CONFIDENCE_LABELS = {
  unconfirmed: 'à confirmer',
  conflict: 'les sources ne sont pas d’accord',
}

function confidenceLabel({ work }) {
  if (!work?.nextEpisode?.value) return ''
  return CONFIDENCE_LABELS[work.nextEpisode.confidence] ?? ''
}

// « ✓ ép. N » : s'il reste un épisode et qu'il est sorti (ou qu'on ne sait pas)
function canMarkNext({ progress }) {
  return Boolean(progress?.next) && (progress.available === null || progress.available > 0)
}

// ---- Mise à jour de la progression ----

async function saveProgress(entry, season, episode) {
  busyId.value = entry.id
  error.value = ''
  try {
    const body = { progressEpisode: episode }
    if (entry.type === 'tv') body.progressSeason = season
    const res = await auth.authFetch(`/api/me/entries/${entry.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (res.status === 401) return sessionExpired()
    if (!res.ok) {
      const data = await res.json().catch(() => null)
      error.value = data?.error ?? `Erreur ${res.status}`
      return
    }
    // le résumé affiché était celui de l'ancien épisode : on l'oublie
    delete summaries.value[entry.id]
    openSummaries.value.delete(entry.id)
    await load()                     // le back recalcule progression et ordre
  } catch (e) {
    error.value = e.message
  } finally {
    busyId.value = null
  }
}

function markNext(item) {
  const { season, number } = item.progress.next
  saveProgress(item.entry, season, number)
}

async function startEdit({ entry }) {
  editingId.value = entry.id
  editSeason.value = entry.progressSeason ?? 1
  editEpisode.value = entry.progressEpisode
  await nextTick()
  editInput.value?.[0]?.focus()      // ref dans un v-for : Vue donne un tableau
}

function saveEdit({ entry }) {
  editingId.value = null
  const episode = Number(editEpisode.value)
  const season = Number(editSeason.value)
  if (!Number.isInteger(episode) || episode < 0 || !Number.isInteger(season) || season < 1) {
    error.value = 'Numéro invalide'
    return
  }
  saveProgress(entry, season, episode)
}

// ---- Résumé du dernier épisode vu (jamais celui du suivant : pas de spoiler) ----

async function toggleSummary({ entry }) {
  if (openSummaries.value.has(entry.id)) {
    openSummaries.value.delete(entry.id)
    return
  }
  openSummaries.value.add(entry.id)
  if (summaries.value[entry.id]) return          // déjà chargé
  summaries.value[entry.id] = { loading: true }
  try {
    const season = entry.type === 'tv' ? `?season=${entry.progressSeason ?? 1}` : ''
    const res = await fetch(`/api/media/${entry.source}/${entry.sourceId}/episodes/${entry.progressEpisode}${season}`)
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new Error(data?.error ?? `Erreur ${res.status}`)
    summaries.value[entry.id] = { data }
  } catch (e) {
    summaries.value[entry.id] = { error: e.message }
  }
}
</script>

<template>
  <h1>En cours</h1>

  <p v-if="loading" class="info">Chargement…</p>
  <p v-if="error" class="error">{{ error }}</p>
  <p v-if="!loading && !error && items.length === 0" class="info">
    Rien en cours. Ajoute une série depuis la <RouterLink to="/search">recherche</RouterLink>.
  </p>

  <ul class="watching-list">
    <li v-for="item in items" :key="item.entry.id" class="row">
      <img v-if="item.entry.poster" class="poster" :src="item.entry.poster" :alt="item.entry.title" />
      <div v-else class="poster no-poster" />

      <div class="body">
        <h2 class="title">{{ item.entry.title }}</h2>

        <!-- div et pas p : un <form> ne peut pas être dans un <p> -->
        <div class="line">
          <!-- rattrapage : un clic sur « vu : … » permet de taper le numéro -->
          <form v-if="editingId === item.entry.id" class="edit" @submit.prevent="saveEdit(item)">
            vu :
            <template v-if="item.entry.type === 'tv'">
              S <input v-model="editSeason" type="number" min="1" aria-label="Saison" />
            </template>
            ép. <input ref="editInput" v-model="editEpisode" type="number" min="0" aria-label="Épisode"
              @keydown.esc="editingId = null" />
            <button type="submit">OK</button>
          </form>
          <button v-else-if="item.progress" class="seen" title="Changer où j’en suis" @click="startEdit(item)">
            vu : {{ seenLabel(item) }}
          </button>

          <span class="state">{{ stateLabel(item) }}</span>
          <span v-if="confidenceLabel(item)" class="doubt">{{ confidenceLabel(item) }}</span>
          <span v-if="item.work?.stale" class="doubt">source injoignable, infos peut-être anciennes</span>
        </div>

        <button
          v-if="item.entry.progressEpisode > 0"
          class="summary-toggle"
          @click="toggleSummary(item)"
        >
          {{ openSummaries.has(item.entry.id) ? '▾' : '▸' }} Résumé de
          l’{{ episodeLabel(item.entry.type === 'tv' ? item.entry.progressSeason ?? 1 : null, item.entry.progressEpisode) }}
        </button>
        <div v-if="openSummaries.has(item.entry.id)" class="summary">
          <template v-if="summaries[item.entry.id]?.loading">Chargement…</template>
          <template v-else-if="summaries[item.entry.id]?.error">{{ summaries[item.entry.id].error }}</template>
          <template v-else-if="summaries[item.entry.id]?.data?.overview">
            <strong v-if="summaries[item.entry.id].data.title">{{ summaries[item.entry.id].data.title }} — </strong>
            {{ summaries[item.entry.id].data.overview }}
            <em v-if="summaries[item.entry.id].data.language === 'en'">(en anglais)</em>
          </template>
          <template v-else>Pas de résumé disponible.</template>
        </div>
      </div>

      <button
        v-if="canMarkNext(item)"
        class="next"
        :disabled="busyId === item.entry.id"
        @click="markNext(item)"
      >
        ✓ {{ episodeLabel(item.progress.next.season, item.progress.next.number) }}
      </button>
    </li>
  </ul>
</template>

<style scoped>
.info {
  color: var(--text-muted);
}

.watching-list {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

/* Une ligne par œuvre : affiche | infos | bouton suivant */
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
  flex-shrink: 0;                /* l'affiche garde sa taille quand le titre est long */
}

.no-poster {
  background: var(--disabled);
}

.body {
  flex: 1;
  min-width: 0;                  /* autorise le titre à se couper avec « … » */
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
  align-items: center;
  gap: 0.75rem;
  margin: 0.25rem 0;
}

/* « vu : ép. 4 » et « ▸ Résumé » ont l'air de liens : on annule le style global des boutons */
.seen,
.summary-toggle {
  background: none;
  border: none;
  padding: 0;
  color: var(--text);
  font-weight: normal;
  text-decoration: underline dotted;
}

.summary-toggle {
  color: var(--text-muted);
  font-size: 0.9rem;
}

.state {
  color: var(--text-muted);
}

.doubt {
  color: var(--error);
  font-size: 0.9rem;
}

.edit {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.edit input {
  width: 4.5rem;
}

.summary {
  margin-top: 0.4rem;
  font-size: 0.95rem;
  color: var(--text-muted);
}

.next {
  flex-shrink: 0;
  white-space: nowrap;
}
</style>
