# NeverMiss — Évolution « ne plus louper les sorties » (brouillon de spec)

> Projet personnel (ex-SeenFlix, renommé NeverMiss le 05/12/2026, Edouard seul sur le projet).
> Brouillon issu des discussions du 02/12 et du 05/12/2026.
> Étapes 0 à 7 codées le 05/12/2026 (état et reste à faire : §3 bis). Légende : **[décidé]** = choix d'Edouard · **[proposé]** = proposition à valider · **[ouvert]** = pas encore tranché.

## 1. Pourquoi

Je regarde beaucoup de séries et **énormément d'anime**. Il m'arrive de découvrir qu'une saison
que j'attendais est **sortie depuis un an**, simplement parce que j'avais oublié que je l'attendais.

**Objectif : l'app surveille à ma place.** Je ne peux pas suivre moi-même tout ce que je ne veux
pas louper.

**[décidé 05/12]** L'utilisation doit être **vraiment simple** : mettre à jour ce que j'ai vu doit
prendre un clic, sinon je ne le ferai pas et l'app ne servira à rien.

## 2. Vision : des onglets au lieu de « Mes favoris »

```
 En cours              À suivre               Déjà vu                Découvrir
 ────────              ────────               ───────                ─────────
 ce que je regarde     ce que j'attends       ce que j'ai fini       ce qui pourrait me plaire
 + où j'en suis        (suite annoncée,       + note, commentaire    (déduit de « Déjà vu »)
 + ce qui est sorti    pas encore sortie)     = mes goûts
 + « suivant » en 1 clic
```

- **[décidé]** L'onglet « Mes favoris » disparaît. Il est remplacé par **Déjà vu** (garde la note et
  le commentaire → représente mes goûts) et **À suivre**.
