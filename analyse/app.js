import { GameAnalysis } from "./analysis.js";
import { findRecentGames } from "./game-sources.js";

const $ = (selector) => document.querySelector(selector);
const boardElement = $("#chessboard");
const moveListElement = $("#move-list");
const pgnInput = $("#pgn-input");
const loadPgnButton = $("#load-pgn");
const analyzeButton = $("#analyze-game");
const toastElement = $("#toast");

let currentGame = null;
let currentPgn = "";
let analysis = null;
let activeIndex = 0;
let flipped = false;
let toastTimer;
let foundGames = [];

initializeFromExtension();
drawBoard(new ChessJS.Chess().board());

$("#tab-pgn").addEventListener("click", () => selectSource("pgn"));
$("#tab-online").addEventListener("click", () => selectSource("online"));
loadPgnButton.addEventListener("click", loadPgn);
analyzeButton.addEventListener("click", analyzeGame);
$("#find-games").addEventListener("click", searchGames);
$("#username").addEventListener("keydown", (event) => {
  if (event.key === "Enter") searchGames();
});
$("#load-online-game").addEventListener("click", loadOnlineGame);
$("#first-move").addEventListener("click", () => showPosition(0));
$("#previous-move").addEventListener("click", () => showPosition(activeIndex - 1));
$("#next-move").addEventListener("click", () => showPosition(activeIndex + 1));
$("#last-move").addEventListener("click", () => showPosition(currentGame?.moves.length || 0));
$("#flip-board").addEventListener("click", () => {
  flipped = !flipped;
  renderCurrentPosition();
});
$("#cancel-analysis").addEventListener("click", () => {
  analysis?.cancel();
  setProgress("Annulation…", 0, 1);
});
$("#evaluation-chart").addEventListener("click", (event) => {
  if (!currentGame?.positionEvaluations?.length) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const viewX = ((event.clientX - rect.left) / rect.width) * 1000;
  const positionCount = currentGame.positionEvaluations.length - 1;
  const index = Math.round(((viewX - 42) / 942) * positionCount);
  showPosition(Math.max(0, Math.min(positionCount, index)));
});
moveListElement.addEventListener("click", (event) => {
  const cell = event.target.closest("[data-move-index]");
  if (cell) showPosition(Number(cell.dataset.moveIndex) + 1);
});
document.addEventListener("keydown", (event) => {
  if (event.target.matches("textarea, input, select")) return;
  if (event.key === "ArrowLeft") showPosition(activeIndex - 1);
  if (event.key === "ArrowRight") showPosition(activeIndex + 1);
});

function selectSource(source) {
  const isPgn = source === "pgn";
  $("#tab-pgn").classList.toggle("active", isPgn);
  $("#tab-online").classList.toggle("active", !isPgn);
  $("#tab-pgn").setAttribute("aria-selected", String(isPgn));
  $("#tab-online").setAttribute("aria-selected", String(!isPgn));
  $("#source-pgn").hidden = !isPgn;
  $("#source-online").hidden = isPgn;
  $("#source-pgn").classList.toggle("hidden", !isPgn);
  $("#source-online").classList.toggle("hidden", isPgn);
}

function initializeFromExtension() {
  const parameters = new URLSearchParams(location.hash.slice(1));
  if (parameters.get("source") !== "extension") return;
  history.replaceState(null, "", `${location.pathname}${location.search}`);

  const platform = parameters.get("platform");
  if (platform === "lichess" || platform === "chesscom") {
    $("#platform").value = platform;
  }
  const username = parameters.get("username");
  if (username) $("#username").value = username;
  selectSource("online");
}

function loadPgn() {
  if (!pgnInput.value.trim()) {
    showToast("Collez d'abord une partie au format PGN.", true);
    return;
  }
  try {
    setGame(pgnInput.value);
    showToast("Partie chargée. Vous pouvez lancer l'analyse.");
  } catch (error) {
    showToast(`PGN invalide : ${error.message}`, true);
  }
}

