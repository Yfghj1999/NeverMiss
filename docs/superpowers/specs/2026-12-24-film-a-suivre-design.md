# Suivre un film jusqu'à sa sortie au cinéma en France

> Design court du 24/12/2026, validé par Edouard (« oui c'est bien, vas-y »). **[Edouard]** = décidé par lui, le reste = mes choix.

## Pourquoi

La femme d'Edouard veut être prévenue de la sortie en France de « Les Carnets de l'apothicaire : The Late Lady's Treasure ». Elle le trouve dans la recherche, mais ne peut que le mettre en Déjà vu. Et la date connue (11/12/2026) est la sortie **japonaise** : l'app croit le film déjà sorti.

## Ce qui est décidé

- **[Edouard]** « Sorti en France » = **au cinéma** (pas le streaming ni le DVD) : dates TMDB `release_dates`, pays `FR`, types 2 (sortie limitée) et 3 (cinéma), la plus ancienne.
- **[Edouard]** Parcours :
  - sur la carte d'un film pas encore sorti en France : bouton **« À suivre »** à côté de « + Déjà vu » ;
  - dans À suivre : « En France : pas encore de date » ou « au cinéma le jeudi 18 mars » ;
  - la nuit : mail quand la date française est **fixée**, à **J-7**, le **jour J** (mêmes règles que les saisons) ;
  - le jour de la sortie, le film passe dans **À voir** (voir plus bas) avec **« Vu — noter »** → Déjà vu avec la note.
- **[Edouard]** Une 4e liste **« À voir »** (la wishlist, statut `wishlist`) : ce qui est déjà sorti et que je veux voir un jour. Bouton « À voir » sur chaque résultat sorti de la recherche.
  - film : « Vu — noter » → Déjà vu ;
  - série ou anime : « Je commence » → En cours, à l'épisode 0 ;
  - la nuit ne surveille rien dans À voir (ce qui y est est déjà sorti).
- La recherche connaît la date française de chaque film (un appel TMDB par film, en cache 24 h) : le bouton « À suivre » et le filtre « À venir » parlent de la France. Film sans date française : « à venir » s'il est sorti (ailleurs) il y a moins de 2 ans, sinon considéré comme sorti (pas de bouton « À suivre » sur un vieux film jamais sorti chez nous).
- **Une seule source** pour la date française (TMDB) : aucune autre source gratuite ne la donne. Confiance « normale », pas de mention.
- TMDB numérote films et séries séparément (un film et une série peuvent avoir le même numéro) : la fiche d'un film est rangée sous la source interne **`tmdb-movie`** (cache, photo de la nuit). L'entrée de liste garde `source: 'tmdb'`, `type: 'movie'`.
- La nuit ne vérifie que les films **À suivre** (un film En cours ou Déjà vu n'a plus rien à surveiller).

## Non-objectifs

- Streaming, DVD, autres pays ; films d'une saga (`/collection`) ; film et À voir dans le récap du lundi ; un film n'entre jamais dans En cours.

## Laissé à l'implémenteur

Noms des fonctions, libellés exacts, mise en page (style de la refonte).
