import { StockfishClient } from "./stockfish-client.js";
import { getTheoreticalOpening } from "./opening-book.js";

const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export class GameAnalysis {
  constructor({ onProgress, onMove, onComplete, onError }) {
    this.onProgress = onProgress;
    this.onMove = onMove;
    this.onComplete = onComplete;
    this.onError = onError;
    this.engine = new StockfishClient();
    this.cancelled = false;
  }

  async run(pgn, depth = 11) {
    this.cancelled = false;
    try {
      const { game, moves, positions } = readGame(pgn);
      const headers = game.getHeaders();
      const standardStartPosition = new ChessJS.Chess().fen();
      this.onProgress({ phase: "engine", current: 0, total: moves.length });
      await this.engine.init();
      const evaluations = [];

      for (let index = 0; index < positions.length; index += 1) {
        this.assertNotCancelled();
        this.onProgress({ phase: "analyzing", current: index, total: positions.length });
        evaluations.push(await this.engine.analyze(positions[index], depth));
      }

      const annotated = moves.map((move, index) => {
        const color = index % 2 === 0 ? "w" : "b";
        const before = evaluations[index];
        const after = evaluations[index + 1];
        const sign = color === "w" ? 1 : -1;
        const loss = clampLoss((before.score - after.score) * sign);
        const bestMove = before.bestMove;
        const bestMoveSan = moveToSan(positions[index], bestMove);
        const isBest = bestMove === `${move.from}${move.to}${move.promotion || ""}`;
        const gap = before.alternatives.length
          ? Math.abs(before.score - before.alternatives[0].score)
          : 0;
        const winChanceLoss = Math.max(
          0,
          winChance(before.score * sign) - winChance(after.score * sign)
        );
        const accuracy = clamp(103.1668 * Math.exp(-0.04354 * winChanceLoss) - 3.1669, 0, 100);
        const sacrificed = materialSacrificed(positions[index], before.pv, color);
        const scoreAfterBest = before.score * sign;
        const scoreAfterPlayedMove = after.score * sign;
        const previousOpponentLoss = index === 0
          ? 0
          : clampLoss((evaluations[index - 1].score - before.score) * -sign);
        const theoreticalOpening = positions[0] === standardStartPosition
          ? getTheoreticalOpening(moves, index)
          : null;
        const brilliant = isBest && loss <= 0.1 && scoreAfterPlayedMove >= -0.3
          && sacrificed >= 3 && gap >= 0.8;
        const veryGood = isBest && loss <= 0.15 && (
          (index > 0 && evaluations[index - 1].score * sign <= -1.5 && scoreAfterBest >= -0.5)
          || (scoreAfterBest <= 0.5 && gap >= 1.5)
        );
        const missedOpportunity = index > 0 && previousOpponentLoss >= 0.6
          && scoreAfterBest >= 1.2 && scoreAfterPlayedMove <= 0.4 && loss >= 0.6;
        const label = classifyMove({
          loss,
          isBest,
          brilliant,
          veryGood,
          theoretical: Boolean(theoreticalOpening),
          missedOpportunity
        });
        const item = {
          index,
          number: Math.floor(index / 2) + 1,
          color,
          san: move.san,
          from: move.from,
          to: move.to,
          fen: positions[index + 1],
          loss,
          evalAfter: after.score,
          accuracy,
          bestMove,
          bestMoveSan,
          isBest,
          theoreticalOpening,
          label,
          tip: moveTip(label, move, bestMoveSan, theoreticalOpening)
        };
        this.onMove(item);
        return item;
      });

      this.assertNotCancelled();
      const result = {
        headers,
        moves: annotated,
        positions,
        positionEvaluations: evaluations.map(({ score, bestMove, depth }) => ({ score, bestMove, depth })),
        result: headers.Result || "*",
        white: headers.White || "Blancs",
        black: headers.Black || "Noirs"
      };
      this.onComplete(result);
      return result;
    } catch (error) {
      if (error.name !== "AbortError") this.onError(error);
      throw error;
    } finally {
      this.engine.terminate();
    }
  }

  assertNotCancelled() {
    if (this.cancelled) throw new DOMException("Analyse annulée.", "AbortError");
  }

  cancel() {
    this.cancelled = true;
    this.engine.cancel();
  }
}

function readGame(pgn) {
  const game = new ChessJS.Chess();
  game.loadPgn(pgn);
  const history = game.history({ verbose: true });
  if (!history.length) throw new Error("Aucun coup valide n'a été trouvé dans le PGN.");

  const headers = game.getHeaders();
  const startingFen = headers.SetUp === "1" && headers.FEN ? headers.FEN : undefined;
  const replay = new ChessJS.Chess(startingFen);
  const positions = [replay.fen()];
  const moves = [];
  for (const move of history) {
    moves.push({ ...move });
    replay.move({ from: move.from, to: move.to, promotion: move.promotion });
    positions.push(replay.fen());
  }
  return { game, moves, positions };
}

