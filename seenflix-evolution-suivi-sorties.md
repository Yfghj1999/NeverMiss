# SeenFlix — Évolution « ne plus louper les sorties » (brouillon de spec)

> Projet personnel, **hors rendu du projet**. Brouillon issu de la discussion du 02/12/2026.
> Rien n'est codé. Légende : **[décidé]** = choix d'Edouard · **[proposé]** = proposition à valider · **[ouvert]** = pas encore tranché.

## 1. Pourquoi

Je regarde beaucoup de séries et **énormément d'anime**. Il m'arrive de découvrir qu'une saison
que j'attendais est **sortie depuis un an**, simplement parce que j'avais oublié que je l'attendais.

**Objectif : l'app surveille à ma place.** Je ne peux pas suivre moi-même tout ce que je ne veux
pas louper.

## 2. Vision : trois onglets au lieu de « Mes favoris »

```
 Déjà vu                        À suivre                      Découvrir
 ───────                        ────────                      ─────────
 ce que j'ai regardé            ce que j'attends              ce qui pourrait me plaire
 + ma note et mon commentaire   + surveillance automatique    (déduit de « Déjà vu »)
 = mes goûts                    + récap hebdo et alertes
```

- **[décidé]** L'onglet « Mes favoris » disparaît. Il est remplacé par **Déjà vu** (garde la note et
  le commentaire → représente mes goûts) et **À suivre**.
- **[décidé]** Les œuvres sont **ajoutées à la main** dans chaque liste (pas d'automatisme).
- **[décidé]** Un onglet **Découvrir** propose du contenu à partir de ce que je regarde.
- **[proposé]** Le « favori » devient implicite : ce sont les œuvres de Déjà vu les mieux notées.

## 3. Trois chantiers, dans cet ordre

| # | Chantier | Dépend de |
|---|---|---|
| 1 | **Les listes** : Déjà vu + À suivre remplacent les favoris | — (fondation) |
| 2 | **La surveillance** : vérification automatique, récap hebdo, alertes | 1 |
| 3 | **Les recommandations** (Découvrir) | 1 |

**[proposé]** Traiter le chantier 1 d'abord, puis réfléchir à 2 et 3 séparément.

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

## 5. Sources de données (à vérifier avant de coder)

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

1. **[ouvert — prochaine question]** Une série vue jusqu'à la saison 2 dont j'attends la saison 3
   est dans **les deux listes**. Comment la modéliser ?
   - **une seule fiche** par œuvre, visible dans Déjà vu et À suivre (la note porte sur l'œuvre entière) ;
   - **ou une progression détaillée** (« vu jusqu'à S2E8 ») : plus riche (le récap peut dire
     « 3 épisodes de retard »), mais il faut la mettre à jour à chaque épisode.
2. **[ouvert]** Suivre un anime terminé = surveiller **sa suite** automatiquement ?
3. **[ouvert]** Jour et heure du récap hebdo.
4. **[ouvert]** TMDB seul, ou TMDB + AniList ?
5. **[ouvert]** Forme de l'onglet À suivre (« faut qu'on réfléchisse à comment faire »).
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