async function searchGames() {
  const button = $("#find-games");
  const platform = $("#platform").value;
  button.disabled = true;
  button.textContent = "…";
  try {
    foundGames = await findRecentGames(platform, $("#username").value);
    const select = $("#games-list");
    select.replaceChildren();
    for (const [index, game] of foundGames.entries()) {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = game.label;
      select.append(option);
    }
    select.disabled = foundGames.length === 0;
    $("#load-online-game").disabled = foundGames.length === 0;
    if (foundGames.length === 0) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "Aucune partie récente avec coups PGN";
      select.append(option);
      showToast("Aucune partie publique récente n'a été trouvée.", true);
    } else {
      showToast(`${foundGames.length} partie${foundGames.length > 1 ? "s" : ""} trouvée${foundGames.length > 1 ? "s" : ""}.`);
    }
  } catch (error) {
    showToast(error.message || "Impossible de récupérer les parties.", true);
  } finally {
    button.disabled = false;
    button.textContent = "↵";
  }
}

function loadOnlineGame() {
  const selected = foundGames[Number($("#games-list").value)];
  if (!selected) {
    showToast("Choisissez une partie dans la liste.", true);
    return;
  }
  try {
    setGame(selected.pgn);
    pgnInput.value = selected.pgn;
    showToast("Partie importée. Elle est maintenant prête à être analysée.");
  } catch (error) {
    showToast(`Impossible de charger cette partie : ${error.message}`, true);
  }
}

function setGame(pgn) {
  if (analysis) analysis.cancel();
  analyzeButton.disabled = Boolean(analysis);
  const game = new ChessJS.Chess();
  game.loadPgn(pgn);
  const history = game.history({ verbose: true });
  if (history.length === 0) throw new Error("le PGN ne contient aucun coup");
  const headers = game.getHeaders();
  const startFen = headers.SetUp === "1" && headers.FEN ? headers.FEN : undefined;
  const replay = new ChessJS.Chess(startFen);
  const positions = [replay.fen()];
  const moves = [];
  for (const move of history) {
    moves.push({ ...move });
    replay.move({ from: move.from, to: move.to, promotion: move.promotion });
    positions.push(replay.fen());
  }

  currentPgn = pgn;
  currentGame = {
    headers,
    moves,
    positions,
    white: headers.White || "Blancs",
    black: headers.Black || "Noirs",
    result: headers.Result || "*",
    annotations: []
  };
  activeIndex = 0;
  moveListElement.replaceChildren();
  renderMoveList();
  renderGameInfo();
  renderCurrentPosition();
  $("#move-total").textContent = `${moves.length} demi-coups`;
  $("#annotation-summary").classList.add("hidden");
  clearEvaluationChart();
  analyzeButton.disabled = Boolean(analysis);
  $("#progress-wrap").classList.add("hidden");
}

async function analyzeGame() {
  if (!currentPgn || analysis) return;
  analysis = new GameAnalysis({
    onProgress: updateProgress,
    onMove: appendAnnotation,
    onComplete: completeAnalysis,
    onError: (error) => {
      if (error.name !== "AbortError") showToast(error.message || "L'analyse a échoué.", true);
    }
  });
  analyzeButton.disabled = true;
  analyzeButton.innerHTML = '<span class="sparkle" aria-hidden="true">✳</span> Analyse en cours…';
  moveListElement.replaceChildren();
  $("#annotation-summary").classList.add("hidden");
  $("#progress-wrap").classList.remove("hidden");
  try {
    await analysis.run(currentPgn);
  } catch (error) {
    if (error.name === "AbortError") {
      showToast("Analyse annulée.");
    } else {
      showToast(error.message || "L'analyse a échoué.", true);
      renderMoveList();
    }
  } finally {
    analysis = null;
    analyzeButton.disabled = false;
    analyzeButton.innerHTML = '<span class="sparkle" aria-hidden="true">✳</span> Analyser la partie';
    $("#progress-wrap").classList.add("hidden");
    $("#cancel-analysis").disabled = false;
  }
}

