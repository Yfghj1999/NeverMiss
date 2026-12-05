# NeverMiss — frontend

Application Vue 3 (Vite, Vue Router, Pinia). L'installation complète du projet et son
architecture sont décrites dans le [README principal](../README.md).

## Commandes (depuis `frontend/`)

| Commande | Rôle |
|---|---|
| `npm run dev` | serveur de développement sur http://localhost:5173 (`/api/*` redirigé vers l'API sur le port 3000) |
| `npm run build` | build de production dans `dist/` |
| `npx vitest run` | tests unitaires (Vitest + Vue Test Utils) |
| `npm run lint` | lint (oxlint + ESLint) |
| `npm run test:e2e` | test de bout en bout Playwright (première fois : `npx playwright install`) |

## Organisation de `src/`

| Dossier | Contenu |
|---|---|
| `views/` | les pages : accueil, connexion, recherche, favoris |
| `components/` | `MediaCard` (carte d'affiche), `FavoriteModal` (note et commentaire) |
| `stores/auth.js` | session : tokens, connexion, renouvellement automatique (`authFetch`) |
| `router/` | routes et garde des pages protégées |
| `assets/main.css` | styles globaux et variables de couleurs |
| `__tests__/` | tests unitaires |
