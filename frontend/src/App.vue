<script setup>
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

// Les 4 listes : en bas de l'écran sur téléphone (à portée de pouce), en haut sur ordinateur.
// Icônes dessinées en SVG (traits), pas d'emoji : nettes partout, couleur du texte.
const LISTS = [
  { to: '/en-cours', label: 'En cours', icon: 'M7 4.5v15l12-7.5z' },
  { to: '/a-suivre', label: 'À suivre', icon: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0' },
  { to: '/a-voir', label: 'À voir', icon: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z' },
  { to: '/deja-vu', label: 'Déjà vu', icon: 'M20 6L9 17l-5-5' },
]
</script>

<template>
  <!-- fond plein (pas de flou) : un flou ferait des onglets « fixed » des enfants de la barre -->
  <header class="topbar">
    <RouterLink to="/" class="logo" aria-label="NeverMiss, accueil">never<b>miss</b></RouterLink>

    <nav v-if="auth.isLoggedIn" class="lists" aria-label="Mes listes">
      <RouterLink v-for="list in LISTS" :key="list.to" :to="list.to" class="list-tab">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="list.icon" /></svg>
        <span>{{ list.label }}</span>
      </RouterLink>
    </nav>

    <div class="tools">
      <RouterLink to="/search" class="icon-link" aria-label="Recherche" title="Recherche">
        <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5L21 21" /></svg>
      </RouterLink>
      <RouterLink v-if="auth.isLoggedIn" to="/reglages" class="icon-link" aria-label="Réglages" title="Réglages">
        <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></svg>
      </RouterLink>
      <RouterLink v-else to="/auth" class="login">Connexion</RouterLink>
    </div>
  </header>

  <main :class="['page', { 'with-tabbar': auth.isLoggedIn }]">
    <RouterView />
  </main>
</template>

<style scoped>
/* ---- Barre du haut : logo, (listes sur ordinateur), recherche et réglages ---- */
.topbar {
  position: sticky;               /* reste collée en haut au défilement */
  top: 0;
  z-index: 10;                    /* passe au-dessus du contenu qui défile dessous */
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.35rem 0.6rem 0.35rem 1rem;
  background: var(--bg);
  border-bottom: 1px solid var(--border);
}

/* NEVERMISS en capitales étroites, comme le titre d'une affiche */
.logo {
  font-family: var(--font-display);
  font-weight: 800;
  font-stretch: 78%;
  font-size: 1.35rem;
  letter-spacing: 0.01em;
  text-transform: uppercase;
  color: var(--text);
  flex: none;
}

.logo b {
  font-weight: 800;
  color: var(--accent);
}

.logo:hover {
  text-decoration: none;
}

.tools {
  display: flex;
  align-items: center;
  gap: 0.15rem;
  margin-left: auto;
}

.icon-link {
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: var(--text-muted);
}

.icon-link:hover,
.icon-link.router-link-active {
  color: var(--text);
  background: var(--surface-2);
}

.login {
  min-height: 44px;
  display: flex;
  align-items: center;
  padding: 0 0.8rem;
  font-weight: 650;
}

/* ---- Les 4 listes : barre fixée en bas de l'écran sur téléphone ---- */
.lists {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 10;
  display: flex;
  justify-content: space-around;
  /* encoche des iPhone récents : la barre ne passe pas sous la barre système */
  padding: 0.3rem 0.25rem calc(0.4rem + env(safe-area-inset-bottom));
  background: var(--bg);
  border-top: 1px solid var(--border);
}

.list-tab {
  flex: 1;
  max-width: 96px;
  min-height: 52px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.15rem;
  color: var(--text-muted);
  font-size: 0.72rem;
  font-weight: 600;
}

.list-tab:hover {
  color: var(--text);
  text-decoration: none;
}

/* Page actuelle : classe ajoutée automatiquement par Vue Router */
.list-tab.router-link-active {
  color: var(--accent);
}

/* ---- Ordinateur : les listes remontent dans la barre du haut ---- */
@media (min-width: 820px) {
  .topbar {
    padding: 0.5rem 2rem;
    gap: 1.5rem;
  }

  .lists {
    position: static;
    padding: 0;
    border: 0;
    gap: 0.25rem;
  }

  .list-tab {
    flex-direction: row;
    max-width: none;
    min-height: 40px;
    gap: 0.4rem;
    padding: 0 0.8rem;
    border-radius: 999px;
    font-size: 0.9rem;
    white-space: nowrap;
  }

  .list-tab svg {
    width: 17px;
    height: 17px;
  }

  .list-tab.router-link-active {
    background: var(--surface-2);
  }
}

/* ---- Zone de contenu ---- */
.page {
  max-width: 1100px;
  margin: 0 auto;                 /* auto à gauche et à droite = centré */
  padding: 1.25rem 1rem 3rem;
}

/* la barre du bas ne doit pas cacher la fin de la page */
.page.with-tabbar {
  padding-bottom: calc(6rem + env(safe-area-inset-bottom));
}

@media (min-width: 820px) {
  .page,
  .page.with-tabbar {
    padding: 2rem 2rem 4rem;
  }
}
</style>
