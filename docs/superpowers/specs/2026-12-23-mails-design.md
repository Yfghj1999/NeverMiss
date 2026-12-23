# Livrable 3 — Les mails (alertes, récap hebdo, réglages)

> Design du 23/12/2026. Prolonge `2026-12-23-surveillance-design.md` (§5.4, déjà validé : un mail d'alertes par nuit, récap le lundi, réglages, désinscription). Ce document fixe ce qui restait ouvert : l'expéditeur, la signature, le stockage, la forme des mails. **[Edouard]** = décidé par Edouard, **[proposé]** = mon choix, à corriger si besoin.

## 1. Pourquoi

La vérification de nuit (livrable 2) détecte déjà les suites, les saisons, les dates, les J-7 et les jours J, et range les œuvres toute seule. Mais il faut encore ouvrir l'app pour le voir. Le but de NeverMiss — **ne plus jamais découvrir une sortie un an après** — n'est atteint que si l'app **prévient par mail**, sans rien ouvrir.

**Réussi si** : chaque matin où il s'est passé quelque chose, chaque utilisateur (Edouard et une vingtaine de proches) a **un** mail qui le dit ; chaque lundi, un récap de sa semaine ; les mails arrivent en boîte de réception, pas en spam ; on se désinscrit en un clic.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
1. **Mail d'alertes** après la vérification de nuit : un par personne, seulement s'il y a des événements pas encore envoyés.
2. **Récap hebdo** le lundi 8 h (heure de Paris).
3. **Réglages** par compte : alertes oui/non, récap oui/non (oui par défaut).
4. **Désinscription** en un clic depuis chaque mail, sans se connecter.
5. **Délivrabilité** : expéditeur propre (SPF, DKIM, DMARC), testé avant d'envoyer aux proches.

**Non-objectifs (plus tard)**
- Mise à jour de la progression depuis le mail (« j'ai vu l'ép. 5 », spec §2).
- Service d'envoi externe (Brevo…) : seulement si les mails arrivent en spam ; l'envoi se règle par `.env`, sans toucher au code.
- Choisir l'heure ou le jour du récap.
- **Confirmation des adresses [Edouard, 23/12]** : pas de confirmation, les utilisateurs sont une vingtaine de proches de confiance. À revoir si les inscriptions s'ouvrent à des inconnus.

**Anti-objectifs** — raté même si « ça marche »
- **Être noyé** : plus d'un mail d'alertes par nuit, ou la même alerte deux nuits de suite.
- **Une alerte ratée** : une info « à confirmer » ou « en désaccord » alerte quand même, avec la mention (spec §5, décidé).
- **Spam** chez les proches.
- **Rafale au premier déploiement** : les événements des nuits déjà passées ne partent pas d'un coup.
- **Toucher à la messagerie OVH d'Edouard** (`@emaigne.fr`).

## 3. Approches

### Expéditeur **[Edouard : A]**

`emaigne.fr` reçoit déjà les mails d'Edouard chez OVH, avec un SPF `v=spf1 include:mx.ovh.com -all` (seul OVH a le droit d'envoyer). `nevermiss.emaigne.fr` est un CNAME : il ne peut pas porter d'autre enregistrement.

| | Choix | Coût |
|---|---|---|
| **A (retenu)** | sous-domaine dédié à l'envoi : `NeverMiss <alertes@notif.emaigne.fr>` | quelques enregistrements TXT chez OVH ; on ne peut pas répondre aux mails |
| B | `nevermiss@emaigne.fr`, alwaysdata ajouté au SPF principal | une erreur dans ce SPF envoie en spam les vrais mails d'Edouard |

**[23/12, à la mise en route]** `mail.emaigne.fr` était déjà un CNAME vers `ssl0.ovh.net` (webmail OVH), qui n'accepte aucun autre enregistrement : le sous-domaine d'envoi est **`notif.emaigne.fr`**.

Aucune boîte mail n'est créée : `notif.emaigne.fr` n'a besoin que d'enregistrements DNS, pas d'offre mail OVH.

### Signature DKIM **[proposé]**

| | Choix | Coût |
|---|---|---|
| **A (retenu)** | **nodemailer signe lui-même** avec une clé à nous : clé privée dans le `.env` du serveur, clé publique en TXT chez OVH | une clé à générer une fois (sur le serveur, jamais affichée) |
| B | signature par alwaysdata | leur doc ne garantit pas qu'elle marche sans transférer le DNS du domaine chez eux |

### Envoi

