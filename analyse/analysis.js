import { StockfishClient } from "./stockfish-client.js";
import { getTheoreticalOpening } from "./opening-book.js";
import { buildCoachRemark } from "./coach.js";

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
        const moveContext = describeMoveContext(
          positions[index],
          positions[index + 1],
          move,
          color
        );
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
          moveContext,
          tip: buildCoachRemark({
            label,
            move,
            bestMoveSan,
            theoreticalOpening,
            loss,
            context: moveContext
          })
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

function formatPawns(value) {
  if (!Number.isFinite(value) || value <= 0.05) return "moins de 0,1 pion";
  return `${value.toFixed(value >= 10 ? 0 : 1).replace(".", ",")} pion${value >= 1.95 ? "s" : ""}`;
}

function describeMoveContext(beforeFen, afterFen, move, color) {
  const before = new ChessJS.Chess(beforeFen);
  const after = new ChessJS.Chess(afterFen);
  const centralSquares = new Set(["d4", "e4", "d5", "e5", "c4", "f4", "c5", "f5"]);
  const centre = centralSquares.has(move.to);
  const movedPiece = after.get(move.to);
  const developmentNames = { n: "le cavalier", b: "le fou", r: "la tour", q: "la dame" };
  let development = null;
  if (movedPiece && developmentNames[movedPiece.type]) {
    const originalRank = color === "w" ? "1" : "8";
    const rank = move.from[1];
    if (rank === originalRank) development = developmentNames[movedPiece.type];
  }

  const castling = move.san === "O-O" || move.san === "O-O-O";
  const check = move.san.includes("+") || move.san.includes("#");
  const capture = move.captured ? PIECE_VALUES[move.captured] || 0 : 0;
  const pawnAdvance = movedPiece?.type === "p" && move.to[1] !== move.from[1];
  const sacrifice = !move.captured && PIECE_VALUES[movedPiece?.type] >= 3
    && centralSquares.has(move.to);

  let kingSafety = null;
  if (castling) {
    kingSafety = "Le roi est maintenant à l'abri derrière ses pions et la tour participe à l'échange.";
  } else {
    const kingSquare = findKingSquare(after.board(), color);
    if (kingSquare && (kingSquare[1] === "1" || kingSquare[1] === "8")) {
      kingSafety = "Le roi reste placé derrière sa structure de pions.";
    }
  }

  let threat = null;
  try {
    if (typeof after.isCheckmate === "function" && after.isCheckmate()) {
      threat = "la position est maintenant mat";
    } else if (typeof after.isCheck === "function" && after.isCheck()) {
      threat = "le roi adverse est obligé de répondre à cet échec";
    }
  } catch {
    threat = null;
  }

  return {
    centre,
    development,
    castling,
    check,
    capture,
    pawnAdvance,
    sacrifice,
    kingSafety,
    threat
  };
}

function findKingSquare(board, color) {
  for (let row = 0; row < board.length; row += 1) {
    for (let column = 0; column < board[row].length; column += 1) {
      const piece = board[row][column];
      if (piece?.type === "k" && piece.color === color) {
        return `${String.fromCharCode(97 + column)}${8 - row}`;
      }
    }
  }
  return null;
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
