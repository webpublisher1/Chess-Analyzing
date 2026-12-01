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
- Cliquez sur un coup ou utilisez les flèches du clavier pour parcourir la partie.
- Les annotations de coups sont affichées sous forme de pastilles symboliques : ★ meilleur coup, !! brillant, ! excellent, ✓ très bon, ?! imprécision, ? erreur et ?? gaffe. Après analyse, la pastille du dernier coup apparaît aussi dans le coin supérieur droit de sa case.

Les annotations et la précision sont des estimations dépendantes de la profondeur de recherche. La mention « brillant » est une heuristique basée sur un sacrifice matériel et l'écart entre les meilleures lignes ; elle n'est pas une étiquette officielle de Chess.com.

## Déploiement

Le dossier peut être publié avec la racine du dépôt sur GitHub Pages. Les fichiers Stockfish, son WebAssembly et la bibliothèque `chess.js` doivent rester dans leurs dossiers frères `engine/` et `lib/`.
