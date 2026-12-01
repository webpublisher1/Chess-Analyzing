import { StockfishClient } from "./stockfish-client.js";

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
        const isBest = bestMove === `${move.from}${move.to}${move.promotion || ""}`;
        const gap = before.alternatives.length
          ? Math.abs(before.score - before.alternatives[0].score)
          : 0;
        const sacrificed = materialSacrificed(positions[index], before.pv, color);
        const brilliant = isBest && loss <= 0.15 && after.score * sign >= 0.5
          && sacrificed >= 2.5 && gap >= 0.8;
        const label = classifyMove(loss, isBest, brilliant);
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
          bestMove,
          isBest,
          label,
          tip: moveTip(label, move, isBest, before, sign)
        };
        this.onMove(item);
        return item;
      });

      this.assertNotCancelled();
      const result = {
        headers,
        moves: annotated,
        positions,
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

function classifyMove(loss, isBest, brilliant) {
  if (brilliant) return "Brillant";
  if (isBest && loss <= 0.1) return "Meilleur coup";
  if (loss <= 0.1) return "Excellent";
  if (loss <= 0.3) return "Très bon";
  if (loss <= 0.6) return "Imprécision";
  if (loss <= 1.2) return "Erreur";
  return "Gaffe";
}

function moveTip(label, move, isBest, before, sign) {
  if (label === "Brillant") return "Un coup précis qui accepte un sacrifice matériel pour conserver un avantage.";
  if (label === "Gaffe") return "Ce coup laisse échapper une grande partie de l'avantage. Cherchez les menaces adverses avant de jouer.";
  if (label === "Erreur") return "Une alternative plus précise existait. Prenez un instant pour vérifier les pièces non protégées.";
  if (label === "Imprécision") return "Le coup reste jouable, mais une option plus forte était disponible.";
  if (isBest && move.captured) return "Meilleur coup : vous gagnez du matériel tout en conservant la meilleure évaluation.";
  if (isBest && move.san.includes("+")) return "Meilleur coup : l'échec est le choix le plus précis dans cette position.";
  if (isBest) return "Le moteur confirme ce coup comme le meilleur choix de la position.";
  if (before.alternatives[0] && (before.score - before.alternatives[0].score) * sign > 0.8) {
    return `Le moteur préférait ${before.bestMove || "un autre coup"} : cette option maintenait une position plus prometteuse.`;
  }
  return "Coup solide. Continuez à surveiller les menaces et les pièces sans défense.";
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
