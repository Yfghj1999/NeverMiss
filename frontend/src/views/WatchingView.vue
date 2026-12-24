<script setup>
// Page « En cours » : ce que je regarde, où j'en suis, ce qui est sorti, et « suivant » en un clic.
// Le back calcule tout (GET /api/me/watching : progression, épisode suivant, ordre) : la page affiche.
// Look « Affiche » : l'épisode à voir maintenant en grand en haut, le reste en grille d'affiches ;
// un clic sur une affiche ouvre un panneau avec le reste (rattrapage, résumé, retirer).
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

// Panneau du bas (un clic sur une affiche) : retrouvé par son id, car la liste est rechargée
// après chaque enregistrement (les objets changent, l'id reste)
const sheet = ref(null)
const sheetId = ref(null)
const sheetItem = computed(() => items.value.find((item) => item.entry.id === sheetId.value) ?? null)

async function openSheet(item) {
  sheetId.value = item.entry.id
  editingId.value = null
  await nextTick()
  sheet.value?.showModal()
}

function closeSheet() {
  sheet.value?.close()
}

// clic sur le fond assombri (le <dialog> lui-même, pas son contenu) = fermer
function onSheetClick(event) {
  if (event.target === sheet.value) closeSheet()
}

// Mise en avant : la première œuvre qui a des épisodes à voir, choisie au chargement de la page.
// Après un clic, elle garde sa place en haut (comme pour keepOrder, un 2e clic au même endroit ne doit
// pas tomber sur une autre œuvre), mais une fois à jour elle redevient une ligne normale :
// pas d'épisode à voir = pas de mise en avant. Le choix se refait au prochain chargement.
const spotlightId = ref(null)
const pinned = computed(() => items.value.find((item) => item.entry.id === spotlightId.value) ?? null)
const spotlight = computed(() => ((pinned.value?.progress?.available ?? 0) > 0 ? pinned.value : null))
// l'œuvre choisie d'abord, puis les autres dans l'ordre du back : une seule boucle, un seul gabarit
// la grille : tout sauf l'œuvre en grand (elle garde sa place en haut tant qu'elle a à voir)
const rest = computed(() => items.value.filter((item) => item !== spotlight.value))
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

// Sous une affiche : court (« 3 dispo », « à jour · ven. 16 janv. »), le détail est dans le panneau
const shortDate = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
function tileState({ work, progress }) {
  if (!work) return 'infos indisponibles'
  if (progress.finished) return 'terminé'
  if (progress.available > 0) return `${progress.available} dispo`
  const airsAt = work.nextEpisode?.value?.airsAt
  return airsAt ? `à jour · ${shortDate.format(new Date(airsAt))}` : 'à jour'
}

