
/* =========================================
   CHESS ANALYZER - CONTENT.JS
   Lichess + Stockfish
========================================= */

(() => {
  // Évite de créer plusieurs panneaux.
  if (document.getElementById("chess-analyzer-host")) {
    return;
  }

  let stockfishEngine = null;
  let analysisRunning = false;

  /* =========================================
     1. CRÉATION DU PANNEAU
  ========================================= */

  const host = document.createElement("div");
  host.id = "chess-analyzer-host";

  const panel = document.createElement("div");
  panel.id = "chess-analyzer-panel";

  panel.innerHTML = `
    <div id="ca-header">
      <strong>Chess Analyzer</strong>
      <button id="ca-close" type="button">−</button>
    </div>

    <div id="ca-content">
      <p id="ca-status">Prêt à analyser une partie Lichess.</p>

      <button id="ca-analyze" type="button">
        Analyser
      </button>

      <div id="ca-results"></div>
    </div>
  `;

  host.appendChild(panel);
  document.body.appendChild(host);

  const statusElement = panel.querySelector("#ca-status");
  const resultsElement = panel.querySelector("#ca-results");
  const analyzeButton = panel.querySelector("#ca-analyze");
  const closeButton = panel.querySelector("#ca-close");
  const content = panel.querySelector("#ca-content");

  /* =========================================
     2. BOUTON RÉDUIRE
  ========================================= */

  closeButton.addEventListener("click", () => {
    const hidden = content.style.display === "none";

    content.style.display = hidden ? "block" : "none";
    closeButton.textContent = hidden ? "−" : "+";
  });

  /* =========================================
     3. IDENTIFIANT DE LA PARTIE LICHESS
  ========================================= */

  function getLichessGameId() {
    const segments = location.pathname
      .split("/")
      .filter(Boolean);

    let gameId;

    if (
      segments[0] === "game" ||
      segments[0] === "analysis"
    ) {
      gameId = segments[1];
    } else {
      gameId = segments[0];
    }

    if (!gameId || !/^[a-zA-Z0-9]{8}$/.test(gameId)) {
      throw new Error(
        "Impossible de trouver l'identifiant de la partie Lichess."
      );
    }

    return gameId;
  }

  /* =========================================
     4. RECONSTRUCTION DES POSITIONS
  ========================================= */

  function getGamePositions(pgn) {
    const game = new ChessJS.Chess();

    game.loadPgn(pgn);

    const history = game.history({ verbose: true });
    const replay = new ChessJS.Chess();

    const positions = [{
      fen: replay.fen(),
      move: null,
      color: null,
      number: 0
    }];

    for (const move of history) {
      const color = replay.turn() === "w"
        ? "Blancs"
        : "Noirs";

      const number = replay.moveNumber();

      replay.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion
      });

      positions.push({
        fen: replay.fen(),
        move: move.san,
        color,
        number
      });
    }

    return positions;
  }

  /* =========================================
     5. INITIALISATION DE STOCKFISH
  ========================================= */

  async function initializeStockfish() {
    if (stockfishEngine) {
      return;
    }

    stockfishEngine = new ChessEngine();

    try {
      await stockfishEngine.init();
    } catch (error) {
      stockfishEngine.terminate?.();
      stockfishEngine = null;
      throw error;
    }
  }

  /* =========================================
     6. ANALYSE D'UNE POSITION
  ========================================= */

  async function analyzePosition(fen, depth = 12) {
    await initializeStockfish();

    return stockfishEngine.analyze(fen, depth);
  }

  /* =========================================
     7. COMPARAISON DES ÉVALUATIONS
  ========================================= */

  function getMoveEvaluation(before, after, color) {
    if (
      before.evaluationType !== "cp" ||
      after.evaluationType !== "cp"
    ) {
      return null;
    }

    const sign = color === "Blancs" ? 1 : -1;

    return (
      after.evaluation * sign -
      before.evaluation * sign
    );
  }

  function classifyMove(loss) {
    if (loss === null) return "À examiner";

    if (loss >= -0.05) return "Excellent";
    if (loss <= -1.5) return "Gaffe";
    if (loss <= -0.8) return "Erreur";
    if (loss <= -0.3) return "Imprécision";
    if (loss <= -0.1) return "Bon";

    return "Très bon";
  }

  /* =========================================
     8. AFFICHAGE DES RÉSULTATS
  ========================================= */

  function displayResults(results) {
    const rows = results.map(result => `
      <tr>
        <td>${result.number}. ${escapeHTML(result.move)}</td>
        <td>${result.color}</td>
        <td>${result.label}</td>
        <td>
          ${result.loss === null
            ? "—"
            : result.loss.toFixed(2)}
        </td>
      </tr>
    `).join("");

    resultsElement.innerHTML = `
      <h3>Résultats de l'analyse</h3>

      <table class="ca-results-table">
        <thead>
          <tr>
            <th>Coup</th>
            <th>Joueur</th>
            <th>Appréciation</th>
            <th>Perte</th>
          </tr>
        </thead>

        <tbody>
          ${rows}
        </tbody>
      </table>
    `;
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  /* =========================================
     9. LANCEMENT DE L'ANALYSE
  ========================================= */

  analyzeButton.addEventListener("click", async () => {
    if (analysisRunning) return;

    analysisRunning = true;
    analyzeButton.disabled = true;
    resultsElement.innerHTML = "";

    try {
      statusElement.textContent =
        "Récupération de la partie...";

      // Récupération de l'identifiant.
      const gameId = getLichessGameId();

      // Récupération du PGN.
      const response = await chrome.runtime.sendMessage({
        type: "GET_LICHESS_PGN",
        gameId
      });

      if (!response || !response.ok) {
        throw new Error(
          response?.error || "Impossible de récupérer la partie."
        );
      }

      const pgn = response.pgn;

      if (!pgn || !pgn.trim()) {
        throw new Error("La partie récupérée est vide.");
      }

      // Vérification du résultat.
      const resultTag = pgn.match(
        /\[Result\s+"([^"]+)"\]/
      );

      if (!resultTag || resultTag[1] === "*") {
        throw new Error(
          "Cette partie ne semble pas terminée."
        );
      }

      // Reconstruction des positions.
      statusElement.textContent =
        "Reconstruction des positions...";

      const positions = getGamePositions(pgn);

      if (positions.length <= 1) {
        throw new Error("Aucun coup trouvé dans la partie.");
      }

      console.log("Positions récupérées :", positions);

      // Initialisation du moteur.
      statusElement.textContent =
        "Initialisation de Stockfish...";

      await initializeStockfish();

      // Analyse des coups.
      const results = [];
      const total = positions.length - 1;

      for (let i = 1; i < positions.length; i++) {
        statusElement.textContent =
          `Analyse du coup ${i} / ${total}...`;

        const before = await analyzePosition(
          positions[i - 1].fen,
          12
        );

        const after = await analyzePosition(
          positions[i].fen,
          12
        );

        const loss = getMoveEvaluation(
          before,
          after,
          positions[i].color
        );

        results.push({
          number: positions[i].number,
          color: positions[i].color,
          move: positions[i].move,
          loss,
          label: classifyMove(loss)
        });

        console.log("Coup analysé :", results[results.length - 1]);
      }

      // Affichage final.
      displayResults(results);

      console.table(results);

      statusElement.textContent =
        `Analyse terminée : ${total} demi-coups analysés.`;

    } catch (error) {
      console.error("Erreur Chess Analyzer :", error);

      statusElement.textContent = "Erreur pendant l'analyse.";

      resultsElement.textContent = error.message;

    } finally {
      analysisRunning = false;
      analyzeButton.disabled = false;
    }
  });

  console.log("CHESS ANALYZER : panneau Lichess chargé.");
})();
