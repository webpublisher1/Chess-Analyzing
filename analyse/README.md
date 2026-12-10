# Échiquier — analyse de parties

Application web statique en français pour visualiser et annoter des parties d'échecs avec Stockfish 19.

## Lancer en local

Depuis la racine du dépôt `extensionAnalyse`, démarrez un serveur HTTP statique :

```sh
python -m http.server 8000
```

Ouvrez ensuite [http://localhost:8000/analyse/](http://localhost:8000/analyse/). Le serveur HTTP est nécessaire pour charger le moteur WebAssembly et les modules JavaScript. L'ouverture directe en `file://` est bloquée par Chrome ; la page affiche alors un message expliquant comment ouvrir la version en ligne ou démarrer un serveur local.

## Utilisation

- Collez un PGN dans le panneau **PGN**, puis choisissez **Charger la partie**.
- Ou sélectionnez Lichess / Chess.com, saisissez un pseudo public et importez une partie récente.
- Lancez **Analyser la partie**. Stockfish évalue les positions localement dans le navigateur.
- La barre indique l'évaluation du point de vue des Blancs et la flèche montre le meilleur coup dans la position sélectionnée.
- Les bilans affichent la précision estimée et le décompte des catégories séparément pour les Blancs et les Noirs.
- Le graphique sous l'analyse montre l'évolution de l'évaluation Stockfish à chaque demi-coup ; cliquez sur la courbe pour atteindre la position correspondante.
- Le panneau conseillé explique pourquoi un coup est bon ou mauvais : gain ou perte de matériel, contrôle du centre, développement, gain d'espace, roque, échec, sécurité du roi et alternative moteur.
- Les commentaires sont construits sous forme de raisonnement naturel (« constat », « raison », « action suivante »). Les lettres de pièces dans les notations SAN sont affichées avec les symboles Unicode encodés en entités HTML, par exemple `&#9815;` pour le fou.
- Cliquez sur un coup ou utilisez les flèches du clavier pour parcourir la partie.
- Les annotations utilisent cette hiérarchie : brillant (!!, cyan), très bon coup (!, bleu), meilleur (★, vert), excellent (pouce vert), bon (✓, vert pâle), théorique (livre brun), imprécision (?!, jaune), erreur (?, orange), occasion manquée (croix orange) et gaffe (??, rouge). Après analyse, la pastille du dernier coup apparaît aussi dans le coin supérieur droit de sa case.

Les annotations et la précision sont des estimations dépendantes de la profondeur de recherche. « Brillant », « très bon coup » et « occasion manquée » reposent sur des heuristiques du moteur. La détection théorique s'appuie sur une liste locale de lignes d'ouverture courantes, qui n'est pas exhaustive. Ces catégories ne sont pas des étiquettes officielles de Chess.com.

## Déploiement

Le dossier peut être publié avec la racine du dépôt sur GitHub Pages. Les fichiers Stockfish, son WebAssembly et la bibliothèque `chess.js` doivent rester dans leurs dossiers frères `engine/` et `lib/`.