**[décidé]** (design surveillance) : SMTP d'alwaysdata via nodemailer. Vérifié le 23/12 depuis le compte : `smtp-artisan-tech.alwaysdata.net` répond sur 25 et 587, avec STARTTLS et `AUTH PLAIN LOGIN` proposés. **À vérifier au premier envoi** : si l'authentification est obligatoire, on met l'identifiant et le mot de passe du compte dans le `.env` (variables optionnelles).

## 4. Ce qui est décidé

### 4.1 DNS chez OVH (Edouard les saisit ; je donne les valeurs exactes)

| Nom | Type | Valeur |
|---|---|---|
| `notif.emaigne.fr` | TXT | `v=spf1 include:_spf.alwaysdata.com -all` |
| `nm1._domainkey.notif.emaigne.fr` | TXT | `v=DKIM1; k=rsa; p=<clé publique>` (générée sur le serveur) |
| `_dmarc.notif.emaigne.fr` | TXT | `v=DMARC1; p=none` au départ **[proposé]**, `p=quarantine` une fois les premiers mails vus en boîte de réception |

- L'**enveloppe** (Return-Path) est aussi `alertes@notif.emaigne.fr` : alwaysdata l'exige (enveloppe = expéditeur) et SPF la vérifie.
- **Test avant les proches** : une commande d'envoi de test (`node backend/src/jobs/test-mail.js <adresse>`) ; Edouard l'envoie à lui-même et à un testeur de spam (mail-tester ou équivalent), score visé ≥ 9/10 et **< 3 au filtre alwaysdata** (au-delà, alwaysdata bloque le mail).

### 4.2 Configuration (`.env` du serveur)

`MAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` / `SMTP_PASS` (optionnels), `DKIM_DOMAIN`, `DKIM_SELECTOR`, `DKIM_PRIVATE_KEY`, `APP_URL` (`https://nevermiss.emaigne.fr`, pour les liens). **Sans `SMTP_HOST`** (en local, en test) : rien ne part, les mails sont écrits dans la console. Les secrets ne sont jamais affichés ni commités.

### 4.3 Base

- `User` : `alertsEnabled` (oui par défaut), `recapEnabled` (oui par défaut), `unsubscribeToken` (aléatoire, unique, créé pour chaque compte, y compris les comptes existants).
- `Event` : `sentAt` (vide = pas encore envoyé).
- **Pas de rafale** : la migration marque comme envoyés tous les événements déjà en base (la première vraie nuit a déjà tourné en production le 23/12 : 3 événements, qui ne partiront pas).

### 4.4 Mail d'alertes

- Lancé **à la fin de la vérification de nuit** (même script, après les passages en En cours).
- Pour chaque compte avec `alertsEnabled` et des événements sans `sentAt` : **un** mail ; succès → `sentAt` sur ces événements ; échec → noté dans le journal, ils restent en attente et repartent la nuit suivante.
- Alertes coupées : les événements sont marqués envoyés quand même (on ne garde pas un stock qui partirait le jour où on les réactive).
- **Suite déjà dans mes listes** (`sequel` avec `data.added: false`) : enregistrée seulement pour ne jamais réajouter une suite retirée ; **jamais dans un mail** (ni alerte, ni Nouveautés du récap), marquée envoyée **[proposé]**.
- **Libellé calculé le jour de l'envoi** à partir de `airsAt` : un mail parti en retard (échec la veille) dit « est sorti hier » ou donne la date, jamais un « aujourd'hui » faux **[proposé]**.
- Objet : `NeverMiss — 2 nouveautés` (ou le titre si un seul événement : `NeverMiss — Frieren S2 sort aujourd'hui`).
- Contenu, regroupé par type, dans cet ordre :
  - **Aujourd'hui** (`today`) : « Frieren — ép. 1 sort aujourd'hui à 16 h » ;
  - **Dans la semaine** (`soon`) : « The Bear — saison 4 le jeudi 30 déc. » ;
  - **Date fixée** (`date_set`) ;
  - **Suites et saisons** (`sequel`, `season`) : « Boruto, la suite de Naruto Shippuden, est dans ton À suivre » / « The Bear a une saison 5 : la série est repassée dans À suivre ».
  - Mention visible si la confiance n'est pas « confirmée » : « (date à confirmer) », « (les sources ne sont pas d'accord) ».
  - Bouton / lien « Ouvrir NeverMiss » ; pied : « Couper les alertes » (lien de désinscription) et « Réglages ».
