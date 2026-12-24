# NeverMiss

Application web pour rechercher des films et des séries, consulter leurs fiches
et les suivre dans des listes personnelles : En cours, À suivre, À voir, Déjà vu (avec note et commentaire).

- **Compte de démo** : `alice@example.org` / `Passw0rd!` (créé par le script de seed)

## Fonctionnalités

- Inscription et connexion (JWT : access token de 15 min + refresh token de 7 jours, renouvelé automatiquement)
- Recherche de films et séries via TMDB, avec cache serveur de 10 min
- Fiche d'une série vérifiée sur deux sources (`GET /media/:source/:id`) : anime sur AniList + TMDB,
  séries sur TMDB + TVmaze, avec un indice de confiance par info (cache en base de 6 h)
- Listes (`/me/entries`) : une entrée par œuvre suivie, avec son statut (En cours, À suivre, Déjà vu),
  la progression (dernier épisode vu), une note sur 5 et un commentaire ; page « Déjà vu » dans le front
- Onglet « En cours » (`GET /me/watching`) : où j'en suis, épisodes sortis à voir, date du prochain
  épisode avec son indice de confiance ; « ✓ ép. N » en un clic, rattrapage en tapant le numéro,
  résumé du dernier épisode vu (`GET /media/:source/:id/episodes/:number`, TMDB en français sinon en anglais).
  Bouton « Je regarde » dans la recherche (« À suivre » si l'œuvre n'est pas encore sortie)
- Onglet « À suivre » (`GET /me/waiting`) : ce qui n'est pas encore sorti ; dès que la diffusion
  commence, l'œuvre passe d'elle-même dans En cours. Une œuvre terminée et entièrement vue propose
  « Terminé — noter » (→ Déjà vu), puis ses suites connues (→ À suivre)
- Films : « À suivre » sur un film pas encore sorti au cinéma en France (date française TMDB) ;
  alertes quand la date est fixée, à J-7 et le jour J ; ce jour-là, le film passe dans À voir
- Onglet « À voir » (la wishlist, statut `wishlist`) : ce qui est sorti et que je veux voir un jour ;
  « Vu — noter » pour un film (→ Déjà vu), « Je commence » pour une série ou un anime (→ En cours)
- Rattrapage à l'ajout : après un ajout à Déjà vu, l'app signale ce qui est déjà sorti après
  (suite d'anime, dernière saison d'une série : champ `catchUp` de `GET /media/:source/:id`),
  avec « Je regarde » en un clic
- Pages protégées : redirection vers la connexion si la session a expiré

## Architecture

```
  Navigateur
      │
      ▼
 ┌─────────────────┐   /api/*    ┌──────────────────┐   HTTPS   ┌──────────┐
 │ Frontend Vue 3  │ ──────────▶ │ Backend Express  │ ────────▶ │ API TMDB │
 │ Vite · Pinia ·  │             │ JWT · cache RAM  │           └──────────┘
 │ Vue Router      │ ◀────────── │ (10 min)         │
 └─────────────────┘    JSON     └────────┬─────────┘
                                          │ Prisma
                                          ▼
                                   ┌─────────────┐
                                   │   SQLite    │
                                   │ users,      │
                                   │ entries     │
                                   └─────────────┘
```

- En **développement**, le serveur Vite redirige `/api/*` vers l'API (`localhost:3000`).

| Couche | Technologies |
|---|---|
| Frontend | Vue 3, Vue Router, Pinia, Vite |
| Backend | Node.js, Express, jsonwebtoken, bcrypt, Zod, Vitest + Supertest |
| Base de données | SQLite via Prisma 7 |
| Documentation | OpenAPI 3.1 (`backend/openapi.yaml`), page générée par Redocly |
| CI | GitHub Actions (tests, couverture, lint, build) |

## Structure du dépôt

