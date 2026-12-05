# NeverMiss — frontend

Application Vue 3 (Vite, Vue Router, Pinia). L'installation complète du projet et son
architecture sont décrites dans le [README principal](../README.md).

## Commandes (depuis `frontend/`)

| Commande | Rôle |
|---|---|
| `npm run dev` | serveur de développement sur http://localhost:5173 (`/api/*` redirigé vers l'API sur le port 3000) |
| `npm run build` | build de production dans `dist/` |
| `npm run lint` | lint (oxlint + ESLint) |

## Organisation de `src/`

| Dossier | Contenu |
|---|---|
| `views/` | les pages : accueil, connexion, recherche, favoris |
| `components/` | `MediaCard` (carte d'affiche), `FavoriteModal` (note et commentaire) |
| `stores/auth.js` | session : tokens, connexion, renouvellement automatique (`authFetch`) |
| `router/` | routes et garde des pages protégées |
| `assets/main.css` | styles globaux et variables de couleurs |