function updateProgress({ phase, current, total }) {
  const percentage = phase === "engine" ? 0 : Math.round((current / total) * 100);
  setProgress(
    phase === "engine" ? "Initialisation de Stockfish…" : `Analyse de la position ${Math.min(current + 1, total)} sur ${total}…`,
    percentage,
    100
  );
}

function setProgress(label, current, total) {
  const percentage = total ? Math.round((current / total) * 100) : 0;
  $("#progress-label").textContent = label;
  $("#progress-count").textContent = `${percentage}%`;
  $("#progress-fill").style.width = `${percentage}%`;
}

function appendAnnotation(move) {
  currentGame.annotations[move.index] = move;
  const cells = moveListElement.querySelectorAll(`[data-move-index="${move.index}"]`);
  for (const cell of cells) {
    cell.classList.add("annotated");
    const tag = createMoveBadge(move);
    cell.append(tag);
    const evalText = document.createElement("span");
    evalText.className = "move-eval";
    evalText.textContent = formatEval(move.evalAfter, move.color);
    evalText.title = move.tip;
    cell.append(evalText);
  }
  const moveCell = moveListElement.querySelector(`.move-cell[data-move-index="${move.index}"]`);
  if (moveCell) moveCell.title = move.tip;
  if (activeIndex === move.index + 1) renderCurrentPosition();
}

function completeAnalysis(result) {
  currentGame.annotations = result.moves;
  currentGame.positionEvaluations = result.positionEvaluations;
  renderMoveList();
  renderCurrentPosition();
  renderSummary(result.moves);
  window.requestAnimationFrame(() => {
    try {
      renderEvaluationChart();
      const chartPanel = $(".evaluation-chart-panel");
      const chartRect = chartPanel?.getBoundingClientRect();
      if (chartRect && (chartRect.top >= window.innerHeight || chartRect.bottom <= 0)) {
        chartPanel.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    } catch (error) {
      clearEvaluationChart();
      showToast("L'analyse est terminée, mais le graphique n'a pas pu être dessiné.", true);
    }
  });
  showToast("Analyse terminée. Sélectionnez un coup pour revoir la position et son conseil.");
}

function renderMoveList() {
  if (!currentGame) return;
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < currentGame.moves.length; index += 2) {
    const row = document.createElement("div");
    row.className = "move-row";
    const number = document.createElement("span");
    number.className = "move-number";
    number.textContent = `${Math.floor(index / 2) + 1}.`;
    row.append(number);
    for (const moveIndex of [index, index + 1]) {
      const move = currentGame.moves[moveIndex];
      if (!move) continue;
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = `move-cell${activeIndex === moveIndex + 1 ? " active" : ""}`;
      cell.dataset.moveIndex = String(moveIndex);
      const san = document.createElement("span");
      san.className = "move-san";
      appendFormattedSan(san, move.san);
      cell.append(san);
      const annotation = currentGame.annotations[moveIndex];
      if (annotation) addAnnotationToCell(cell, annotation);
      row.append(cell);
    }
    fragment.append(row);
  }
  moveListElement.replaceChildren(fragment);
}

function addAnnotationToCell(cell, move) {
  cell.classList.add("annotated");
  cell.title = move.tip;
  const tag = createMoveBadge(move);
  const evalText = document.createElement("span");
  evalText.className = "move-eval";
  evalText.textContent = formatEval(move.evalAfter, move.color);
  evalText.title = move.tip;
  cell.append(tag, evalText);
}