// Barre d'avancement : seulement si on connaît le nombre d'épisodes (anime : de l'œuvre ;
// série : de la saison en cours). Sans total, pas de barre plutôt qu'une barre fausse.
function progressOf({ entry, work, progress }) {
  const total = entry.type === 'anime'
    ? work?.episodes
    : work?.seasons?.find((season) => season.number === (entry.progressSeason ?? 1))?.episodes
  if (!total) return null
  return {
    width: `${Math.min(100, (entry.progressEpisode / total) * 100)}%`,
    done: !((progress?.available ?? 0) > 0),          // grise quand il n'y a rien à voir
    label: `${entry.progressEpisode} / ${total}`,
  }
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
  editInput.value?.focus()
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
  closeSheet()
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
    closeSheet()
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
        <span v-if="SEQUEL_STATUS[sequel.status]" class="muted">({{ SEQUEL_STATUS[sequel.status] }})</span>
        <button v-if="!sequel.result" @click="addSequel(sequel)">À suivre</button>
        <span v-else class="muted">{{ sequel.result === 'added' ? '✓ dans À suivre' : '✓ déjà dans tes listes' }}</span>
      </li>
    </ul>
    <button class="link-like" @click="sequelOffer = null">Fermer</button>
  </div>

  <p v-if="!loading && !error && items.length === 0" class="info">
    Rien en cours. Ajoute une série depuis la <RouterLink to="/search">recherche</RouterLink>.
  </p>

  <!-- L'épisode à voir maintenant, en grand, sur son affiche floutée -->
  <section v-if="spotlight" class="hero" aria-label="À voir maintenant">
    <img v-if="posterOf(spotlight)" class="hero-bg" :src="posterOf(spotlight)" alt="" aria-hidden="true" />
    <div class="hero-body">
      <img v-if="posterOf(spotlight)" class="hero-poster" :src="posterOf(spotlight)" :alt="spotlight.entry.title" />
      <div class="hero-text">
        <p class="kicker">À voir maintenant</p>
        <h2 class="hero-title">{{ spotlight.entry.title }}</h2>
        <p class="hero-line">{{ stateLabel(spotlight) }}</p>
        <div v-if="progressOf(spotlight)" class="hero-progress">
          <div class="progress"><span :style="{ width: progressOf(spotlight).width }" /></div>
          <span>{{ progressOf(spotlight).label }}</span>
        </div>
      </div>
    </div>
    <div class="hero-actions">
      <button
        v-if="canMarkNext(spotlight)"
        class="hero-next"
        :disabled="busyId === spotlight.entry.id"
        @click="markNext(spotlight)"
      >
        ✓ Vu l’{{ episodeLabel(spotlight.progress.next.season, spotlight.progress.next.number) }}
      </button>
      <button class="btn-ghost hero-more" @click="openSheet(spotlight)">Plus</button>
    </div>
  </section>

  <!-- Le reste : une affiche par œuvre, « ✓ ép. N » dessous en un clic -->
  <ul v-if="rest.length" class="media-grid">
    <li v-for="item in rest" :key="item.entry.id" :class="['tile', { finished: item.progress?.finished }]">
      <button class="poster" :aria-label="`${item.entry.title} : où j’en suis, résumé, retirer`" @click="openSheet(item)">
        <img v-if="posterOf(item)" :src="posterOf(item)" alt="" loading="lazy" />
        <span v-else class="no-poster">{{ item.entry.title }}</span>
        <span v-if="item.progress?.available > 0" class="dispo">{{ item.progress.available }}</span>
      </button>
      <h3 class="title" :title="item.entry.title">{{ item.entry.title }}</h3>
      <div v-if="progressOf(item)" :class="['progress', { done: progressOf(item).done }]">
        <span :style="{ width: progressOf(item).width }" />
      </div>
      <p :class="['state', { available: item.progress?.available > 0 }]">{{ tileState(item) }}</p>
      <button v-if="item.progress?.finished" class="next" @click="openRating(item)">Noter</button>
      <button
        v-else-if="canMarkNext(item)"
        class="next"
        :disabled="busyId === item.entry.id"
        @click="markNext(item)"
      >
        ✓ {{ episodeLabel(item.progress.next.season, item.progress.next.number) }}
      </button>
    </li>
  </ul>

  <!-- Panneau du bas : tout ce qui n'est pas « suivant » -->
  <dialog ref="sheet" class="sheet" @click="onSheetClick" @close="sheetId = null">
    <div v-if="sheetItem" class="sheet-body">
      <div class="sheet-head">
        <h2>{{ sheetItem.entry.title }}</h2>
        <button class="link-like" @click="closeSheet">Fermer</button>
      </div>
      <p class="muted">{{ stateLabel(sheetItem) }}</p>
      <div v-if="confidenceLabel(sheetItem.work) || sheetItem.work?.stale || sheetItem.work?.nextEpisode?.confidence === 'confirmed'" class="badges">
        <span v-if="confidenceLabel(sheetItem.work)" class="badge warn">{{ confidenceLabel(sheetItem.work) }}</span>
        <span v-else-if="sheetItem.work?.nextEpisode?.confidence === 'confirmed'" class="badge ok">confirmé</span>
        <span v-if="sheetItem.work?.stale" class="badge warn">source injoignable, infos peut-être anciennes</span>
      </div>

      <!-- rattrapage : taper le numéro du dernier épisode vu ; Échap ou « Annuler » referme -->
      <form v-if="editingId === sheetItem.entry.id" class="edit" @submit.prevent="saveEdit(sheetItem)"
        @keydown.esc.stop="editingId = null">
        vu :
        <template v-if="sheetItem.entry.type === 'tv'">
          S <input v-model="editSeason" type="number" min="1" aria-label="Saison" />
        </template>
        ép. <input ref="editInput" v-model="editEpisode" type="number" min="0" aria-label="Épisode" />
        <button type="submit">OK</button>
        <button type="button" class="link-like" @click="editingId = null">Annuler</button>
      </form>
      <button v-else class="btn-ghost" @click="startEdit(sheetItem)">
        Où j’en suis : {{ seenLabel(sheetItem) }} — changer
      </button>

      <template v-if="sheetItem.entry.progressEpisode > 0">
        <button class="btn-ghost" @click="toggleSummary(sheetItem)">
          {{ openSummaries.has(sheetItem.entry.id) ? 'Cacher le résumé' : 'Résumé' }} —
          {{ episodeLabel(sheetItem.entry.type === 'tv' ? sheetItem.entry.progressSeason ?? 1 : null, sheetItem.entry.progressEpisode) }}
        </button>
        <div v-if="openSummaries.has(sheetItem.entry.id)" class="summary">
          <template v-if="summaries[sheetItem.entry.id]?.loading">Chargement…</template>
          <template v-else-if="summaries[sheetItem.entry.id]?.error">{{ summaries[sheetItem.entry.id].error }}</template>
          <template v-else-if="summaries[sheetItem.entry.id]?.data?.overview">
            <strong v-if="summaries[sheetItem.entry.id].data.title">{{ summaries[sheetItem.entry.id].data.title }} — </strong>
            {{ summaries[sheetItem.entry.id].data.overview }}
            <em v-if="summaries[sheetItem.entry.id].data.language === 'en'">(en anglais)</em>
          </template>
          <template v-else>Pas de résumé disponible.</template>
        </div>
      </template>

      <button v-if="sheetItem.progress?.finished" @click="openRating(sheetItem)">Terminé — noter</button>
      <button
        :class="['link-like', 'remove', { confirming: confirmingId === sheetItem.entry.id }]"
        @click="ask(sheetItem.entry.id, () => removeEntry(sheetItem.entry))"
      >
        {{ confirmingId === sheetItem.entry.id ? 'Confirmer ?' : 'Retirer de mes listes' }}
      </button>
    </div>
  </dialog>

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
  margin-bottom: 0.3rem;
}

