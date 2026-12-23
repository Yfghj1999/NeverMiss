# NeverMiss — Chantier 2 : mise en ligne et surveillance (design)

> Décidé avec Edouard le 23/12/2026. Spec de référence : [nevermiss-suivi-sorties.md](../../specs/nevermiss-suivi-sorties.md) §1, §4, §5, §6.
> Ce qui vient d'Edouard est marqué **[Edouard]** ; le reste est **[proposé]** (mon choix, qu'il a vu et accepté en bloc le 23/12) ou **[à l'implémenteur]**.

## 1. Pourquoi

NeverMiss doit surveiller **à ma place** : aujourd'hui, rien ne se passe tant que je n'ouvre pas l'app (les listes se mettent à jour à l'ouverture). Le cas qui m'a fait lancer le projet — découvrir qu'une saison est sortie depuis un an parce que j'avais oublié que je l'attendais — n'est réglé que si l'app vérifie seule, toutes les nuits, et me prévient par mail.

**Réussi si** : sans ouvrir l'app, chaque utilisateur reçoit un récap hebdo de ses épisodes et une alerte quand une suite de ce qu'il a vu est annoncée, datée, ou sort — et la suite est déjà rangée dans À suivre.

## 2. Pour qui

- **[Edouard]** Une vingtaine de personnes (moi et des proches), chacune avec son compte.
- Conséquences : réglages de mails **par compte**, **lien de désinscription** dans chaque mail (obligatoire), une seule vérification de nuit pour tout le monde.
- **[proposé]** Inscriptions laissées ouvertes comme aujourd'hui ; les fermer (invitation) est une décision pour plus tard.

## 3. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
1. App en ligne sur **alwaysdata** **[Edouard]** : site + API, base conservée, sauvegardes.
2. **Vérification chaque nuit** de toutes les œuvres suivies (En cours, À suivre, Déjà vu).
3. **Surveillance de Déjà vu [Edouard]** : une suite annoncée après coup repasse dans À suivre d'elle-même (§5.3).
4. **Récap hebdo** par mail, **lundi 8 h** (heure de Paris) **[proposé]** — tranche la question ouverte n°3 de la spec.
5. **Alertes** des vrais événements, regroupées en **un mail par personne et par nuit** **[proposé]**.
6. Réglages : récap oui/non, alertes oui/non ; désinscription en un clic.

**Non-objectifs (plus tard)**
- Sorties de films d'une saga (`/collection` TMDB).
- Mise en ligne automatique par la CI (option B, à ajouter une fois le script manuel rodé).
- Service d'envoi spécialisé (Brevo…) : seulement si les mails arrivent en spam — l'envoi est écrit pour en changer par la configuration.
- Inscription sur invitation, Découvrir, pagination.