function renderSummary(moves) {
  const categories = [
    "Brillant",
    "Très bon coup",
    "Meilleur",
    "Excellent",
    "Bon",
    "Théorique",
    "Imprécision",
    "Erreur",
    "Occasion manquée",
    "Gaffe"
  ];
  const summary = $("#annotation-summary");
  for (const [color, breakdownId, accuracyId] of [
    ["w", "#white-breakdown", "#white-accuracy"],
    ["b", "#black-breakdown", "#black-accuracy"]
  ]) {
    const playerMoves = moves.filter((move) => move.color === color);
    const breakdown = $(breakdownId);
    breakdown.replaceChildren();
    for (const label of categories) {
      const count = playerMoves.filter((move) => move.label === label).length;
      if (!count) continue;
      const chip = document.createElement("span");
      chip.className = `summary-chip ${tagClass(label)}`;
      const amount = document.createElement("strong");
      amount.textContent = String(count);
      chip.append(amount, document.createTextNode(` ${label.toLowerCase()}`));
      breakdown.append(chip);
    }

    const averageAccuracy = playerMoves.length
      ? playerMoves.reduce((sum, move) => sum + move.accuracy, 0) / playerMoves.length
      : null;
    $(accuracyId).textContent = averageAccuracy === null ? "—" : `${Math.round(averageAccuracy)}%`;
  }
  summary.classList.remove("hidden");
}

function showPosition(index) {
  if (!currentGame) return;
  activeIndex = Math.max(0, Math.min(currentGame.moves.length, index));
  renderMoveList();
  renderCurrentPosition();
  renderEvaluationChart();
}

function renderCurrentPosition() {
  if (!currentGame) {
    drawBoard(new ChessJS.Chess().board());
    updatePositionEvaluation(null);
    renderBestMove(null, null);
    return;
  }
  const position = new ChessJS.Chess(currentGame.positions[activeIndex]);
  const lastMove = currentGame.moves[activeIndex - 1];
  const annotation = currentGame.annotations[activeIndex - 1];
  drawBoard(position.board(), lastMove, annotation);
  const evaluation = currentGame.positionEvaluations?.[activeIndex];
  updatePositionEvaluation(evaluation);
  const bestMoveSan = evaluation
    ? moveToSan(currentGame.positions[activeIndex], evaluation.bestMove)
    : null;
  renderBestMove(evaluation?.bestMove, bestMoveSan);
  $("#move-counter").textContent = `${activeIndex} / ${currentGame.moves.length}`;
  $("#previous-move").disabled = activeIndex <= 0;
  $("#next-move").disabled = activeIndex >= currentGame.moves.length;
  const advice = $("#move-advice");
  if (annotation) {
    advice.replaceChildren();
    const title = document.createElement("strong");
    title.append(document.createTextNode(`${annotation.label} · `));
    appendFormattedSan(title, annotation.san);
    advice.append(title);
    appendFormattedCoachText(advice, annotation.tip);
    advice.classList.remove("hidden");
  } else {
    advice.classList.add("hidden");
  }
}

function updatePositionEvaluation(evaluation) {
  const scoreElement = $("#evaluation-score");
  const fillElement = $("#evaluation-fill");
  const barElement = $("#evaluation-bar");
  if (!evaluation) {
    scoreElement.textContent = "—";
    fillElement.style.height = "50%";
    barElement.setAttribute("aria-label", "Évaluation Stockfish indisponible");
    return;
  }

  const whiteChance = 100 / (1 + Math.exp(-0.00368208 * Math.max(-10000, Math.min(10000, evaluation.score * 100))));
  scoreElement.textContent = formatEval(evaluation.score, "w");
  fillElement.style.height = `${100 - whiteChance}%`;
  barElement.setAttribute("aria-label", `Évaluation Stockfish : ${scoreElement.textContent} pour les Blancs`);
}

function clearEvaluationChart() {
  $("#evaluation-chart-content").replaceChildren();
  $("#evaluation-chart-empty").classList.remove("hidden");
  $("#evaluation-chart-position").textContent = "Position initiale";
}

