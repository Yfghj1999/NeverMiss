<script setup>
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>
<template>
  <section class="hero">
    <h1>NeverMiss</h1>
    <p>Recherche des films et séries, et garde tes favoris.</p>
    <div class="cta">
      <!-- des liens (on change de page) qui ont l'apparence de boutons -->
      <RouterLink to="/search" class="cta-primary">Rechercher</RouterLink>
      <RouterLink v-if="!auth.isLoggedIn" to="/auth" class="cta-secondary">Connexion</RouterLink>
    </div>
  </section>
</template>

<style scoped>
.hero {
  padding: 4rem 0 3rem;
  text-align: center;
}

.hero h1 {
  font-size: clamp(4rem, 12vw, 8rem); /* grand titre qui s'adapte à la largeur de l'écran */
  color: var(--accent-text);
  margin-bottom: 0.25em;
}

.hero p {
  font-size: 1.25rem;
  color: var(--text-muted);
  margin: 0 0 2rem;
}

.cta {
  display: flex;
  justify-content: center;
  gap: 1rem;
}

/* Liens habillés comme les boutons globaux (main.css) */
.cta-primary,
.cta-secondary {
  padding: 0.6em 1.6em;
  border: 1px solid var(--accent);
  font-weight: 600;
  transition: background-color 0.2s, border-color 0.2s;
}

.cta-primary {
  background: var(--accent);
  color: #fff;
}

.cta-primary:hover {
  background: var(--accent-hover);
  border-color: var(--accent-hover);
  text-decoration: none;
}

.cta-secondary {
  background: #fff;              /* même style que le bouton "Retirer" */
  border-color: #fff;
  color: #000;
}

.cta-secondary:hover {
  background: #ddd;
  border-color: #ddd;
  text-decoration: none;
}
</style>
