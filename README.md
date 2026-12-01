# Échiquier — analyse de parties

Application web statique en français, avec Stockfish 19 exécuté dans le navigateur.

## Utiliser le site

Le site est servi par GitHub Pages dans [`analyse/`](./analyse/). Pour le lancer localement depuis la racine du dépôt :

```sh
python -m http.server 8000
```

Ouvrez ensuite [http://localhost:8000/analyse/](http://localhost:8000/analyse/). Un serveur HTTP est nécessaire pour charger le moteur WebAssembly et les modules JavaScript.

Collez un PGN, ou importez les parties publiques récentes d'un compte Lichess ou Chess.com, puis lancez l'analyse. Le pseudo transmis par l'extension reste dans le fragment de l'URL et n'est pas envoyé au serveur GitHub Pages.

Les annotations dépendent de la profondeur d'analyse. « Brillant » est une heuristique et n'est pas une étiquette officielle de Chess.com.

Le moteur Stockfish.js est distribué sous licence GPL-3.0 (voir [`engine/Copying.txt`](./engine/Copying.txt)). La bibliothèque chess.js est distribuée sous licence BSD 2-Clause (voir [`lib/CHESS_JS_LICENSE`](./lib/CHESS_JS_LICENSE)).

## Préparer l'extension Chrome (non publiée au Chrome Web Store)

1. Ouvrez `chrome://extensions` et activez le **mode développeur**.
2. Choisissez **Charger l'extension non empaquetée** et sélectionnez la racine du dépôt, là où se trouve `manifest.json`.
3. Dans les détails de l'extension, ouvrez **Options de l'extension** pour enregistrer les pseudos localement sur cet appareil.
4. Cliquez sur l'icône de l'extension depuis une page Lichess ou Chess.com pour ouvrir l'analyse avec la plateforme sélectionnée et le pseudo local correspondant.

Les préférences ne sont pas stockées dans le dépôt. Cette préparation locale ne publie pas l'extension au Chrome Web Store.