- Heures et jours en **heure de Paris** ; heure affichée seulement pour AniList (TMDB ne donne que le jour, même règle que l'app).

### 4.5 Récap hebdo

- **Tâche planifiée séparée**, lundi 8 h : `node backend/src/jobs/recap.js`.
- Pour chaque compte avec `recapEnabled`, trois parties (spec §4, design surveillance §5.4) :
  - **Cette semaine** : pour chaque œuvre En cours, les épisodes qui sortent dans les 7 jours (jour, heure si AniList, mention de confiance) et le nombre d'épisodes déjà dispo à voir. Limite connue : la fiche ne connaît que le **prochain** épisode, donc au plus un épisode par œuvre (une saison sortie d'un coup apparaît comme un seul épisode) ;
  - **Dernier épisode vu** : son résumé (même règle que l'onglet : jamais le suivant ; TMDB fr sinon en ; absent = ligne omise) ;
  - **Nouveautés** : les événements `sequel` (ajoutés seulement) / `season` des 7 derniers jours ;
  - **rien n'est envoyé** si les trois parties sont vides.
- Données lues avec le cache des fiches rempli par la nuit (pas de rafale d'appels AniList le lundi).

### 4.6 Forme des mails

Texte simple + HTML sobre (fond clair, une colonne, lisible sur téléphone ; pas d'images distantes, pas de police externe) **[proposé]** : les mails sombres passent mal dans beaucoup de messageries, et les images distantes coûtent des points anti-spam.

```
Objet : NeverMiss — 2 nouveautés

Aujourd'hui
  • Frieren — S2 ép. 1 sort aujourd'hui à 16 h

Suites et saisons
  • Boruto, la suite de Naruto Shippuden, est dans ton À suivre (date à confirmer)

Ouvrir NeverMiss : https://nevermiss.emaigne.fr/a-suivre
—
Couper ces alertes · Réglages
```

### 4.7 Désinscription et réglages

- Chaque mail porte un lien personnel `…/desinscription?token=…&type=alerts|recap` → **page de confirmation** avec un bouton « Ne plus recevoir » (un simple lien ouvert par un antivirus de messagerie ne désinscrit pas).
- En-têtes `List-Unsubscribe` et `List-Unsubscribe-Post: List-Unsubscribe=One-Click` : le bouton « Se désabonner » de Gmail coupe directement (POST, sans confirmation, comme le prévoit la norme).
- Route API : `POST /api/unsubscribe` `{ token, type }` → coupe ce type de mail ; jeton inconnu → 404 avec un message clair.
- **Page « Réglages »** (connecté) : deux interrupteurs, alertes et récap ; `GET` / `PATCH /api/me/settings`. Accès par une icône ⚙ dans la barre du haut **[proposé]** (la barre tient déjà juste à 360 px : icône seule, sans texte, sur téléphone).

### 4.8 Journal

La ligne de fin de nuit gagne le nombre de mails : `… , 3 mails envoyés, 0 en échec`. Le récap écrit la sienne.

### 4.9 Tests (règle du projet : le minimum)

Backend uniquement, là où ça casserait sans bruit :
- un mail d'alertes regroupe tous les événements en attente d'un compte et **ne les marque envoyés qu'en cas de succès** ;
- alertes coupées → rien n'est envoyé, événements marqués ;
- relancer l'envoi ne renvoie rien ;
- désinscription : bon jeton → type coupé, jeton inconnu → 404 ;
- récap : rien n'est envoyé quand les trois parties sont vides ; un épisode à J+8 n'apparaît pas.
Les mails eux-mêmes sont vérifiés à l'œil (envoi de test). `openapi.yaml` à jour et valide.

## 5. Contraintes

- alwaysdata : filtre anti-spam sortant (score > 3 = bloqué), 50 Mo par mail, tâches planifiées à la minute.
- Conventions du projet : Node 24 ESM, Express, Zod, Prisma + SQLite, messages en français, `{ "error": "..." }`, commits sur `main`, Edouard pousse lui-même, déploiement `bash deploy.sh`.
- Sécurité : clé DKIM et éventuel mot de passe SMTP générés / copiés sur le serveur sans jamais être affichés ; l'adresse des utilisateurs n'est envoyée qu'au SMTP d'alwaysdata.

## 6. Mise en route (après le code)

1. Générer la clé DKIM sur le serveur → Edouard saisit les 3 TXT chez OVH.
2. Remplir le `.env` du serveur, déployer.
3. Envoi de test à Edouard + testeur de spam ; corriger jusqu'au bon score.
4. Ajouter la tâche planifiée du récap (lundi 8 h) ; la nuit suivante, vérifier le premier vrai mail d'alertes.

## 7. Laissé à l'implémenteur

- Noms des fichiers, des fonctions et des colonnes (dans l'esprit ci-dessus).
- Le texte exact des mails et la mise en page HTML, dans l'esprit de l'exemple.
- Le libellé et le style de la page Réglages et de la page de désinscription (style de la refonte).