function renderEvaluationChart() {
  const content = $("#evaluation-chart-content");
  content.replaceChildren();
  const evaluations = currentGame?.positionEvaluations;
  if (!evaluations?.length) {
    clearEvaluationChart();
    return;
  }

  $("#evaluation-chart-empty").classList.add("hidden");
  const left = 42;
  const right = 984;
  const top = 14;
  const bottom = 146;
  const plotHeight = bottom - top;
  const plotWidth = right - left;
  const positionCount = evaluations.length - 1;

  const clampScore = (score) => Math.max(-10, Math.min(10, Number.isFinite(score) ? score : 0));
  const scoreToY = (score) => top + ((10 - clampScore(score)) / 20) * plotHeight;
  const positionToX = (index) => positionCount === 0
    ? left + plotWidth / 2
    : left + (index / positionCount) * plotWidth;

  const definitions = svgElement("defs");
  const gradient = svgElement("linearGradient", {
    id: "evaluation-chart-gradient",
    x1: "0",
    y1: "0",
    x2: "0",
    y2: "1"
  });
  gradient.append(
    svgStop("#b6cf84", "0%"),
    svgStop("#e7e5d7", "50%"),
    svgStop("#739267", "100%")
  );
  definitions.append(gradient);
  content.append(definitions);

  const levels = [
    { score: 10, label: "+10" },
    { score: 5, label: "+5" },
    { score: 0, label: "0" },
    { score: -5, label: "-5" },
    { score: -10, label: "-10" }
  ];
  for (const level of levels) {
    const y = scoreToY(level.score);
    const label = svgElement("text", {
      x: "34",
      y: String(y + 4),
      "text-anchor": "end",
      class: "chart-label"
    });
    label.textContent = level.label;
    content.append(label);

    const gridLine = svgElement("line", {
      x1: String(left),
      y1: String(y),
      x2: String(right),
      y2: String(y),
      class: "chart-guide"
    });
    content.append(gridLine);
  }

  const points = evaluations.map((evaluation, index) => ({
    x: positionToX(index),
    y: scoreToY(evaluation.score),
    score: evaluation.score,
    index
  }));

  if (points.length === 1) {
    points.push({ ...points[0], x: right, index: positionCount });
  }

  const areaPoints = [
    `${points[0].x},${bottom}`,
    ...points.map((point) => `${point.x},${point.y}`),
    `${points[points.length - 1].x},${bottom}`
  ].join(" ");
  content.append(svgElement("polygon", {
    points: areaPoints,
    class: "chart-area"
  }));

  content.append(svgElement("polyline", {
    points: points.map((point) => `${point.x},${point.y}`).join(" "),
    class: "chart-line"
  }));

  for (const point of points) {
    const circle = svgElement("circle", {
      cx: String(point.x),
      cy: String(point.y),
      r: "3",
      class: "chart-point",
      "data-position": String(point.index)
    });
    const title = svgElement("title");
    title.textContent = `Position ${point.index} : ${formatChartEval(point.score)}`;
    circle.append(title);
    content.append(circle);
  }

  const activeIndex = Math.max(0, Math.min(positionCount, activeIndexValue()));
  const activeScore = evaluations[activeIndex]?.score || 0;
  const activeX = positionToX(activeIndex);
  const activeY = scoreToY(activeScore);
  content.append(svgElement("line", {
    x1: String(activeX),
    y1: String(top),
    x2: String(activeX),
    y2: String(bottom),
    class: "chart-position-guide"
  }));
  content.append(svgElement("circle", {
    cx: String(activeX),
    cy: String(activeY),
    r: "6",
    class: "chart-current-point"
  }));

  const label = activeIndex === 0
    ? "Position initiale"
    : `Coup ${activeIndex} · ${formatChartEval(activeScore)}`;
  $("#evaluation-chart-position").textContent = label;
}

function activeIndexValue() {
  return activeIndex;
}

function formatChartEval(score) {
  if (!Number.isFinite(score)) return "—";
  if (Math.abs(score) >= 10000) return score > 0 ? "Mat pour les Blancs" : "Mat pour les Noirs";
  return `${score > 0 ? "+" : ""}${score.toFixed(1)}`;
}

