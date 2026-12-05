<script setup>
const TYPE_LABELS = { movie: 'Film', tv: 'Série', anime: 'Anime' }

defineProps({
  title: { type: String, required: true },
  poster: { type: String, default: null },   // null = pas d'affiche
  type: { type: String, required: true },    // 'movie' | 'tv' | 'anime'
  year: { type: String, default: '' },       // vide = année inconnue
})
</script>

<template>
  <li class="card">
    <div class="poster">
      <img v-if="poster" :src="poster" :alt="title" loading="lazy" />
      <span v-else class="no-poster">{{ title }}</span>
      <!-- trou n°1 : badge posé sur l'affiche (note TMDB dans la recherche) -->
      <slot name="badge" />
    </div>

    <h3 class="title" :title="title">{{ title }}</h3>
    <p class="meta">
      <span v-if="year">{{ year }} · </span>
      {{ TYPE_LABELS[type] ?? type }}
    </p>

    <!-- trou n°2 (slot par défaut) : contenu en plus (étoiles, commentaire) -->
    <slot />

    <!-- trou n°3 : boutons, collés en bas de la carte -->
    <div class="actions">
      <slot name="actions" />
    </div>
  </li>
</template>

<style scoped>
.card {
  display: flex;
  flex-direction: column;
  background: var(--surface);
}

.poster {
  position: relative;            /* repère pour les badges du slot "badge" */
  aspect-ratio: 2 / 3;
  overflow: hidden;
}

.poster img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.2s;
}

.card:hover .poster img {
  transform: scale(1.04);
}

.no-poster {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 1rem;
  text-align: center;
  font-family: var(--font-title);
  font-size: 1.5rem;
  color: var(--text-muted);
}

.title {
  font-size: 1.3rem;
  margin: 0.6rem 0.6rem 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.meta {
  margin: 0 0.6rem 0.6rem;
  font-size: 0.9rem;
  color: var(--text-muted);
}

.actions {
  display: flex;                 /* 1 bouton = toute la largeur, 2 = moitié chacun */
  margin-top: auto;              /* toujours en bas de la carte */
}

/* Les boutons viennent de la page parente : :slotted() permet de les cibler d'ici */
.actions :slotted(button) {
  flex: 1;
  min-width: 0;                  /* autorise le bouton à rétrécir sous la largeur de son texte */
  padding-left: 0.4em;           /* moins de marge intérieure : le texte tient dans une demi-carte */
  padding-right: 0.4em;
  font-size: 0.9rem;             /* un peu plus petit : « Confirmer ? » tient sur une ligne */
  white-space: nowrap;           /* interdit le retour à la ligne : hauteur toujours fixe */
  overflow: hidden;              /* filet de sécurité : si le texte ne tient vraiment pas… */
  text-overflow: ellipsis;       /* …il se termine par « … » au lieu de déborder */
}
</style>