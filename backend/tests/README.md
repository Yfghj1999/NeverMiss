# Tests backend et base SQLite dédiée

Les tests backend utilisent Vitest. Les tests qui vérifient les opérations Prisma travaillent sur `backend/tests/nevermiss-test.db`, une base distincte de la base de développement. La configuration Vitest impose cette base aux tests, même si `DATABASE_URL` pointe vers une autre base.

## Préparer l’environnement

Depuis la racine du dépôt :

```bash
cd backend/database
npm install
npx prisma generate
cd ..
npm install
```

Il faut une version de Node compatible avec Prisma 7 et les dépendances du projet.

## Créer et synchroniser la base de test

Depuis `backend`, lancez :

```bash
npm test
```

Sous Windows, si chaque fichier échoue sur « Cannot read properties of undefined (reading 'config') », regardez la lettre du lecteur : VS Code ouvre parfois le terminal dans `c:\…` (minuscule). Depuis `c:\…`, les tests échouent le plus souvent ; depuis `C:\…` ils passent. Faites `cd C:\Users\…\NeverMiss\backend` (avec un `C` majuscule) puis relancez. La CI (Linux) n'est pas concernée.

Avant chaque lancement, le script génère le client Prisma et synchronise le schéma de la base dédiée avec `prisma db push`. Le fichier est créé automatiquement s’il n’existe pas. Les tests vident également les tables nécessaires entre les cas et ne touchent pas à la base de développement.

La CI applique séparément les migrations avec `prisma migrate deploy` afin de vérifier qu’elles fonctionnent sur une base vierge.

Pour exécuter les tests en mode surveillance :

```bash
npm run test:watch
```

## Réinitialiser la base de test

Arrêtez les tests, puis supprimez uniquement le fichier `backend/tests/nevermiss-test.db`. La prochaine commande `npm test` le recréera à partir du schéma Prisma.

Sous macOS ou Linux :

```bash
rm tests/nevermiss-test.db
```

Sous PowerShell :

```powershell
Remove-Item tests/nevermiss-test.db
```

Ne remplacez pas ce chemin par celui de `backend/database/dev.db` : ce dernier contient la base locale de développement.

## Couverture

Depuis `backend` :

```bash
npm run test:coverage
```

- La commande échoue si la couverture passe sous **50 %** des lignes, instructions, fonctions ou branches (seuils dans `vitest.config.js`).
- Fichiers mesurés : tout `src/` et `database/database.js`, sauf `src/server.js`, qui ne fait qu’ouvrir le port et n’est jamais importé par les tests.
- Le tableau s’affiche dans le terminal, et le rapport HTML détaillé est généré dans `backend/coverage/index.html` (dossier ignoré par git).
- En CI, le résumé s’affiche dans la page du run et le rapport HTML se télécharge dans les « Artifacts » (`coverage-backend`).

## Ce que couvrent les tests

Volontairement limités à l’essentiel : ce qui casserait sans bruit.

- `auth.spec.js` : inscription, connexion, rotation et révocation des refresh tokens, protection des routes (application complète).
- `entries.spec.js` : routes des listes (`/me/entries`) avec un utilisateur simulé — isolation entre utilisateurs, doublon, filtre par statut, progression.
- `media.spec.js` : routes de recherche et de fiche œuvre (codes HTTP, cache, erreurs des sources).
- `search.spec.js` : recherche unifiée TMDB + AniList, doublons, panne d’une source.
- `merge.spec.js` : fusion de deux sources et indice de confiance (fonctions pures).
- `works.spec.js` : fiche œuvre vérifiée — cache, replis quand une source est en panne.
- `mapping.spec.js`, `anilist.spec.js`, `tmdb-show.spec.js`, `tvmaze.spec.js` : correspondance AniList ↔ TMDB et normalisation des sources externes (un ou deux cas chacun).

Aucune requête réseau réelle : `fetch` est simulé dans chaque test.