function svgElement(name, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function svgStop(color, offset) {
  return svgElement("stop", { offset, "stop-color": color });
}

function renderBestMove(uci, san) {
  const arrow = $("#best-move-arrow");
  const label = $("#best-move-label");
  arrow.querySelectorAll("line").forEach((line) => line.remove());
  if (!uci || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
    label.textContent = "";
    label.classList.add("hidden");
    return;
  }

  const squareCenter = (square) => {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]);
    return {
      x: (flipped ? 7 - file : file) * 100 + 50,
      y: (flipped ? rank - 1 : 8 - rank) * 100 + 50
    };
  };
  const from = squareCenter(uci.slice(0, 2));
  const to = squareCenter(uci.slice(2, 4));
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("x1", String(from.x));
  line.setAttribute("y1", String(from.y));
  line.setAttribute("x2", String(to.x));
  line.setAttribute("y2", String(to.y));
  line.setAttribute("marker-end", "url(#best-move-arrowhead)");
  arrow.append(line);
  label.replaceChildren(document.createTextNode("Meilleur coup : "));
  appendFormattedSan(label, san || uci);
  label.classList.remove("hidden");
}

function moveToSan(fen, uci) {
  if (!uci || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
  try {
    const game = new ChessJS.Chess(fen);
    return game.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      ...(uci[4] ? { promotion: uci[4] } : {})
    })?.san || null;
  } catch {
    return null;
  }
}

function drawBoard(board, lastMove = null, annotation = null) {
  const fragment = document.createDocumentFragment();
  const rows = flipped ? [...board].reverse() : board;
  const pieceSymbols = {
    wk: "♔", wq: "♕", wr: "♖", wb: "♗", wn: "♘", wp: "♙",
    bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟"
  };
  for (const [rowIndex, row] of rows.entries()) {
    const squares = flipped ? [...row].reverse() : row;
    for (const [columnIndex, piece] of squares.entries()) {
      const square = document.createElement("div");
      const isLight = (rowIndex + columnIndex) % 2 === 0;
      square.className = `square ${isLight ? "light" : "dark"}`;
      const rank = flipped ? rowIndex + 1 : 8 - rowIndex;
      const file = String.fromCharCode((flipped ? 7 - columnIndex : columnIndex) + 97);
      const squareName = `${file}${rank}`;
      if (lastMove && (lastMove.from === squareName || lastMove.to === squareName)) {
        square.classList.add("last-move");
      }
      if (piece) {
        square.textContent = pieceSymbols[`${piece.color}${piece.type}`];
        square.classList.add(piece.color === "w" ? "piece-white" : "piece-black");
      }
      if (lastMove?.to === squareName && annotation) {
        square.append(createMoveBadge(annotation, "square-annotation"));
      }
      fragment.append(square);
    }
  }
  boardElement.replaceChildren(fragment);
  boardElement.setAttribute("aria-label", `Position après ${activeIndex} demi-coups`);
  const files = flipped ? "hgfedcba" : "abcdefgh";
  const ranks = flipped ? "12345678" : "87654321";
  $(".file-labels").replaceChildren(...[...files].map((file) => textNode("span", file)));
  $(".rank-labels").replaceChildren(...[...ranks].map((rank) => textNode("span", rank)));
}

function renderGameInfo() {
  $("#white-name").textContent = currentGame.white;
  $("#black-name").textContent = currentGame.black;
  $("#white-detail").textContent = currentGame.headers.WhiteElo ? `${currentGame.headers.WhiteElo} Elo` : "Joueur blanc";
  $("#black-detail").textContent = currentGame.headers.BlackElo ? `${currentGame.headers.BlackElo} Elo` : "Joueur noir";
  $("#game-result").textContent = currentGame.result === "*" ? "—" : currentGame.result.replace("1/2", "½");
  const meta = [currentGame.headers.Event, currentGame.headers.Date, currentGame.headers.Site].filter(Boolean);
  $("#game-meta").textContent = meta.join(" · ").toUpperCase() || "PARTIE IMPORTÉE";
}

