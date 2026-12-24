# Look « Affiche » — refonte visuelle

> Design court du 24/12/2026. Edouard trouvait l'app « immonde » ; il a choisi parmi 3 maquettes
> (https://claude.ai/artifact/QTQYML52qCMBzYaxZvGqvt) le look **A · Affiche** avec les **barres
> d'avancement du B**, puis validé la liste ci-dessous (« oui c'est bien, vas-y »).

## Décidé

- **Couleurs** : fond presque noir `#0b0b0d`, texte blanc chaud `#f4f1ec`, accent abricot `#ffb38a`
  (remplace le violet), texte posé sur l'accent `#0b0b0d`.
- **Titres** en capitales étroites (Archivo, `font-stretch` 75 %), police **embarquée** dans l'app
  (`@fontsource-variable/archivo`), pas d'appel à Google.
- **Onglets en bas de l'écran sur téléphone**, avec icônes ; en haut sur ordinateur.
- **En cours** :
  - l'épisode à voir maintenant en grand en haut, sur son affiche floutée et assombrie, avec sa barre et « ✓ Vu l'ép. N » ;
  - le reste en grille d'affiches, 3 par ligne ;
  - un clic reste la règle : « ✓ ép. N » sous chaque affiche qui a un épisode sorti.
- **Barre d'avancement** quand le nombre d'épisodes est connu (anime : `work.episodes` ; série : taille
  de la saison en cours) ; abricot s'il reste des épisodes à voir, gris à jour ; sans total, pas de barre.
- **À suivre, À voir, Déjà vu, Recherche** : même grille d'affiches, nouvelles couleurs.

## Mes choix

- Mêmes fonctionnalités, mêmes appels au back : seul l'habillage change (pas de nouveau test back).
- Les actions secondaires d'En cours (rattrapage, résumé, retirer) restent, sous l'affiche, discrètes.
- Contraste 4.5:1 minimum ; boutons ≥ 44 px de haut.

## Non-objectifs

- Une carte par anime qui regroupe toutes ses saisons (projet suivant) ; mode clair.