.count,
.muted {
  margin: 0;
  color: var(--text-muted);
  font-size: 0.9rem;
}

/* ---- L'épisode à voir maintenant : son affiche floutée et assombrie en fond ---- */
.hero {
  position: relative;
  overflow: hidden;
  margin: 0 -1rem 1.5rem;           /* bord à bord sur téléphone */
  padding: 1.25rem 1rem 1rem;
  background: var(--surface);
  isolation: isolate;               /* le fond reste derrière le texte */
}

.hero-bg {
  position: absolute;
  inset: -40px;
  z-index: -1;
  width: calc(100% + 80px);
  height: calc(100% + 80px);
  object-fit: cover;
  filter: blur(28px) brightness(0.45) saturate(1.3);
}

.hero-body {
  display: flex;
  gap: 1rem;
  align-items: flex-end;
}

.hero-poster {
  width: 104px;
  aspect-ratio: 2 / 3;
  object-fit: cover;
  border-radius: 6px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
  flex: none;
}

.hero-text {
  flex: 1;
  min-width: 0;
}

.kicker {
  display: inline-block;
  margin: 0 0 0.5rem;
  padding: 0.15rem 0.5rem;
  border-radius: 4px;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

/* titre d'affiche : capitales étroites, sur 3 lignes au plus */
.hero-title {
  margin: 0 0 0.35rem;
  font-size: 1.9rem;
  font-weight: 800;
  font-stretch: 75%;
  line-height: 0.95;
  text-transform: uppercase;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.hero-line {
  margin: 0;
  color: #e2dcd2;
  font-size: 0.92rem;
}

.hero-progress {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin-top: 0.6rem;
  font-size: 0.8rem;
  color: #e2dcd2;
}

.hero-progress .progress {
  flex: 1;
  height: 6px;
  background: rgba(244, 241, 236, 0.22);
}

.hero-actions {
  display: flex;
  gap: 0.6rem;
  margin-top: 1rem;
}

.hero-next {
  flex: 1;
  min-height: 48px;
  background: var(--text);
  color: var(--bg);
  font-size: 1rem;
}

.hero-next:hover {
  background: #ffffff;
}

.hero-more {
  min-height: 48px;
  min-width: 96px;
  border-color: rgba(244, 241, 236, 0.4);
}

@media (min-width: 820px) {
  .hero {
    margin: 0 0 2rem;
    padding: 2rem;
    border-radius: var(--radius-card);
  }

  .hero-poster {
    width: 150px;
  }

  .hero-title {
    font-size: 3rem;
  }

  .hero-actions {
    max-width: 420px;
  }
}

/* ---- Grille d'affiches ---- */
.tile {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;
}

/* l'affiche est un bouton : elle ouvre le panneau */
.poster {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 2 / 3;
  min-height: 0;
  padding: 0;
  overflow: hidden;
  border-radius: var(--radius-card);
  background: var(--surface);
  border: 1px solid var(--border);
}

.poster:hover {
  background: var(--surface);
}

.poster img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.no-poster {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 0.5rem;
  color: var(--text-muted);
  font-size: 0.8rem;
  font-weight: 700;
}

/* nombre d'épisodes sortis à voir, posé sur l'affiche */
.dispo {
  position: absolute;
  top: 6px;
  left: 6px;
  min-width: 1.5rem;
  padding: 0.05rem 0.4rem;
  border-radius: 4px;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 0.8rem;
  font-weight: 800;
}

.title {
  margin: 0.2rem 0 0;
  font-family: var(--font-body);
  font-size: 0.85rem;
  font-weight: 650;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.state {
  margin: 0;
  color: var(--text-muted);
  font-size: 0.76rem;
  line-height: 1.3;
}

.state.available {
  color: var(--accent);
  font-weight: 650;
}

.next {
  margin-top: auto;               /* boutons alignés en bas d'une ligne d'affiches */
  padding: 0.3em 0.4em;
  font-size: 0.82rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* œuvre finie : liseré abricot autour de l'affiche, elle attend sa note */
.finished .poster {
  border-color: var(--accent);
}

/* ---- Panneau du bas ---- */
.sheet {
  width: 100%;
  max-width: 100%;
  margin: auto 0 0;               /* collé en bas de l'écran */
  padding: 0;
  border: 0;
  border-top: 1px solid var(--border-strong);
  border-radius: 14px 14px 0 0;
  background: var(--surface);
  color: var(--text);
}

.sheet::backdrop {
  background: rgba(0, 0, 0, 0.65);
}

.sheet-body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1.1rem 1rem calc(1.25rem + env(safe-area-inset-bottom));
}

.sheet-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
}

.sheet-head h2 {
  margin: 0;
  font-size: 1.3rem;
}

@media (min-width: 820px) {
  .sheet {
    max-width: 480px;
    margin: auto;
    border: 1px solid var(--border-strong);
    border-radius: 14px;
  }
}

.badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.edit {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.edit input {
  width: 4.5rem;
}

.summary {
  font-size: 0.9rem;
  color: var(--text-muted);
}

.remove {
  align-self: flex-start;
  min-height: 44px;
}

.remove.confirming {
  color: var(--error);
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
