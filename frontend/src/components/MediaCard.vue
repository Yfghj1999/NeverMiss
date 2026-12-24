<script setup>
import { TYPE_LABELS } from '@/labels'

defineProps({
  title: { type: String, required: true },
  poster: { type: String, default: null },   // null = pas d'affiche
  type: { type: String, required: true },    // 'movie' | 'tv' | 'anime'
  year: { type: String, default: '' },       // vide = année inconnue
})
</script>

<template>
  <!-- « tile » et pas « card » : l'affiche et le titre posés sur le fond, sans boîte autour -->
  <li class="tile">
    <div class="poster">
      <img v-if="poster" :src="poster" :alt="title" loading="lazy" />
      <span v-else class="no-poster">{{ title }}</span>
      <!-- trou n°1 : badge posé sur l'affiche (note TMDB dans la recherche) -->
      <slot name="badge" />
    </div>

    <h3 class="title" :title="title">{{ title }}</h3>
    <p class="meta">
      <span class="pill">{{ TYPE_LABELS[type] ?? type }}</span>
      <span v-if="year">{{ year }}</span>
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
.tile {
  display: flex;
  flex-direction: column;
  min-width: 0;                  /* le titre peut se couper avec « … » au lieu d'élargir la grille */
}

.poster {
  position: relative;            /* repère pour les badges du slot "badge" */
  aspect-ratio: 2 / 3;
  overflow: hidden;
  border-radius: var(--radius-card);
  background: var(--surface);
  border: 1px solid var(--border);
}

.poster img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.25s;
}

.tile:hover .poster img {
  transform: scale(1.04);
}

/* Pas d'affiche : le titre en grand à la place */
.no-poster {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 1rem;
  text-align: center;
  font-weight: 700;
  color: var(--text-muted);
}

.title {
  font-family: var(--font-body);
  font-size: 0.88rem;
  font-weight: 650;
  margin: 0.55rem 0 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.meta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0.1rem 0 0.5rem;
  font-size: 0.78rem;
  color: var(--text-muted);
}

/* Type de l'œuvre (Film, Série, Anime) en petite étiquette */
.pill {
  padding: 0 0.4rem;
  border-radius: 6px;
  background: var(--surface-2);
  color: #cfc9bf;
}

.actions {
  display: flex;                 /* 1 bouton = toute la largeur, 2 = moitié chacun */
  flex-wrap: wrap;               /* 3 boutons : le premier seul sur sa ligne (voir plus bas) */
  gap: 0.4rem;
  margin-top: auto;              /* toujours en bas de la carte */
}

/* Les boutons viennent de la page parente : :slotted() permet de les cibler d'ici */
.actions :slotted(button) {
  flex: 1;
  min-width: 0;                  /* autorise le bouton à rétrécir sous la largeur de son texte */
  padding-left: 0.25em;
  padding-right: 0.25em;
  font-size: 0.82rem;            /* « Confirmer ? » tient sur une demi-carte, même à 360 px */
  white-space: nowrap;           /* interdit le retour à la ligne : hauteur toujours fixe */
  overflow: hidden;              /* filet de sécurité : si le texte ne tient vraiment pas… */
  text-overflow: ellipsis;       /* …il se termine par « … » au lieu de déborder */
}

/* 3 boutons (série sortie : Je regarde, À voir, Déjà vu) : le principal prend toute la ligne */
.actions :slotted(button:first-child:nth-last-child(3)) {
  flex-basis: 100%;
}

/* Très petits téléphones (≤ 380 px) : demi-carte plus étroite, texte un cran plus petit */
@media (max-width: 380px) {
  .actions :slotted(button) {
    font-size: 0.76rem;
  }
}
</style>