```
backend/
  src/
    server.js         point d'entrée : lance l'API sur le PORT du .env
    app.js            application Express : middlewares globaux, montage des routes, /docs
    config.js         chargement du .env
    routes/           couche HTTP : lit la requête, appelle un service, choisit le code HTTP
    services/         logique métier : authentification et tokens, listes, sources externes + fusion
    middlewares/      authenticate (JWT), validate (Zod), errorHandlers (404 et erreurs en JSON)
    schemas/          schémas Zod de validation des entrées
  database/           Prisma : schéma (modèles), migrations, accès à la base, seed
  tests/              tests du backend (Vitest + Supertest)
  openapi.yaml        documentation de l'API
frontend/
  src/views/          pages (accueil, connexion, recherche, En cours, À suivre, À voir, Déjà vu, réglages)
  src/components/     MediaCard, FavoriteModal
  src/stores/auth.js  session et renouvellement des tokens
```

### Parcours d'une requête dans le backend

```
requête → authenticate / validate → routes/ → services/ → database/ (Prisma → SQLite)
                                                    ├──→ API TMDB (tmdb.service, cache 10 min)
                                                    └──→ fiche œuvre (works.service, cache 6 h en base)
                                                           ├─ AniList (anilist.service)  ┐ fusion +
                                                           ├─ TMDB (tmdb.service)        ├ indice de
                                                           ├─ TVmaze (tvmaze.service)    ┘ confiance
                                                           └─ correspondance AniList↔TMDB (mapping.service, liste Fribb)

route inconnue    → notFound                 → 404 { "error": "route introuvable : ..." }
JSON malformé     → errorHandler             → 400 { "error": "corps de requête : JSON invalide" }
erreur inattendue → next(err) → errorHandler → 500 { "error": "erreur serveur" }
```

## Choix techniques

- **`/media/search` plutôt que `/movies/search`** : la route renvoie des films **et** des séries
  (endpoint `search/multi` de TMDB), « media » décrit mieux son contenu.
- **Erreurs au format `{ "error": "message" }`** : un format unique pour toutes les erreurs,
  simple à afficher côté front (le `{ error: { message, code } }` du sujet est donné en exemple).
- **`database/` en dehors de `src/`** : c'est un package npm à part (Prisma, client généré,
  migrations), selon la convention Prisma. Les modèles sont décrits dans `prisma/schema.prisma`.
- **Contrat des services** : un échec prévu (doublon, mauvais mot de passe, token révoqué) est renvoyé
  comme une valeur (`{ success: false, msg }`, ou `null` / `false` pour les listes) et la route choisit
  le code HTTP ; une erreur imprévue est levée et traitée par le middleware d'erreur centralisé.
- **Refresh tokens** : stockés en base, remplacés à chaque renouvellement (rotation, usage unique)
  et révoqués à la déconnexion.

## Prérequis

- **Node.js 24** (ou 22.18+), avec npm
- Une **clé d'API TMDB** gratuite : https://www.themoviedb.org/settings/api
- Windows : lancer les commandes dans **Git Bash** (pas dans cmd ni PowerShell)
- Mac : les outils de développement Apple (`xcode-select --install`), au cas où une dépendance doit être compilée

## Installation (≈ 5 minutes)

```bash
git clone https://github.com/Yfghj1999/NeverMiss.git
cd NeverMiss
bash setup.sh
```

Puis renseigner `API_READ_ACCESS_TOKEN` dans le fichier `.env` (clé TMDB, sans elle la recherche ne fonctionne pas).

Le script `setup.sh` :

