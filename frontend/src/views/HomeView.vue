<script setup>
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>
<template>
  <section class="hero">
    <!-- même logo que la barre du haut, en grand -->
    <h1 class="logo">never<b>miss</b></h1>
    <p>Les sorties de tes séries et anime, sans en rater une.</p>
    <div class="cta">
      <!-- des liens (on change de page) qui ont l'apparence de boutons -->
      <RouterLink v-if="auth.isLoggedIn" to="/en-cours" class="cta-link primary">Mes séries en cours</RouterLink>
      <RouterLink to="/search" :class="['cta-link', auth.isLoggedIn ? 'ghost' : 'primary']">Rechercher</RouterLink>
      <RouterLink v-if="!auth.isLoggedIn" to="/auth" class="cta-link ghost">Connexion</RouterLink>
    </div>
  </section>
</template>

<style scoped>
.hero {
  padding: clamp(3rem, 12vh, 7rem) 0 3rem;
  text-align: center;
}

.logo {
  font-size: clamp(3rem, 13vw, 6.5rem); /* grand titre qui s'adapte à la largeur de l'écran */
  font-weight: 800;
  letter-spacing: -0.04em;
  line-height: 1;
  margin: 0 0 0.3em;
}

.logo b {
  color: var(--accent);
}

.hero p {
  font-size: clamp(1.05rem, 3.5vw, 1.25rem);
  color: var(--text-muted);
  margin: 0 auto 2rem;
  max-width: 28ch;               /* phrase sur 2 lignes équilibrées sur téléphone */
}

.cta {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
}

/* Liens habillés comme les boutons globaux (main.css) */
.cta-link {
  display: inline-flex;
  align-items: center;
  min-height: 46px;
  padding: 0 1.5em;
  border-radius: var(--radius-btn);
  font-weight: 650;
  text-decoration: none;
  transition: background-color 0.15s;
}

.cta-link.primary {
  background: var(--accent);
  color: var(--accent-ink);
}

.cta-link.primary:hover {
  background: var(--accent-hover);
}

.cta-link.ghost {
  border: 1px solid var(--border-strong);
  color: var(--text);
}

.cta-link.ghost:hover {
  background: var(--surface-2);
}
</style>