**Anti-objectifs** — ce serait raté même si « ça marche » :
- **Être noyé de mails** : plus d'un mail d'alertes par nuit, ou des alertes en double d'une nuit à l'autre.
- **Une alerte ratée** parce qu'une info était incertaine : une info « à confirmer » alerte quand même, avec la mention (spec §5, décidé).
- **Des listes modifiées de façon surprenante** : ajouter une suite que j'avais retirée, ou déplacer une série que je n'ai pas vue en entier sans le dire.
- **Des mails en spam** chez mes proches (on soigne l'expéditeur dès le départ, §6).
- **Bloquer AniList** (30 requêtes/min) ou faire tomber le site pendant la vérification.

## 4. Approches retenues **[Edouard : A, A, A]**

| Sujet | Retenu | Écartés |
|---|---|---|
| Lancer la vérification | **A** : tâche planifiée alwaysdata qui lance un script séparé (`node …/jobs/nightly.js`), même code et même base que le site | B : minuteur `node-cron` dans le serveur web (une nuit saute sans bruit si le site redémarre) ; C : tâche qui appelle une URL secrète (une porte de plus à protéger) |
| Envoyer les mails | **A** : SMTP d'alwaysdata via nodemailer (gratuit, sans mot de passe depuis leurs serveurs) | B : Brevo ou équivalent (meilleure délivrabilité, un compte + une clé + DNS) — gardé en réserve, bascule par configuration |
| Mettre en ligne | **A** : script `deploy.sh` lancé à la main (SSH : `git pull`, dépendances, migrations, build du front, redémarrage) | B : déploiement par la CI à chaque push vert (à ajouter ensuite) |

## 5. Ce qui est décidé

### 5.1 Mise en ligne (livrable 1)

- **Un seul site Node** alwaysdata sert tout **[proposé]** : l'API sous `/api` et le front construit (`frontend/dist`) à la racine, avec renvoi de toute autre adresse vers `index.html` (routes Vue). Plus besoin de Nginx ; le front appelle déjà l'API en `/api/...`.
  - En local rien ne change (proxy Vite). En production, `server.js` monte l'app sous `/api` et sert `dist` ; `app.js` reste testable tel quel.
- Commande du site : `node $HOME/nevermiss/backend/src/server.js`, écoute sur `HOST`/`PORT` fournis par alwaysdata.
- **Node** : il faut **22.18 ou plus** (le code importe un fichier `.ts`). alwaysdata propose jusqu'à Node 22 : version exacte à vérifier en SSH au premier déploiement ; sinon, fixer `NODEJS_VERSION`.
- **Base SQLite** dans l'espace disque alwaysdata, **hors du dossier du dépôt** (`$HOME/data/nevermiss.db`) pour qu'aucun `git pull` ne la touche.
- **Sauvegarde** **[proposé]** : chaque nuit avant la vérification, copie de la base (sauvegarde SQLite à chaud), **7 copies gardées**.
- **Secrets** : `.env` sur le serveur seulement (JWT, clé TMDB, adresse du site, réglages mail).
- `deploy.sh` (dans le dépôt, lancé depuis mon PC) : SSH → `git pull` → `npm ci` (back, base, front) → `prisma migrate deploy` → build du front → redémarrage du site (API alwaysdata ou commande fournie par l'admin). S'arrête à la première erreur.
- Le compte de démo n'est **pas** créé en production.

### 5.2 Vérification de nuit (livrable 2)

Tâche planifiée alwaysdata, **chaque nuit à 4 h** **[proposé]** (après les sorties japonaises de la veille, avant le réveil), qui enchaîne :

1. **Sauvegarde** de la base (§5.1).
2. **Liste des œuvres à vérifier** : toutes les séries et anime de toutes les entrées (En cours, À suivre, Déjà vu), **sans doublon** (une œuvre suivie par 5 personnes n'est vérifiée qu'une fois). Films exclus (pas de saga pour l'instant).
3. **Rafraîchissement** des fiches, en ignorant le cache de 6 h, avec la même fusion et le même indice de confiance qu'aujourd'hui :
   - AniList **par paquets de 50 œuvres** (`id_in`) et sous 30 requêtes/min ;
   - TMDB et TVmaze œuvre par œuvre, en respectant leurs limites (TVmaze : ~20 requêtes / 10 s) ;
   - une œuvre en panne garde sa dernière fiche et **ne génère aucun événement** cette nuit (pas de fausse « disparition »).
4. **Passages À suivre → En cours** pour tous les utilisateurs (règle actuelle de `getWaiting`).
5. **Détection des événements** et actions sur les listes (§5.3).
6. **Envoi des alertes** de la nuit (§5.4).

- Chaque lancement est **journalisé** (début, fin, nombre d'œuvres, pannes, événements, mails) dans les logs de la tâche alwaysdata.
- **Relancer la tâche ne doit rien doubler** : chaque événement est enregistré avec une clé unique (utilisateur + type + œuvre + date concernée) ; déjà enregistré = ignoré.

### 5.3 Événements et actions automatiques

Une **photo de l'état connu** de chaque œuvre (suites, saisons, prochain épisode, date) est gardée d'une nuit à l'autre ; la nouvelle fiche est comparée à la photo.

| Événement | Pour qui | Action sur les listes | Alerte |
|---|---|---|---|
| **Suite d'anime connue** (AniList `SEQUEL`, tout statut) | chaque utilisateur qui a l'anime dans **Déjà vu** et n'a pas la suite dans ses listes | **[Edouard]** la suite est **ajoutée à À suivre** (ép. 0, titre et affiche de la fiche) ; la saison vue reste dans Déjà vu avec sa note | « Suite annoncée » |
| **Nouvelle saison TMDB** (un numéro de saison absent de la photo précédente) | chaque utilisateur qui a la série dans **Déjà vu** | **[Edouard]** la série **repasse dans À suivre**, note et commentaire gardés ; progression = **fin de la saison précédente** [proposé] — elle passera en En cours d'elle-même à la sortie | « Nouvelle saison annoncée » |
| **Date fixée** (le prochain épisode / la saison attendue passe de « pas datée » à une date) | entrées **À suivre** | — | « Date fixée : <date> » |
| **J-7** / **jour J** (début d'une saison ou d'une suite attendue) | entrées **À suivre** | — | « Dans 7 jours » / « Aujourd'hui » |

Règles :
- **Une suite retirée ne revient pas** : une suite déjà ajoutée une fois (même retirée ensuite) n'est jamais réajoutée — l'événement enregistré sert de mémoire.
- **Première nuit** **[proposé]** : les suites d'anime déjà connues sont ajoutées (c'est le rattrapage voulu : « ce que j'avais oublié ») ; les saisons TMDB, elles, servent seulement de photo de départ (on ne sait pas quelle saison chacun a vue — le bandeau de l'étape 7 s'en charge à l'ajout).
- **Confiance** : une date « à confirmer » ou « en désaccord » déclenche l'alerte avec la mention visible (spec §5, décidé).
- En cours n'est pas concerné par les ajouts automatiques (l'onglet propose déjà la suite en fin d'œuvre, étape 6).

### 5.4 Mails (livrable 3)

- **Envoi** : nodemailer → SMTP alwaysdata (`smtp-<compte>.alwaysdata.net`, sans authentification depuis leurs serveurs). Hôte, port, expéditeur réglés dans `.env` → bascule vers un service externe sans toucher au code.
- **Expéditeur** sur un domaine géré chez alwaysdata, avec **SPF et DKIM** activés ; texte simple + version HTML sobre ; en-tête `List-Unsubscribe` (désinscription en un clic reconnue par Gmail).
- **Mail d'alertes** (après la vérification de nuit) : un seul par personne et par nuit, regroupant ses événements non encore envoyés ; rien s'il n'y a rien.
- **Récap hebdo** (tâche planifiée séparée, **lundi 8 h**) — reprend l'exemple de la spec §4 :
  - **Cette semaine** : pour chaque œuvre En cours, les épisodes qui sortent dans les 7 jours (jour et heure, confiance) et le nombre d'épisodes déjà dispo à voir ;
  - **Résumé du dernier épisode vu** (pas de spoiler, même règle que l'onglet) ;
  - **Nouveautés** : ce qui a été ajouté ou déplacé dans À suivre dans la semaine ;
  - liens vers l'app ; rien n'est envoyé si les trois parties sont vides.
- Heures affichées en **heure de Paris**.
- **Réglages par compte** : récap oui/non, alertes oui/non (oui par défaut), page « Réglages » dans le front.
- **Désinscription** : lien personnel (jeton secret par utilisateur, sans connexion) → page de confirmation ; coupe le type de mail concerné.
- Mail en échec : noté, retenté la nuit suivante (les alertes non envoyées restent en attente).

## 6. Contraintes

- alwaysdata : site Node sur `HOST`/`PORT` fournis ; tâches planifiées à la minute ; SMTP partagé avec filtre anti-spam (score > 3 bloqué en offre mutualisée). Sources : [Node.js](https://help.alwaysdata.com/en/docs/web-hosting/languages/nodejs/configuration/), [tâches](https://help.alwaysdata.com/en/docs/web-hosting/tasks/), [délivrabilité](https://help.alwaysdata.com/en/docs/emails/outgoing-emails/delivery/).
- AniList : 30 requêtes/min (mode dégradé), 50 œuvres par requête `id_in`. TMDB ~40 req/s ; TVmaze ~20 req/10 s.
- Conventions du projet : Node 24 en local / ≥ 22.18 en ligne, Express, Prisma + SQLite, messages en français, `{ "error": "..." }`, services qui renvoient les échecs attendus ; **tests minimum** (pas de test front ; au back, la logique qui casserait sans bruit) ; `openapi.yaml` valide ; commits sur `main`.

## 7. Découpage

1. **Mise en ligne** : `server.js` en production (`/api` + front), base hors dépôt, sauvegarde, `deploy.sh`, `.env` de production, premier déploiement.
2. **Vérification de nuit** : rafraîchissement groupé, photo des œuvres, détection, ajouts et déplacements depuis Déjà vu, enregistrement des événements, tâche planifiée.
3. **Mails** : envoi, mail d'alertes, récap hebdo, réglages, désinscription, SPF/DKIM.

Chaque livrable a son plan et marche seul : après le 1, l'app est en ligne comme aujourd'hui ; après le 2, les listes bougent seules la nuit (visible à l'ouverture) ; après le 3, on est prévenu.

## 8. Laissé à l'implémenteur

- Noms des tables (photo des œuvres, événements), des scripts et des variables d'environnement.
- Forme exacte des mails (dans l'esprit de l'exemple de la spec §4).
- Rythme précis des requêtes (attente entre paquets) tant que les limites sont respectées.
- Façon de redémarrer le site depuis `deploy.sh` (API alwaysdata ou commande).

## 9. À fournir par Edouard avant le livrable 1

- Nom du compte alwaysdata et **adresse du site** (sous-domaine `….alwaysdata.net` ou ton domaine).
- **Domaine de l'expéditeur** des mails (géré chez alwaysdata ?) — pour SPF/DKIM.
- Accès **SSH** au compte (clé déjà installée ?).
