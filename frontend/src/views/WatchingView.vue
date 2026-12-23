<script setup>
// Page « En cours » : ce que je regarde, où j'en suis, ce qui est sorti, et « suivant » en un clic.
// Le back calcule tout (GET /api/me/watching : progression, épisode suivant, ordre) : la page affiche.
import { ref, computed, onMounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import FavoriteModal from '@/components/FavoriteModal.vue'
import { episodeLabel, nextEpisodeLabel, confidenceLabel } from '@/labels'
import { useConfirmClick } from '@/confirmClick'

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

// Fin d'une œuvre : entrée en cours de notation (null = modale fermée), puis proposition de suites
const rating = ref(null)
const modalError = ref('')
const sequelOffer = ref(null)     // { title, sequels: [{ id, title, status, added }] }

const { confirmingId, ask } = useConfirmClick()

// Mise en avant : la première œuvre qui a des épisodes à voir, choisie au chargement de la page.
// Après un clic, elle garde sa place en haut (comme pour keepOrder, un 2e clic au même endroit ne doit
// pas tomber sur une autre œuvre), mais une fois à jour elle redevient une ligne normale :
// pas d'épisode à voir = pas de mise en avant. Le choix se refait au prochain chargement.
const spotlightId = ref(null)
const pinned = computed(() => items.value.find((item) => item.entry.id === spotlightId.value) ?? null)
const spotlight = computed(() => ((pinned.value?.progress?.available ?? 0) > 0 ? pinned.value : null))
// l'œuvre choisie d'abord, puis les autres dans l'ordre du back : une seule boucle, un seul gabarit
const ordered = computed(() =>
  pinned.value ? [pinned.value, ...items.value.filter((item) => item !== pinned.value)] : items.value,
)
const toWatch = computed(() => items.value.reduce((sum, item) => sum + Math.max(item.progress?.available ?? 0, 0), 0))

function sessionExpired() {
  auth.logout()
  router.push({ name: 'auth', query: { redirect: '/en-cours' } })
}

// keepOrder : après un clic, on garde l'ordre affiché. Sinon l'œuvre cochée change de place
// (le back trie par dernière modification) et un 2e clic au même endroit cocherait une autre œuvre.
// Le tri du back s'applique au prochain chargement de la page.
async function load(keepOrder = false) {
  try {
    const res = await auth.authFetch('/api/me/watching')
    if (res.status === 401) return sessionExpired()
    if (!res.ok) {
      error.value = `Erreur ${res.status}`
      return
    }
    const fresh = await res.json()
    if (keepOrder) {
      const position = new Map(items.value.map((item, index) => [item.entry.id, index]))
      const placeOf = (item) => position.get(item.entry.id) ?? Number.MAX_SAFE_INTEGER  // nouvelles à la fin
      fresh.sort((a, b) => placeOf(a) - placeOf(b))
    }
    items.value = fresh
    if (!keepOrder) {
      spotlightId.value = fresh.find((item) => (item.progress?.available ?? 0) > 0)?.entry.id ?? null
    }
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

onMounted(load)

const posterOf = ({ entry, work }) => entry.poster ?? work?.poster ?? null

// ---- Libellés ----

function seenLabel({ entry, work }) {
  if (entry.type === 'anime') {
    const total = work?.episodes ? ` / ${work.episodes}` : ''
    return `ép. ${entry.progressEpisode}${total}`
  }
  return episodeLabel(entry.progressSeason ?? 1, entry.progressEpisode)
}

function stateLabel({ entry, work, progress }) {
  if (!progress) return ''                           // film : rien à suivre
  if (!work) return 'infos indisponibles'
  if (progress.finished) return 'terminé'
  if (progress.available > 0) return `${progress.available} dispo`
  const next = nextEpisodeLabel(entry, work)
  return next ? `à jour · ${next}` : 'à jour'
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
    await load(true)                 // le back recalcule la progression ; l'ordre affiché ne bouge pas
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

// ---- Fin d'une œuvre : noter → Déjà vu, puis proposer la suite ----

const SEQUEL_STATUS = { NOT_YET_RELEASED: 'annoncée', RELEASING: 'en diffusion', FINISHED: 'sortie' }

function openRating(item) {
  modalError.value = ''
  rating.value = item
}

// appelée par l'événement "submit" de la modale
async function saveRating({ rating: stars, comment }) {
  const { entry, work } = rating.value
  modalError.value = ''
  try {
    const res = await auth.authFetch(`/api/me/entries/${entry.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'watched', rating: stars, comment }),
    })
    if (res.status === 401) {
      rating.value = null
      return sessionExpired()
    }
    if (!res.ok) {
      const data = await res.json().catch(() => null)
      modalError.value = data?.error ?? `Erreur ${res.status}`
      return
    }
    rating.value = null
    // AniList connaît les suites (même seulement annoncées) : on propose de les suivre
    if (work?.sequels?.length) {
      sequelOffer.value = { title: entry.title, sequels: work.sequels.map((s) => ({ ...s, result: null })) }
    }
    items.value = items.value.filter((i) => i.entry.id !== entry.id)   // partie dans Déjà vu
  } catch (e) {
    modalError.value = e.message     // la modale reste ouverte pour réessayer
  }
}

// La suite part dans À suivre ; si elle est déjà sortie, elle rejoindra En cours au prochain chargement
async function addSequel(sequel) {
  error.value = ''
  try {
    const res = await auth.authFetch('/api/me/entries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'anilist',
        sourceId: sequel.id,
        type: 'anime',
        title: sequel.title,
        status: 'waiting',           // pas d'affiche : la relation AniList n'en donne pas
      }),
    })
    if (res.status === 401) return sessionExpired()
    if (!res.ok && res.status !== 409) {           // 409 : déjà dans mes listes, c'est bon aussi
      const data = await res.json().catch(() => null)
      error.value = data?.error ?? `Erreur ${res.status}`
      return
    }
    sequel.result = res.status === 409 ? 'already' : 'added'   // 409 : peut-être dans Déjà vu, pas À suivre
  } catch (e) {
    error.value = e.message
  }
}

// ---- Retirer une œuvre (abandonnée) ----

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
  <header class="head">
    <h1>En cours</h1>
    <p v-if="items.length" class="count">
      {{ items.length }} œuvre{{ items.length > 1 ? 's' : '' }}<template v-if="toWatch > 0">
        · {{ toWatch }} épisode{{ toWatch > 1 ? 's' : '' }} à voir</template>
    </p>
  </header>

  <p v-if="loading" class="info">Chargement…</p>
  <p v-if="error" class="error">{{ error }}</p>
  <!-- après la notation d'une œuvre finie : ses suites connues -->
  <div v-if="sequelOffer" class="card offer">
    <p>Tu as fini {{ sequelOffer.title }}. La suite existe :</p>
    <ul>
      <li v-for="sequel in sequelOffer.sequels" :key="sequel.id">
        {{ sequel.title }}
        <span v-if="SEQUEL_STATUS[sequel.status]" class="state">({{ SEQUEL_STATUS[sequel.status] }})</span>
        <button v-if="!sequel.result" @click="addSequel(sequel)">À suivre</button>
        <span v-else class="state">{{ sequel.result === 'added' ? '✓ dans À suivre' : '✓ déjà dans tes listes' }}</span>
      </li>
    </ul>
    <button class="link-like" @click="sequelOffer = null">Fermer</button>
  </div>

  <p v-if="!loading && !error && items.length === 0" class="info">
    Rien en cours. Ajoute une série depuis la <RouterLink to="/search">recherche</RouterLink>.
  </p>

  <!-- Une seule boucle : la mise en avant est la 1re ligne, avec la classe .spotlight
       (plus grande affiche, étiquette « À voir maintenant »). Même gabarit pour toutes. -->
  <ul class="watching-list">
    <li
      v-for="item in ordered"
      :key="item.entry.id"
      :class="['card', 'row', { spotlight: item === spotlight, finished: item.progress?.finished }]"
    >
      <!-- l'entrée peut ne pas avoir d'affiche (suite ajoutée depuis un bandeau) : celle de la fiche sinon -->
      <img v-if="posterOf(item)" class="poster" :src="posterOf(item)" :alt="item.entry.title" />
      <div v-else class="poster no-poster" />

      <div class="body">
        <p v-if="item === spotlight" class="kicker">À voir maintenant</p>
        <h2 class="title">{{ item.entry.title }}</h2>

        <!-- div et pas p : un <form> ne peut pas être dans un <p> -->
        <div class="line">
          <!-- rattrapage : un clic sur « vu : … » permet de taper le numéro -->
          <!-- Échap (depuis n'importe quel champ) ou « Annuler » referme sans rien changer -->
          <form v-if="editingId === item.entry.id" class="edit" @submit.prevent="saveEdit(item)"
            @keydown.esc="editingId = null">
            vu :
            <template v-if="item.entry.type === 'tv'">
              S <input v-model="editSeason" type="number" min="1" aria-label="Saison" />
            </template>
            ép. <input ref="editInput" v-model="editEpisode" type="number" min="0" aria-label="Épisode" />
            <button type="submit">OK</button>
            <button type="button" class="link-like" @click="editingId = null">Annuler</button>
          </form>
          <button v-else-if="item.progress" class="seen" title="Changer où j’en suis" @click="startEdit(item)">
            vu : {{ seenLabel(item) }}
          </button>

          <span :class="['state', { available: item.progress?.available > 0 }]">{{ stateLabel(item) }}</span>
        </div>

        <div v-if="item.work?.nextEpisode?.value || item.work?.stale" class="badges">
          <span v-if="confidenceLabel(item.work)" class="badge warn">{{ confidenceLabel(item.work) }}</span>
          <span v-else-if="item.work?.nextEpisode?.confidence === 'confirmed'" class="badge ok">confirmé</span>
          <span v-if="item.work?.stale" class="badge warn">source injoignable, infos peut-être anciennes</span>
        </div>

        <button
          v-if="item.entry.progressEpisode > 0"
          class="summary-toggle"
          @click="toggleSummary(item)"
        >
          {{ openSummaries.has(item.entry.id) ? '▾' : '▸' }} Résumé —
          {{ episodeLabel(item.entry.type === 'tv' ? item.entry.progressSeason ?? 1 : null, item.entry.progressEpisode) }}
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

      <div class="buttons">
        <button v-if="item.progress?.finished" class="next" @click="openRating(item)">
          Terminé — noter
        </button>
        <button
          v-else-if="canMarkNext(item)"
          class="next"
          :disabled="busyId === item.entry.id"
          @click="markNext(item)"
        >
          ✓ {{ episodeLabel(item.progress.next.season, item.progress.next.number) }}
        </button>
        <button class="link-like" @click="ask(item.entry.id, () => removeEntry(item.entry))">
          {{ confirmingId === item.entry.id ? 'Confirmer ?' : 'Retirer' }}
        </button>
      </div>
    </li>
  </ul>

  <FavoriteModal
    v-if="rating"
    :film="rating.entry"
    :initial-rating="rating.entry.rating"
    :initial-comment="rating.entry.comment"
    submit-label="Ajouter à Déjà vu"
    :error="modalError"
    @submit="saveRating"
    @close="rating = null"
  />
</template>

<style scoped>
.head {
  margin-bottom: 1rem;
}

.head h1 {
  margin-bottom: 0.15rem;
}

.count {
  margin: 0;
  color: var(--text-muted);
  font-size: 0.9rem;
}

.watching-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

/* Une ligne par œuvre : affiche | infos | bouton suivant */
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
  flex-shrink: 0;                /* l'affiche garde sa taille quand le titre est long */
}

.no-poster {
  background: var(--surface-2);
}

.body {
  flex: 1;
  min-width: 0;                  /* autorise le titre à se couper avec « … » */
}

.title {
  font-size: 1rem;
  font-weight: 650;
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ---- Mise en avant : même ligne, en plus grand, avec un liseré violet ---- */
.spotlight {
  padding: 0.9rem;
  margin-bottom: 0.6rem;
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 14%, var(--surface)), var(--surface) 70%);
}

.spotlight .poster {
  width: 82px;
  height: 118px;
}

.spotlight .title {
  font-size: 1.2rem;
  white-space: normal;           /* titre en entier sur 2 lignes au besoin */
}

.kicker {
  margin: 0 0 0.2rem;
  color: var(--accent-soft);
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

/* Œuvre finie : liseré violet, elle attend sa note */
.finished {
  border-left: 3px solid var(--accent);
}

.line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.7rem;
  margin: 0.2rem 0;
  font-size: 0.88rem;
}

/* « vu : ép. 4 » et « ▸ Résumé » ont l'air de liens : on annule le style global des boutons */
.seen,
.summary-toggle {
  background: none;
  border: none;
  min-height: 0;
  padding: 0;
  color: var(--text);
  font-weight: normal;
  font-size: inherit;
  text-decoration: underline dotted;
  text-underline-offset: 3px;
}

.summary-toggle {
  color: var(--text-muted);
  font-size: 0.82rem;
}

.state {
  color: var(--text-muted);
}

/* « 3 dispo » : ce qui compte, en violet */
.state.available {
  color: var(--accent-soft);
  font-weight: 600;
}

.badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin: 0.25rem 0;
}

.edit {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.edit input {
  width: 4rem;
}

.summary {
  margin-top: 0.4rem;
  font-size: 0.88rem;
  color: var(--text-muted);
}

.buttons {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.3rem;
  flex-shrink: 0;
}

.next {
  white-space: nowrap;
}

.buttons .link-like {
  font-size: 0.8rem;
}

/* Bandeau de proposition de suite */
.offer {
  margin-bottom: 1rem;
  padding: 0.75rem 1rem;
  border-left: 3px solid var(--accent);
}

.offer p {
  margin: 0 0 0.4rem;
}

.offer ul {
  list-style: none;
  padding: 0;
  margin: 0 0 0.4rem;
}

.offer li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin: 0.4rem 0;
}
</style>
