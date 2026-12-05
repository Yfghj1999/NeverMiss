<script setup>
import { ref, onMounted } from 'vue'
import { TYPE_LABELS } from '@/labels'

// Données reçues de la page parente
const props = defineProps({
  film: { type: Object, required: true },             // { title, poster, type, releaseDate? }
  initialRating: { type: Number, default: 0 },        // pré-remplissage pour "Modifier"
  initialComment: { type: String, default: '' },
  submitLabel: { type: String, default: 'Ajouter' },  // "Ajouter" ou "Enregistrer"
  error: { type: String, default: '' },               // erreur API affichée dans la modale
})

// Événements envoyés à la page parente
const emit = defineEmits(['submit', 'close'])

const MAX_COMMENT = 280
const dialog = ref(null)                   // référence vers la balise <dialog>
const rating = ref(props.initialRating)
const comment = ref(props.initialComment)

// La page affiche le composant avec v-if : dès qu'il apparaît, on ouvre la fenêtre
onMounted(() => dialog.value.showModal())

// Recliquer sur la note actuelle la remet à 0
function setRating(value) {
  rating.value = rating.value === value ? 0 : value
}

// Clic en dehors du contenu = clic sur le <dialog> lui-même → on ferme
function onDialogClick(event) {
  if (event.target === dialog.value) emit('close')
}

function submit() {
  emit('submit', { rating: rating.value, comment: comment.value.trim() })
}
</script>

<template>
  <dialog
    ref="dialog"
    class="modal"
    @click="onDialogClick"
    @cancel.prevent="emit('close')"
  >
    <form class="content" @submit.prevent="submit">
      <div class="head">
        <img v-if="film.poster" :src="film.poster" :alt="film.title" />
        <div>
          <h2>{{ film.title }}</h2>
          <p class="meta">
            <span v-if="film.releaseDate">{{ film.releaseDate.slice(0, 4) }} · </span>
            {{ TYPE_LABELS[film.type] ?? film.type }}
          </p>
        </div>
      </div>

      <fieldset class="stars">
        <legend>Ta note</legend>
        <button
          v-for="n in 5"
          :key="n"
          type="button"
          class="star"
          :class="{ active: n <= rating }"
          :aria-label="`${n} sur 5`"
          @click="setRating(n)"
        >★</button>
      </fieldset>

      <label for="comment">Commentaire</label>
      <textarea id="comment" v-model="comment" :maxlength="MAX_COMMENT" rows="3" />
      <p class="counter">{{ comment.length }}/{{ MAX_COMMENT }}</p>

      <p v-if="error" class="error">{{ error }}</p>

      <div class="actions">
        <button type="button" class="secondary" @click="emit('close')">Annuler</button>
        <button type="submit">{{ submitLabel }}</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.modal {
  padding: 0;                     /* le padding va sur .content (voir ci-dessous) */
  border: none;
  width: min(480px, 90vw);        /* 480px, ou 90% de l'écran s'il est plus petit */
  background: var(--surface);
  color: var(--text);
}

.modal::backdrop {
  background: rgba(0, 0, 0, 0.7); /* assombrit la page derrière */
}

.content {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1.5rem;
}

.head {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.head img {
  width: 80px;
  aspect-ratio: 2 / 3;
  object-fit: cover;
}

.head h2 {
  margin: 0;
}

.meta {
  margin: 0;
  color: var(--text-muted);
}

/* ---- Étoiles ---- */
.stars {
  display: flex;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  border: none;                   /* un fieldset a une bordure par défaut */
}

.stars legend {
  margin-bottom: 0.25rem;
}

.star {
  padding: 0;
  border: none;
  background: none;
  font-size: 2rem;
  line-height: 1;
  color: var(--disabled);         /* étoile éteinte */
  transition: color 0.2s, transform 0.2s;
}

.star:hover {
  background: none;               /* annule le fond rouge du survol global */
  transform: scale(1.15);
}

.star.active {
  color: var(--accent-text);      /* étoile allumée */
}

/* ---- Commentaire ---- */
textarea {
  background: var(--bg);          /* sinon même couleur que la modale : champ invisible */
  resize: vertical;               /* agrandissable en hauteur seulement */
}

.counter {
  align-self: flex-end;
  margin: 0;
  font-size: 0.85rem;
  color: var(--text-muted);
}

/* ---- Boutons ---- */
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
}

.secondary {
  background: transparent;
  border-color: var(--text-muted);
  color: var(--text);
}

.secondary:hover {
  background: var(--bg);
  border-color: var(--text-muted);
}
</style>