function classifyMove({ loss, isBest, brilliant, veryGood, theoretical, missedOpportunity }) {
  if (brilliant) return "Brillant";
  if (veryGood) return "Très bon coup";
  if (isBest) return "Meilleur";
  if (loss <= 0.15) return "Excellent";
  if (loss <= 0.35) return "Bon";
  if (theoretical && loss <= 0.6) return "Théorique";
  if (loss <= 0.6) return "Imprécision";
  if (missedOpportunity) return "Occasion manquée";
  if (loss <= 1.2) return "Erreur";
  return "Gaffe";
}

function moveTip(label, move, bestMoveSan, theoreticalOpening) {
  if (label === "Brillant") return "Un sacrifice validé par le moteur : la compensation tactique ou positionnelle maintient l'équilibre ou l'avantage.";
  if (label === "Très bon coup") return "Coup critique : il trouve une ressource difficile, souvent la seule qui sauve ou redresse la position.";
  if (label === "Théorique") return `Coup répertorié dans une ligne d'ouverture${theoreticalOpening ? ` (${theoreticalOpening})` : ""}.`;
  if (label === "Occasion manquée") return `L'adversaire vient de laisser passer une occasion. ${bestMoveSan ? `${bestMoveSan} conservait un avantage décisif.` : "Une suite plus forte permettait de prendre un avantage décisif."}`;
  if (label === "Gaffe") {
    return `Ce coup laisse échapper une grande partie de l'avantage. ${bestMoveSan ? `Le moteur recommande ${bestMoveSan} ;` : "Avant de jouer,"} cherchez les menaces adverses et les pièces en prise.`;
  }
  if (label === "Erreur") {
    return `Une option plus précise était ${bestMoveSan || "disponible"}. Vérifiez les menaces adverses et les pièces sans défense avant de jouer.`;
  }
  if (label === "Imprécision") {
    return `Le coup reste jouable, mais ${bestMoveSan ? `${bestMoveSan} conservait mieux la position.` : "une option plus forte était disponible."}`;
  }
  if (label === "Meilleur" && move.captured) return "Le moteur confirme ce coup comme le meilleur choix et vous gagnez du matériel.";
  if (label === "Meilleur" && move.san.includes("+")) return "Le moteur confirme cet échec comme le meilleur choix dans la position.";
  if (label === "Meilleur" && (move.san === "O-O" || move.san === "O-O-O")) return "Le moteur confirme ce roque comme le meilleur choix : le roi se met à l'abri et la tour s'active.";
  if (label === "Meilleur") return "Le moteur considère ce coup comme le meilleur choix dans la position.";
  if (label === "Excellent") return `Coup presque aussi bon que le meilleur : il conserve l'essentiel de la position.${bestMoveSan ? ` Le moteur préférait ${bestMoveSan}.` : ""}`;
  if (label === "Bon") return `Coup correct qui détériore peu la position, mais ${bestMoveSan ? `${bestMoveSan} était meilleur.` : "une meilleure possibilité existait."}`;
  if (move.captured) return `Après cette prise, vérifiez si la pièce peut être reprise. ${bestMoveSan ? `Le moteur préférait ${bestMoveSan}.` : ""}`.trim();
  if (move.san.includes("+")) return `L'échec force une réponse, mais ${bestMoveSan ? `${bestMoveSan} était plus précis.` : "vérifiez les cases de fuite du roi."}`;
  if (bestMoveSan) return `Le moteur préférait ${bestMoveSan}. Comparez les menaces créées et les pièces protégées dans les deux variantes.`;
  return "Coup solide. Repérez la prochaine menace adverse et vérifiez les pièces sans défense.";
}

function material(board, color) {
  return board.flat().reduce((sum, piece) => {
    if (!piece || piece.color !== color) return sum;
    return sum + PIECE_VALUES[piece.type];
  }, 0);
}

function clampLoss(loss) {
  if (!Number.isFinite(loss)) return 0;
  return Math.max(0, loss);
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function winChance(score) {
  const centipawns = clamp(score * 100, -10000, 10000);
  return 100 / (1 + Math.exp(-0.00368208 * centipawns));
}

function moveToSan(fen, uci) {
  if (!uci || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
  const game = new ChessJS.Chess(fen);
  const move = game.move({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    ...(uci[4] ? { promotion: uci[4] } : {})
  });
  return move?.san || null;
}

function materialSacrificed(fen, pv, color) {
  const position = new ChessJS.Chess(fen);
  const startingMaterial = material(position.board(), color);
  for (const move of pv.slice(0, 4)) {
    position.move({
      from: move.slice(0, 2),
      to: move.slice(2, 4),
      ...(move[4] ? { promotion: move[4] } : {})
    });
  }
  return startingMaterial - material(position.board(), color);
}
