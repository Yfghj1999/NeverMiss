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

- `database.spec.js` vérifie les fonctions d’accès aux utilisateurs, mots de passe et favoris avec SQLite.
- `favorites.spec.js` teste les routes des favoris (`src/routes/favorites.routes.js`) avec un utilisateur simulé dans la requête : chaque requête traverse la route, `favorites.service.js` et une vraie base SQLite.
- `auth.spec.js` vérifie, sur l’application complète (`src/app.js`), la validation, la normalisation des e-mails, l’inscription, la connexion, la protection des routes et la rotation des refresh tokens (route, `auth.service.js` et base).
- `media.spec.js` vérifie la validation de la recherche, la transformation des résultats, le cache et les erreurs TMDB (`tmdb.service.js`) sans requête réseau réelle.
- `app.spec.js` vérifie que les routes principales sont montées sur l’application Express (`src/app.js`), et que les erreurs sont renvoyées en JSON par `errorHandlers.js` : route inconnue (404) et corps JSON malformé (400).

Les tests des favoris simulent `req.user` afin de tester ces routes indépendamment de la vérification JWT. `auth.spec.js` vérifie séparément l’authentification JWT et les tokens émis par les routes d’authentification.
