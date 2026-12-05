<script setup>
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()

async function logout() {
  await auth.signOut()
  router.push('/')
}
</script>

<template>
  <header class="topbar">
    <RouterLink to="/" class="logo">NeverMiss</RouterLink>

    <nav class="links">
      <!-- onglets dans l'ordre de la spec : En cours, À suivre, Déjà vu -->
      <template v-if="auth.isLoggedIn">
        <RouterLink to="/en-cours">En cours</RouterLink>
        <RouterLink to="/a-suivre">À suivre</RouterLink>
        <RouterLink to="/deja-vu">Déjà vu</RouterLink>
      </template>
      <RouterLink to="/search">Recherche</RouterLink>
      <button v-if="auth.isLoggedIn" class="link-button" @click="logout">Déconnexion</button>
      <RouterLink v-else to="/auth">Connexion</RouterLink>
    </nav>
  </header>

  <main class="page">
    <RouterView />
  </main>
</template>

<style scoped>
/* ---- Barre du haut ---- */
.topbar {
  position: sticky;              /* reste collée en haut au défilement */
  top: 0;
  z-index: 10;                   /* passe au-dessus du contenu qui défile dessous */
  display: flex;
  align-items: center;           /* centre verticalement logo et liens */
  justify-content: space-between;/* logo à gauche, liens à droite */
  padding: 0.75rem 2rem;
  background: var(--surface);
}

.logo {
  font-family: var(--font-title);
  font-size: 2rem;
  letter-spacing: 0.04em;
  color: var(--accent-text);
}

.logo:hover {
  text-decoration: none;         /* pas de soulignement sur le logo */
}

/* ---- Liens de navigation ---- */
.links {
  display: flex;
  align-items: center;
  gap: 1.5rem;                   /* espace entre les liens, remplace les "|" */
}

.links a,
.link-button {
  color: var(--text);
  font-family: var(--font-title); /* même police que le logo */
  font-size: 1.3rem;              /* Bebas est étroite : plus grand pour rester lisible */
  letter-spacing: 0.04em;
  transition: color 0.2s;
}

.links a:hover,
.link-button:hover {
  color: var(--accent-text);
  text-decoration: none;
}

/* Page actuelle : classe ajoutée automatiquement par Vue Router */
.links a.router-link-active {
  color: var(--accent-text);
}

/* Bouton qui a l'apparence d'un lien : on annule le style global des boutons */
.link-button {
  background: none;
  border: none;
  padding: 0;
  font-weight: normal;
}

/* ---- Zone de contenu ---- */
.page {
  max-width: 1100px;
  margin: 0 auto;                /* auto à gauche et à droite = centré */
  padding: 2rem;
}
</style>