- **[décidé]** Les œuvres sont **ajoutées à la main** dans chaque liste (pas d'automatisme).
- **[décidé]** Un onglet **Découvrir** propose du contenu à partir de ce que je regarde.
- **[proposé]** Le « favori » devient implicite : ce sont les œuvres de Déjà vu les mieux notées.
- **[décidé 05/12]** Un onglet **En cours** (voir §2 bis).

## 2 bis. Onglet « En cours » et mise à jour rapide — ajouté le 05/12/2026

**Besoin [décidé]** : noter vite où j'en suis (« Naruto, j'ai vu l'ép. 3 »). Dès lors, l'app suit les
sorties de Naruto et me montre, **tant que je n'ai pas tout fini**, l'état complet : ce que j'ai vu,
ce qui est déjà sorti, ce qui arrive. Avec un bouton **« suivant »** pour mettre à jour en un clic.

Ça tranche la question ouverte n°1 : **progression détaillée** (« vu jusqu'à l'ép. N »), rendue
supportable par la mise à jour en un clic.

```
 En cours
 ───────────────────────────────────────────────────────────────────────
 [affiche] Naruto Shippuden   vu : ép. 134 / 500   366 dispo   [ ✓ ép. 135 ]
 [affiche] Frieren S3         vu : ép. 4 / 12      ép. 5 dispo [ ✓ ép. 5 ]
 [affiche] Kusuriya S3        vu : ép. 10 / 12     à jour · ép. 11 jeudi 16h
 [affiche] The Bear           vu : S4 ép. 8        à jour · S5 pas encore datée
```

Propositions **[proposé]** :

- **Bouton « ✓ ép. N »** : marque l'épisode suivant comme vu (+1). C'est le geste de tous les jours.
- **Rattrapage** : un clic sur « vu : ép. 134 » permet de taper directement le numéro (indispensable
  pour une série longue ou à l'ajout : « j'en suis à l'ép. 134 », pas 134 clics).
- **Ordre de la liste** : d'abord ce qui a des épisodes à voir, puis ce qui est à jour, trié par
  date du prochain épisode.
- **Ajout** : depuis la recherche, bouton « Je regarde » → demande où j'en suis (par défaut ép. 0).
- **Fin d'une œuvre** : quand j'ai vu le dernier épisode d'une œuvre terminée, l'app propose de la
  noter → elle passe dans **Déjà vu**. Si une suite existe ou est annoncée, l'app propose de
  l'ajouter à **À suivre**.
- **À suivre → En cours** : quand la suite attendue commence sa diffusion, elle passe d'elle-même
  dans En cours (ép. 0). Ce n'est pas un ajout automatique : c'est moi qui l'avais mise à suivre.
- **Anime vs séries** : sur AniList, **chaque saison d'anime est une œuvre à part** (« Frieren »,
  « Frieren 2nd Season »…), donc la progression est un simple numéro d'épisode. Pour les séries
  TMDB, c'est saison + épisode.
- **Plus tard** : mise à jour depuis le mail hebdo (lien « j'ai vu l'ép. 5 »).

### Résumé du dernier épisode vu — ajouté le 05/12/2026

**[décidé]** Pour chaque série ou anime en cours, je dois pouvoir **accéder au résumé du dernier
épisode que j'ai vu** (pas du dernier sorti) : quand je reprends une série après des semaines, je
me rappelle où j'en étais avant de lancer l'épisode suivant.

```
 [affiche] Naruto Shippuden   vu : ép. 134 / 500   366 dispo   [ ✓ ép. 135 ]
           ▸ Résumé de l'ép. 134 : « … »            (déplié au clic)
```

Propositions **[proposé]** :
- **Sources** : TMDB a un résumé par épisode (`/tv/{id}/season/{s}/episode/{e}`). Pour un anime, la
  correspondance Fribb convertit l'ép. N AniList en saison + épisode TMDB (décalage) ; AniList n'a
  pas de résumé par épisode. TVmaze (résumés en anglais) sert de secours.
- **Langue** : résumé en français si TMDB l'a, sinon en anglais (avec la mention), sinon « pas de résumé disponible ».
- **Pas de spoiler** : seul le résumé de l'épisode **vu** est affiché, jamais celui du suivant.
- **Où** : sur la carte En cours (dépliable), et dans le récap hebdo (chantier 2).
- ~~Vérifier la proportion d'épisodes d'anime ayant un résumé en français sur TMDB~~ → **[mesuré 23/12]** 84 à 92 % (§3 bis).

## 3. Prochaines étapes — feuille de route du 05/12/2026

**[décidé 05/12]** Le déploiement est remis à plus tard : pour l'instant l'app tourne en local.
Conséquence : pas de tâche de nuit ni de mails tant qu'il n'y a pas d'hébergement. Les données sont
**rafraîchies à l'ouverture de l'app** (si la dernière vérification date de plus de quelques heures).

Développement directement sur `main` (décidé le 05/12) : chaque étape a ses tests, et la CI tourne à chaque push.

| # | Étape | Contenu | Dépend de |
|---|---|---|---|
| 0 | ✅ Nettoyage | déploiement auto, docs d'équipe, sujet du cours retirés ; CI gardée | — |
| 1 | ✅ Renommage | SeenFlix → NeverMiss dans le code, les tests, `package.json`, `setup.sh` | — |
| 2 | ✅ Socle données | client AniList + fiche série TMDB ; liste de correspondance (Fribb) stockée en base et rafraîchie ; **fiche œuvre fusionnée** avec indice de confiance ; cache en base | — |
| 3 | ✅ Recherche unifiée | recherche sur TMDB **et** AniList ; anime affichés depuis AniList, doublons TMDB fusionnés via la correspondance | 2 |
| 4 | ✅ Nouveau modèle de listes | une entrée par œuvre suivie : statut (En cours / À suivre / Déjà vu), progression (saison, épisode), note, commentaire ; **migration des favoris → Déjà vu** | 2 |
| 5 | ✅ Onglet En cours | liste triée, bouton « ✓ ép. N », rattrapage en tapant le numéro, état des sorties avec confiance, **résumé du dernier épisode vu** | 3, 4 |
| 6 | ✅ À suivre + Déjà vu | les deux onglets ; passages automatiques : fin → noter → Déjà vu, suite annoncée → proposer À suivre, diffusion commencée → En cours | 5 |
| 7 | ✅ Rattrapage à l'ajout | « attention, la saison 3 est déjà sortie il y a un an » | 6 |

**[décidé 05/12]** Étapes 1 à 7 terminées le 05/12/2026 : détail au §3 bis.

**Plus tard** (pas planifié) :
- **Hébergement** puis **chantier 2 — surveillance** : vérification de nuit, récap hebdo, alertes J-7 / jour J (§4) ;
- **Chantier 3 — Découvrir** (recommandations) ;
- pagination (annexe).

## 3 bis. État au 05/12/2026 — ce qui est fait, ce qui reste

Plans détaillés (avec les décisions prises en route) : `docs/superpowers/plans/2026-12-05-*.md`.
API complète : `backend/openapi.yaml`.

### Ce que fait l'app aujourd'hui

| Étape | Résultat | Routes |
|---|---|---|
| 2 | Fiche d'une série vérifiée sur deux sources (AniList + TMDB pour les anime, TMDB + TVmaze pour le reste), indice de confiance, cache en base 6 h, dernière fiche connue si la source ne répond pas | `GET /media/:source/:id` |
| 3 | Recherche TMDB + AniList en parallèle, doublons retirés (liste Fribb, ou titre + année) | `GET /media/search` |
| 4 | Entrées de liste (statut, progression, note, commentaire) ; favoris migrés en Déjà vu | `/me/entries` |
| 5 | Onglet En cours : épisodes dispo, prochain épisode daté avec confiance, « ✓ ép. N », rattrapage en tapant le numéro, résumé du dernier épisode vu (TMDB fr, sinon en) | `GET /me/watching`, `GET /media/:source/:id/episodes/:number` |
| 6 | Onglet À suivre ; passage automatique À suivre → En cours à l'ouverture des listes ; « Terminé — noter » → Déjà vu ; suite AniList proposée en À suivre ; « Retirer » | `GET /me/waiting` |
| 7 | Après un ajout à Déjà vu : bandeau « la suite X est déjà sortie » / « la saison N est sortie il y a… » avec « Je regarde » | champ `catchUp` de `GET /media/:source/:id` |
| Front | **[23/12]** Refonte « sombre épuré » (violet, téléphone d'abord), mise en avant « À voir maintenant » en tête d'En cours ; filtres de recherche côté navigateur : type, Sorti / À venir, masquer mes listes, tri (pertinence, note, plus récent), années — design : `docs/superpowers/specs/2026-12-23-refonte-front-design.md` | — |
| Mails | **[23/12]** Mail d'alertes après la nuit (un par personne, rien s'il n'y a rien), récap le lundi 8 h, page Réglages, désinscription en un clic ; expéditeur `alertes@notif.emaigne.fr` (SPF, DKIM signé par l'app, DMARC) — design : `docs/superpowers/specs/2026-12-23-mails-design.md` | `POST /unsubscribe`, `/me/settings` |
| Films et À voir | **[24/12]** Un film se suit jusqu'à sa sortie **au cinéma en France** (TMDB seul, date FR types 2-3) : alertes date fixée / J-7 / jour J, puis il passe dans **À voir**, la nouvelle liste (wishlist) de ce qui est sorti et à voir un jour ; déconnexion déplacée dans Réglages — design : `docs/superpowers/specs/2026-12-24-film-a-suivre-design.md` | statut `wishlist`, `frReleaseDate` |

Relecture indépendante des étapes 5 à 7 faite le 05/12 : ordre stable après un clic, anime sans
planning (bouton gardé), note conservée en fin d'œuvre, pas d'avertissement de saison pour une
série terminée depuis plus de 2 ans.

**En ligne depuis le 23/12/2026** sur https://nevermiss.emaigne.fr (alwaysdata, compte
`artisan-tech`) : livrable 1 du chantier 2 (`docs/superpowers/plans/2026-12-23-mise-en-ligne.md`).
Un seul site Node (API sous `/api` + front), base `~/data/nevermiss.db`, sauvegarde chaque nuit
et avant chaque migration (7 jours gardés), déploiement `bash deploy.sh`, redémarrage
par le fichier surveillé `~/nevermiss/.restart` (pas de jeton d'API alwaysdata). Mode d'emploi :
section « Mise en ligne » du README.

**Vérification de nuit** (livrable 2, 23/12/2026, `docs/superpowers/plans/2026-12-23-verification-de-nuit.md`) :
chaque nuit à 4 h, toutes les séries et anime suivis sont rafraîchis et comparés à la veille ; la suite
d'un anime Déjà vu est ajoutée à À suivre, une série Déjà vu qui a une nouvelle saison y repasse,
les dates fixées / J-7 / jour J des œuvres À suivre sont notés (table `Event`), puis les passages
À suivre → En cours sont faits pour tous. Les alertes par mail (livrable 3) liront ces événements.

### Décisions prises en route (à revoir si besoin)

- « Je regarde » ajoute à l'ép. 0 sans demander où j'en suis : le rattrapage se fait sur la carte En cours (un clic de plus).
- Une œuvre À suivre passe en En cours dès qu'elle a un épisode sorti à voir (ou, pour un anime, dès qu'AniList ne la dit plus « à venir »). Ça se fait au chargement des listes (GET qui modifie la base), faute de tâche de nuit.
- Recherche : « À suivre » si la date de sortie est future ou inconnue, sinon « Je regarde » ; les films n'ont que « + Déjà vu ».
- Résumés : pas de TVmaze en secours (anglais seulement, il n'apporte presque rien de plus que TMDB en anglais).
- Rattrapage : seulement après « + Déjà vu » ; « Je regarde la saison N » suppose la saison d'avant vue ; seuil de 2 ans pour une série terminée.

### Reste à faire tout de suite

1. **Clé TMDB** dans `.env` : ✅ en place le 23/12 (recherche mixte, fiches vérifiées par TVmaze, résumés, avertissement de saison vérifiés).
2. **Tour complet dans le navigateur** : ✅ fait le 23/12 côté anime (En cours, ✓ ép. N, rattrapage, Terminé — noter, suite proposée, recherche Je regarde / À suivre / + Déjà vu, bandeau de rattrapage, À suivre, Déjà vu ; aucune erreur JavaScript). Côté séries fait aussi le 23/12 avec The Bear (Je regarde, rattrapage S1 ép. 8, passage en S2, 38 dispo, résumé français).
3. **Mesure faite le 23/12** (§2 bis) : sur TMDB, résumé français pour **92 %** des épisodes des 25 anime les plus populaires et **84 %** des 25 anime récents les plus populaires (épisode 1 et dernier sorti). Le reste n'est pas trouvé sur TMDB (pas de correspondance Fribb ou épisode absent) ; aucun n'a eu besoin du secours anglais.

### Petits défauts connus (non corrigés)

Corrigés le 23/12 : liste mal nommée sur un 409, œuvres terminées en bas d'En cours, résumé absent gardé 24 h (1 h maintenant), Échap du rattrapage (+ « Annuler »), titre romaji des suites, anime daté par l'année seule, saison acceptée pour un anime, double clic de Déjà vu.

Restent :

- Seules les suites directes sont signalées (pas la suite de la suite).
- Fiches en cache depuis avant la mise à jour (≤ 6 h) : pas de tailles ni de dates de saison.
- Étapes 2-3 : AniList « 200 + erreurs » traité comme introuvable ; vérification ratée mise en cache 6 h ; anime annulé sans dernier épisode ; années inconnues considérées égales dans les doublons ; erreur de base pendant le dédoublonnage → 500.
- Au-delà d'une trentaine d'anime suivis, l'expiration simultanée des fiches peut dépasser la limite AniList (30 req/min) : l'app affiche les infos en cache et se rétablit ; requêtes groupées (`id_in`) à faire plus tard.

### Outils

- Tests backend sous Windows : lancer depuis `C:\…` (C majuscule). Depuis `c:\…` (terminal VS Code), chaque fichier échoue sur « Cannot read properties of undefined (reading 'config') ».

## 4. Chantier 2 — la surveillance (ce qui est déjà défini)

### Deux situations à couvrir

1. **Sortie datée** (« la saison 3 sort le 12 avril ») → prévenir **à J-7 et le jour J**. **[décidé]**
2. **Sortie pas encore datée, ou déjà passée sans que je le sache** → c'est **le cas le plus
   fréquent** **[décidé]**. L'app retient « j'attends la suite de X » et surveille l'apparition
   de cette suite : annonce, puis date fixée, puis sortie.

### Ce que l'app détecte

- une **suite qui apparaît** (nouvelle saison annoncée, puis datée) ;
- un **début de saison / film** qui approche : J-7 et jour J **[décidé]** ;
- les **épisodes de la semaine** des œuvres en cours de diffusion — je regarde les anime
  **au fil de la diffusion**, épisode par épisode **[décidé]** ;
- **[proposé]** un **rattrapage à l'ajout** : « attention, la saison 3 est déjà sortie il y a un an ».

### Les mails

- **[décidé]** Un **récap hebdomadaire** de mes sorties.
- **[décidé]** Le mail contient aussi un **rappel des derniers événements** et le **dernier épisode sorti**.
- **[proposé]** Répartition pour ne pas être noyé de mails :
  - **récap hebdo** (ex. lundi matin) : les épisodes de la semaine + résumé du dernier épisode ;
  - **alertes ponctuelles** réservées aux vrais événements : suite annoncée, date fixée, J-7, jour J.

Exemple de récap :

```
Objet : SeenFlix — ta semaine (3 épisodes, 1 annonce)

📺 Cette semaine
  • Frieren — S2 ép. 5, mercredi 16h
    Dernier épisode : Frieren et Fern arrivent à…
  • The Bear — S4 ép. 2, jeudi
🔔 Nouveauté
  • Vinland Saga — saison 3 annoncée (pas encore de date)
```

## 5. Sources de données — vérifiées le 05/12/2026

Vérifié par des appels réels (pas seulement la doc) :

| API | Clé | Limite | Ce qu'elle donne pour nous | Conditions |
|---|---|---|---|---|
| **AniList** (GraphQL) | non | **30 req/min actuellement** (en-tête `X-RateLimit-Limit: 30`, mode dégradé ; 90 en temps normal) | statut (à venir / en diffusion / fini), `nextAiringEpisode` avec **heure exacte**, nombre d'épisodes, relations `SEQUEL`/`PREQUEL` **y compris suites seulement annoncées**, liens de streaming, id MyAnimeList | gratuit non commercial (licence au-delà de 150 $/mois de revenus) |
| **TMDB** (déjà utilisé) | oui | ~40 req/s, pas de quota mensuel | `status`, `next_episode_to_air`, `last_episode_to_air` (avec résumé), saisons ; `/tv/changes` liste les séries modifiées (14 jours max) | gratuit non commercial, **mention TMDB obligatoire** |
| TVmaze | non | ~20 req/10 s | prochain / dernier épisode, planning | CC BY-SA ; redondant avec TMDB |
| Trakt / Simkl | oui | — | ce sont des **trackers** complets (progression, listes) | Trakt durcit son offre gratuite en 2026 ; on dépendrait d'un compte chez eux |

Tests concrets :
- AniList renvoie **« Frieren 3rd Season — NOT_YET_RELEASED — 2027 »**, reliée en `SEQUEL` à la saison 2 :
  c'est exactement le cas « suite annoncée, pas encore datée » que TMDB rate.
- Anime en cours (ex. Kusuriya S3) : `nextAiringEpisode` = ép. 11, date et heure précises.
- **Une seule requête AniList peut interroger 50 œuvres** (`id_in`) : pour un utilisateur, 30 req/min
  suffit très largement (vérification nocturne = quelques requêtes).
- Correspondance AniList ↔ TMDB : listes communautaires maintenues (Fribb/anime-lists,
  Kometa-Team/Anime-IDs), **pas nécessaire** si chaque œuvre garde sa source d'origine.

**Verdict : viable.** Risques : AniList est en mode dégradé (limite basse, peut baisser encore en
cas de panne) → cache + requêtes groupées + l'app reste utilisable si AniList ne répond pas
(on affiche la dernière info connue).

### Décision 05/12 : les deux sources, toujours, avec un indice de confiance

- **[décidé]** On ne réduit pas la vérification : **chaque œuvre est vérifiée sur AniList ET sur TMDB**.
- **[décidé]** **Source de référence** : **AniList pour les anime**, **TMDB pour tout le reste**.
  L'autre source sert à recouper et à compléter.
- **[décidé 05/12, plan de l'étape 2]** Source de **vérification** : **TMDB pour les anime**, **TVmaze pour le
  reste** (AniList ne connaît que les anime). TVmaze est relié à TMDB par l'id IMDb (confiance haute).
  Implémenté : `GET /media/:source/:id` (voir `backend/openapi.yaml`).
- **[décidé]** Les informations en double ou contradictoires sont gérées par un **indice de confiance**.

**Correspondance entre les deux bases — vérifiée** : la liste Fribb/anime-lists (39 845 entrées, mise
à jour en continu) relie id AniList ↔ id TMDB, **avec la saison et le décalage d'épisodes** :
- Naruto : AniList 20 ↔ TMDB série 46260 ; Naruto Shippuden : AniList 1735 ↔ TMDB 31910 ;
- Kusuriya S3 : AniList 195516 ↔ TMDB 220542 **saison 1, décalage de 48** (l'ép. 11 AniList = ép. 59 TMDB) ;
- Frieren S3 (annoncée) : AniList 209939 ↔ TMDB 209867, décalage de 38.
- Couverture : 4 668 des 6 512 séries anime présentes sur AniList ont aussi leur id TMDB (~72 %, les
  anime récents et populaires étant les mieux couverts).

**Indice de confiance — deux niveaux [proposé]** :

1. *Est-ce la même œuvre ?* (confiance de la correspondance)
   | Comment on relie | Confiance |
   |---|---|
   | liste de correspondance (Fribb) | haute |
   | même id IMDb / TVDB des deux côtés | haute |
   | titre + année + nombre d'épisodes | moyenne |
   | titre seul | basse → on **ne fusionne pas**, l'œuvre reste mono-source |
2. *Quelle info croire ?* (confiance par information : date du prochain épisode, statut, suite annoncée…)
   | Situation | Ce qu'on retient | Confiance |
   |---|---|---|
   | les deux sources sont d'accord | la valeur | ✓ confirmée |
   | seule la référence a l'info | la valeur | normale |
   | seule l'autre source a l'info (ex. TMDB a une date, AniList non) | la valeur, en complément | à confirmer |
   | les deux se contredisent | la valeur de la **référence** | ⚠ désaccord (l'autre valeur est gardée) |

**[décidé 05/12] Alertes et infos incertaines** : une info « à confirmer » ou « en désaccord » **déclenche
quand même l'alerte**, avec la mention visible (« date à confirmer », « les sources ne sont pas d'accord »).
Mieux vaut une fausse alerte qu'une sortie ratée : c'est le principe de NeverMiss.

### Notes d'origine (02/12)

**TMDB** (déjà utilisé) — bon pour les films et les séries occidentales :
- fiche série `/tv/{id}` : `next_episode_to_air` (date, numéro, titre du prochain épisode) et
  `last_episode_to_air` (dernier épisode sorti, **avec son résumé** → base du « rappel ») ;
- sagas de films : `/collection/{id}` ; un film de la collection avec une date future = prochaine sortie ;
- recommandations par œuvre (utile pour Découvrir).

**Limites de TMDB pour les anime** :
- découpage des saisons souvent différent de celui des anime (saisons fusionnées / découpées autrement) ;
- une saison n'apparaît souvent qu'une fois ses épisodes datés : une simple **annonce** y manque.

**AniList** (API GraphQL gratuite, sans clé) — spécialisée anime. À vérifier, mais de mémoire :
- **statut** de l'œuvre (à venir / en diffusion / terminée), y compris saisons simplement annoncées ;
- **prochain épisode** avec heure de diffusion exacte ;
- **liens entre saisons** (« suite de », « préquelle de ») → détecter « une suite vient d'apparaître » ;
- recommandations.

**[ouvert]** Piste : TMDB pour films et séries, AniList pour les anime. Coût : faire correspondre les
identifiants des deux bases (un même anime n'a pas le même id des deux côtés).

## 6. Contraintes techniques identifiées

- **Tâche planifiée** (ex. chaque nuit) : le back actuel ne fait rien tant qu'on ne l'appelle pas.
- **Service d'envoi de mails** : un mail envoyé directement depuis le VPS finit souvent en spam.
- **Limites d'appels** des API externes (TMDB, AniList) : surveiller N œuvres × N utilisateurs → cache.
- **Migration des données** : les favoris actuels devront devenir des entrées « Déjà vu ».
- **Désinscription / préférences de mails** (obligatoire dès qu'on envoie des mails).

## 7. Questions ouvertes (reprendre ici)

1. ~~Une fiche par œuvre ou progression détaillée ?~~ → **[décidé 05/12]** progression détaillée + mise à jour en 1 clic (§2 bis).
2. **[en partie 05/12]** Suivre un anime terminé = surveiller **sa suite** automatiquement ? Aujourd'hui : la suite est **proposée** en fin d'œuvre et à l'ajout (§3 bis) ; la surveillance automatique viendra avec le chantier 2.
3. **[ouvert]** Jour et heure du récap hebdo.
4. ~~TMDB seul, ou TMDB + AniList ?~~ → **[décidé 05/12]** les deux pour tout, référence AniList (anime) / TMDB (le reste), indice de confiance (§5).
7. ~~Info « à confirmer » : alerte ou on attend ?~~ → **[décidé 05/12]** on alerte quand même, avec la mention « à confirmer » (§5).
5. ~~Forme de l'onglet À suivre~~ → **[fait 05/12]** il ne garde que ce qui n'est pas encore sorti ; dès qu'un épisode sort, l'œuvre passe en En cours (§3 bis).
6. **[ouvert]** Chantier 3 : comment Découvrir choisit ses propositions (meilleures notes ? genres ?).

---

## Annexe — autres idées pour plus tard

### Pagination (recherche et favoris) — discutée le 03/12/2026, reportée

Souhait : **12 éléments par page**, puis pages suivantes.

**Favoris** (simple, front uniquement) : `GET /me/favorites` renvoie déjà toute la liste.
Il suffit d'en afficher 12 par page en découpant la liste (`slice`). Rien à changer côté back.

**Recherche** (le vrai sujet) : aujourd'hui le back ne demande à TMDB **que la 1ʳᵉ page**
(20 œuvres max, moins les personnes filtrées). Paginer ces ~20 résultats côté front ne suffit pas.

- **Back** (nécessaire quelle que soit l'option) :
  - accepter `?page=N` sur `/media/search` et le transmettre à TMDB ;
  - renvoyer `{ results: [...], page, totalPages }` au lieu d'un simple tableau
    → à répercuter dans le front, les tests et `openapi.yaml` ;
  - inclure le numéro de page dans la **clé du cache** (sinon la page 2 renvoie la page 1).
- **Option B** : une page SeenFlix = une page TMDB (~18-20 œuvres). Simple, mais taille variable
  et différente des favoris.
- **Option C (recommandée)** : exactement 12 par page comme les favoris. Le front accumule les
  pages TMDB et en affiche 12 à la fois, en allant chercher la page TMDB suivante si besoin.
  Un seul composant de pagination pour les deux pages. Contrepartie : nombre total de pages
  inconnu (personnes filtrées) → « Précédent / Page N / Suivant » sans « sur X ».
- **[ouvert]** Boutons Précédent/Suivant ou numéros de page (numéros possibles seulement pour les favoris avec l'option C).