function formatEval(score, color) {
  const perspective = color === "w" ? score : -score;
  if (Math.abs(perspective) >= 9900) return perspective > 0 ? "M+" : "M−";
  return `${perspective > 0 ? "+" : ""}${perspective.toFixed(1)}`;
}

const SAN_PIECE_ENTITIES = {
  K: { entity: "&#9812;", name: "roi" },
  Q: { entity: "&#9813;", name: "dame" },
  R: { entity: "&#9814;", name: "tour" },
  B: { entity: "&#9815;", name: "fou" },
  N: { entity: "&#9816;", name: "cavalier" },
  P: { entity: "&#9817;", name: "pion" }
};

function appendFormattedSan(container, san) {
  if (!san) return;
  const piece = SAN_PIECE_ENTITIES[san[0]];
  if (!piece || !/^[KQRBN]/.test(san)) {
    container.append(document.createTextNode(san));
    return;
  }
  const symbol = document.createElement("span");
  symbol.className = "san-piece";
  symbol.title = piece.name;
  symbol.setAttribute("aria-label", piece.name);
  symbol.innerHTML = piece.entity;
  container.append(symbol, document.createTextNode(san.slice(1)));
}

function appendFormattedCoachText(container, text) {
  const sanPattern = /\b(?:O-O(?:-O)?[+#]?|[KQRBN](?:[a-h][1-8]?|[1-8]?x?[a-h][1-8]|x[a-h][1-8]|[a-h]x[a-h][1-8])(?:=[QRBN])?[+#]?|[a-h]x?[a-h][1-8](?:=[QRBN])?[+#]?)\b/g;
  let cursor = 0;
  for (const match of text.matchAll(sanPattern)) {
    container.append(document.createTextNode(text.slice(cursor, match.index)));
    appendFormattedSan(container, match[0]);
    cursor = match.index + match[0].length;
  }
  container.append(document.createTextNode(text.slice(cursor)));
}

function moveSymbol(label) {
  return ({
    "Brillant": "!!",
    "Très bon coup": "!",
    "Meilleur": "★",
    "Bon": "✓",
    "Imprécision": "?!",
    "Erreur": "?",
    "Occasion manquée": "×",
    "Gaffe": "??"
  })[label] || "✓";
}

function createMoveBadge(move, className = "move-tag") {
  const badge = document.createElement("span");
  badge.className = `${className} ${tagClass(move.label)}`;
  const icon = categoryIcon(move.label);
  if (icon) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "move-category-icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", icon.path);
    if (icon.stroke) {
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "2");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
    } else {
      path.setAttribute("fill", "currentColor");
    }
    svg.append(path);
    badge.append(svg);
  } else {
    badge.textContent = moveSymbol(move.label);
  }
  badge.setAttribute("aria-label", move.label);
  badge.title = `${move.label} : ${move.tip}`;
  return badge;
}

function categoryIcon(label) {
  return ({
    "Excellent": {
      path: "M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"
    },
    "Théorique": {
      path: "M3 5.5A2.5 2.5 0 0 1 5.5 3H21v17H5.5A2.5 2.5 0 0 0 3 22V5.5ZM3 18.5c.6-.6 1.5-1 2.5-1H21M8 3v14",
      stroke: true
    }
  })[label] || null;
}

function tagClass(label) {
  return ({
    "Brillant": "tag-brilliant",
    "Très bon coup": "tag-very-good",
    "Meilleur": "tag-best",
    "Excellent": "tag-excellent",
    "Bon": "tag-good",
    "Théorique": "tag-book",
    "Imprécision": "tag-inaccuracy",
    "Erreur": "tag-mistake",
    "Occasion manquée": "tag-missed",
    "Gaffe": "tag-blunder"
  })[label] || "tag-good";
}

function textNode(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function showToast(message, isError = false) {
  toastElement.textContent = message;
  toastElement.classList.toggle("error", isError);
  toastElement.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastElement.classList.add("hidden"), 4500);
}
