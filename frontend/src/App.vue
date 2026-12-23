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
    <RouterLink to="/" class="logo" aria-label="NeverMiss, accueil">never<b>miss</b></RouterLink>
    <nav class="tabs">
      <!-- onglets dans l'ordre de la spec : En cours, À suivre, Déjà vu -->
      <template v-if="auth.isLoggedIn">
        <RouterLink to="/en-cours" class="tab">En cours</RouterLink>
        <RouterLink to="/a-suivre" class="tab">À suivre</RouterLink>
        <RouterLink to="/deja-vu" class="tab">Déjà vu</RouterLink>
      </template>
      <RouterLink to="/search" class="tab" aria-label="Recherche">⌕<span class="tab-label">Recherche</span></RouterLink>
      <RouterLink v-if="auth.isLoggedIn" to="/reglages" class="tab" aria-label="Réglages" title="Réglages">⚙<span class="tab-label">Réglages</span></RouterLink>
      <button v-if="auth.isLoggedIn" class="link-like logout" aria-label="Déconnexion" title="Déconnexion" @click="logout">⎋<span class="tab-label">Déconnexion</span></button>
      <RouterLink v-else to="/auth" class="tab">Connexion</RouterLink>
    </nav>
  </header>

  <main class="page">
    <RouterView />
  </main>
</template>

<style scoped>
/* ---- Barre du haut : logo puis onglets en pilules ---- */
.topbar {
  position: sticky;               /* reste collée en haut au défilement */
  top: 0;
  z-index: 10;                    /* passe au-dessus du contenu qui défile dessous */
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem 0.75rem;
  background: rgba(13, 14, 18, 0.85);
  backdrop-filter: blur(10px);    /* le contenu qui passe dessous est flouté */
  border-bottom: 1px solid var(--border);
}

.logo {
  font-weight: 800;
  font-size: 1.15rem;
  letter-spacing: -0.03em;
  color: var(--text);
  flex: none;
}

.logo b {
  color: var(--accent);
}

.logo:hover {
  text-decoration: none;
}

/* Sur téléphone, les onglets défilent de côté plutôt que de passer à la ligne */
.tabs {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  margin-left: auto;
  overflow-x: auto;
  scrollbar-width: none;          /* pas de barre de défilement visible */
}

.tab {
  flex: none;
  display: inline-flex;          /* un lien (inline) ne prend pas de hauteur sans ça */
  align-items: center;
  min-height: 40px;              /* assez haut pour le pouce */
  padding: 0.4rem 0.6rem;
  border-radius: 999px;
  font-size: 0.9rem;
  color: var(--text-muted);
  white-space: nowrap;
}

.tab:hover {
  color: var(--text);
  text-decoration: none;
}

/* Page actuelle : classe ajoutée automatiquement par Vue Router */
.tab.router-link-active {
  background: var(--surface-2);
  color: var(--text);
}

/* « Recherche » écrit en toutes lettres seulement s'il y a la place */
.tab-label {
  display: none;
  margin-left: 0.35em;
}

.logout {
  flex: none;
  font-size: 0.9rem;
  text-decoration: none;
}

/* Petits téléphones : onglets plus serrés pour tenir sur une ligne */
@media (max-width: 420px) {
  .tabs {
    gap: 0;
  }

  .tab {
    padding: 0.4rem 0.45rem;
    font-size: 0.85rem;
  }
}

/* Très petits téléphones (≤ 380 px) : avec l'onglet ⚙, il faut gagner encore quelques pixels */
@media (max-width: 380px) {
  .topbar {
    padding: 0.6rem 0.5rem;
  }

  .logo {
    font-size: 1rem;
  }

  .tab {
    padding: 0.4rem 0.32rem;
    font-size: 0.82rem;
  }
}

@media (min-width: 700px) {
  .topbar {
    padding: 0.75rem 2rem;
  }

  .tab-label {
    display: inline;
  }

  .tab {
    padding: 0.4rem 0.8rem;
  }
}

/* ---- Zone de contenu ---- */
.page {
  max-width: 1100px;
  margin: 0 auto;                 /* auto à gauche et à droite = centré */
  padding: 1.25rem 1rem 3rem;
}

@media (min-width: 700px) {
  .page {
    padding: 2rem 2rem 4rem;
  }
}
</style>