1. vérifie la version de Node.js ;
2. crée `.env` et `backend/database/.env` à partir des `.env.example`, en générant les secrets JWT
   (un `.env` existant n'est jamais écrasé) ;
3. installe les dépendances (`npm ci`) de la base, de l'API et du frontend ;
4. prépare la base SQLite (`prisma generate` puis `prisma migrate deploy`) et crée le compte de démo ;
5. génère la page de documentation de l'API.

Il peut être relancé sans risque (par exemple après un `git pull`).

## Lancement

Dans deux terminaux :

```bash
# Terminal 1 — API sur http://localhost:3000
cd backend
npm run dev
```

```bash
# Terminal 2 — application sur http://localhost:5173
cd frontend
npm run dev
```

Ouvrir http://localhost:5173 et se connecter avec le compte de démo.
La documentation de l'API est sur http://localhost:3000/docs.

## Scripts utiles

| Dossier | Commande | Rôle |
|---|---|---|
| `backend/database` | `npm run seed` | crée le compte de démo et ses entrées : 3 œuvres Déjà vu, 1 anime En cours (relançable sans doublon) |
| `backend/database` | `npm run db:reset` | ⚠️ **efface toute la base**, rejoue les migrations puis le seed |
| `backend` | `npm test` | tests du backend (base SQLite dédiée aux tests) |
| `backend` | `npm run test:coverage` | tests + rapport de couverture (échoue sous 50 %, rapport HTML dans `backend/coverage/`) |
| `backend` | `npm run docs:lint` | vérifie que `openapi.yaml` est valide |
| `frontend` | `npm run lint` | lint (ESLint + oxlint) |

## Après un `git pull`

| Ce qui a changé | Commande |
|---|---|
| un `package.json` | `npm install` dans le dossier concerné |
| `backend/database/prisma/migrations/` | `npx prisma migrate deploy` dans `backend/database` |
| `backend/database/prisma/schema.prisma` | `npx prisma generate` dans `backend/database` |

## Problèmes fréquents

| Erreur | Solution |
|---|---|
| `Cannot find package '...'` | `npm install` dans le dossier concerné (`backend`, `backend/database` ou `frontend`) |
| `TMDB a répondu 401` | `API_READ_ACCESS_TOKEN` absent ou invalide dans `.env` |
| L'API ne démarre pas sur le port 3000 | `PORT` vide dans `.env` : le mettre à `3000` (le proxy Vite vise ce port) |
| `EADDRINUSE` | Le port est déjà utilisé : arrêter l'autre serveur ou changer `PORT` |
| Tests : `Cannot read properties of undefined (reading 'config')` sur chaque fichier (Windows) | Terminal ouvert dans `c:\…` en minuscule : `cd C:\…ackend` (C majuscule) puis relancer |

## Mise en ligne (alwaysdata)

NeverMiss tourne sur https://nevermiss.emaigne.fr, compte alwaysdata `artisan-tech`.
Un seul site Node sert tout : l'API sous `/api` et le front construit (`frontend/dist`)
pour les autres adresses (`backend/src/site.js`, activé par `NODE_ENV=production`).

**Sur le serveur** (`ssh artisan-tech@ssh-artisan-tech.alwaysdata.net`) :

| Chemin | Rôle |
|---|---|
| `~/nevermiss/` | le dépôt (clone en HTTPS, mis à jour par `git pull`) |
| `~/nevermiss/.env` | secrets JWT, clé TMDB, `BACKUP_DIR`, `NODE_ENV=production` (la variable du formulaire alwaysdata n'était pas transmise) ; pas de `PORT` (fourni par alwaysdata) |
| `~/nevermiss/backend/database/.env` | `DATABASE_URL="file:/home/artisan-tech/data/nevermiss.db"` |
| `~/data/nevermiss.db` | la base, hors du dépôt : aucun `git pull` ne la touche |
| `~/data/backups/` | sauvegardes datées (chaque nuit et à chaque déploiement), les 7 derniers jours gardés |
| `~/nevermiss/.restart` | touché par `deploy.sh` : le site s'arrête et alwaysdata le relance avec le nouveau code |

**Réglages alwaysdata** :

- site Node.js, adresse `nevermiss.emaigne.fr`, commande
  `node /home/artisan-tech/nevermiss/backend/src/server.js`, HTTPS forcé ;
- tâche planifiée chaque jour à **4 h** : `node /home/artisan-tech/nevermiss/backend/src/jobs/nightly.js`
  (vérification de nuit, sauvegarde comprise). Son journal, dans les logs de la tâche, donne une ligne
  par nuit : œuvres vérifiées, pannes, événements, passages en En cours, mails envoyés ;
- tâche planifiée chaque **lundi à 8 h** : `node /home/artisan-tech/nevermiss/backend/src/jobs/recap.js`
  (récap hebdo : « Récap : N envoyé(s), M en échec, K sans contenu »).

**La nuit** (`backend/src/jobs/nightly.js`) : sauvegarde → rafraîchissement de toutes les séries et
anime suivis (AniList par paquets de 50) → comparaison avec la photo de la veille → suite d'un anime
Déjà vu ajoutée à À suivre, nouvelle saison d'une série Déjà vu → retour en À suivre, dates fixées,
J-7 et jour J notés → passages À suivre → En cours. Chaque événement a une clé unique (table `Event`) :
relancer la nuit ne fait rien deux fois, et une suite retirée ne revient jamais.

**Les mails** (livrable 3, design : `docs/superpowers/specs/2026-12-23-mails-design.md`) :

- Expéditeur `NeverMiss <alertes@notif.emaigne.fr>` : un sous-domaine réservé à l'envoi, pour ne pas
  toucher à la messagerie OVH de `emaigne.fr`. Envoi par le SMTP d'alwaysdata (`smtp-artisan-tech.alwaysdata.net`, 587),
  **signature DKIM faite par l'app** (nodemailer) avec la clé privée du `.env` du serveur.
- `.env` du serveur : `APP_URL`, `MAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`/`SMTP_PASS` si le serveur
  les demande, `DKIM_DOMAIN=notif.emaigne.fr`, `DKIM_SELECTOR=nm1`, `DKIM_PRIVATE_KEY` (une ligne, retours écrits `\n`). Voir `.env.example`.
- DNS chez OVH (zone `emaigne.fr`) :

  | Nom | Type | Valeur |
  |---|---|---|
  | `notif` | TXT | `v=spf1 include:_spf.alwaysdata.com -all` |
  | `nm1._domainkey.notif` | TXT | `v=DKIM1; k=rsa; p=<clé publique>` |
  | `_dmarc.notif` | TXT | `v=DMARC1; p=none` (passer à `p=quarantine` une fois les mails vus en boîte de réception) |

- Tester l'envoi : `node backend/src/jobs/test-mail.js <adresse>` sur le serveur (vers soi et un testeur de spam).
- Sans `SMTP_HOST` (en local) : aucun mail ne part, ils sont écrits dans la console.
- Désinscription : lien personnel dans chaque mail → page `/desinscription` (bouton à cliquer) ; le bouton
  « Se désabonner » de Gmail coupe directement (`POST /api/unsubscribe`). Réglages : page `/reglages`.

**Déployer** une nouvelle version : pousser `main`, puis depuis la racine du dépôt (Git Bash)

```bash
bash deploy.sh
```

Le script refuse de partir si `main` local diffère de `origin/main`, puis sur le serveur :
`git pull` → dépendances et page `/api/docs` → sauvegarde de la base → migrations → build du front → redémarrage.
Il s'arrête à la première erreur.

⚠️ Ne **jamais** lancer `npm run seed` ni `npm run db:reset` sur le serveur : pas de compte
de démo en production, et `db:reset` efface la base.

## Tests et qualité

La CI (GitHub Actions) vérifie à chaque push : les migrations sur une base vierge,
les tests du backend et leur couverture (au moins 50 % des lignes, instructions, fonctions
et branches), la validité de la documentation, un appel réel à chaque routeur
de l'API, puis le lint et le build du frontend.

Les tests sont volontairement limités à l'essentiel : authentification, isolation des listes
entre utilisateurs, fusion des sources et indice de confiance, comportement en cas de panne
d'une source. Le frontend n'a pas de tests (lint + build seulement).
Le résumé de la couverture s'affiche en haut de la page de chaque run, et le rapport HTML
complet se télécharge dans la section « Artifacts » (`coverage-backend`).

## Conventions

- Une branche par fonctionnalité, fusionnée dans `main` par une pull request une fois la CI au vert
- Messages de commit : `TYPE(scope): description` (ex. `FEAT(auth): …`, `FIX(test): …`)
