const ENGINE_URL = new URL("../engine/stockfish-19-lite-single.js", import.meta.url);

export class StockfishClient {
  constructor() {
    this.worker = null;
    this.readyPromise = null;
    this.pending = null;
    this.cancelled = false;
  }

  async init() {
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise((resolve, reject) => {
      try {
        this.worker = new Worker(ENGINE_URL);
      } catch (error) {
        reject(error);
        return;
      }

      const onMessage = (event) => {
        const line = String(event.data);
        if (line === "uciok") {
          this.worker.postMessage("setoption name MultiPV value 2");
          this.worker.postMessage("isready");
        } else if (line === "readyok") {
          this.worker.removeEventListener("message", onMessage);
          resolve();
        }
      };

      this.worker.addEventListener("message", onMessage);
      this.worker.addEventListener("error", (event) => {
        const error = new Error(event.message || "Le moteur Stockfish n'a pas pu démarrer.");
        if (this.pending) {
          this.pending.reject(error);
          this.pending = null;
        }
        reject(error);
      }, { once: true });

      this.worker.postMessage("uci");
    });

    return this.readyPromise;
  }

  async analyze(fen, depth = 11) {
    await this.init();
    if (this.pending) throw new Error("Une analyse Stockfish est déjà en cours.");
    this.cancelled = false;

    return new Promise((resolve, reject) => {
      const variations = new Map();
      this.pending = { resolve, reject, variations };

      const onMessage = (event) => {
        const line = String(event.data);
        const depthMatch = line.match(/^info depth (\d+)/);
        const scoreMatch = line.match(/\bscore (cp|mate) (-?\d+)/);
        if (depthMatch && scoreMatch) {
          const currentDepth = Number(depthMatch[1]);
          const multipv = Number(line.match(/\bmultipv (\d+)/)?.[1] || 1);
          const pv = line.match(/\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]?\s*)+)/)?.[1]
            ?.trim().split(/\s+/) || [];
          const previous = variations.get(multipv);
          if (!previous || currentDepth >= previous.depth) {
            variations.set(multipv, {
              depth: currentDepth,
              type: scoreMatch[1],
              score: Number(scoreMatch[2]),
              pv
            });
          }
        }

        if (line.startsWith("bestmove ")) {
          this.worker.removeEventListener("message", onMessage);
          const pending = this.pending;
          this.pending = null;
          if (this.cancelled) {
            pending.reject(new DOMException("Analyse annulée.", "AbortError"));
            return;
          }

          const ranked = [...variations.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([, item]) => item);
          const best = ranked[0];
          if (!best) {
            pending.reject(new Error("Stockfish n'a renvoyé aucune évaluation."));
            return;
          }

          pending.resolve({
            score: scoreToWhite(best, fen),
            bestMove: line.split(/\s+/)[1],
            alternatives: ranked.slice(1).map((item) => ({
              score: scoreToWhite(item, fen),
              move: item.pv[0] || null
            })),
            pv: best.pv,
            depth: best.depth
          });
        }
      };

      this.worker.addEventListener("message", onMessage);
      this.worker.postMessage(`position fen ${fen}`);
      this.worker.postMessage(`go depth ${depth}`);
    });
  }

  cancel() {
    if (this.pending && this.worker) {
      this.cancelled = true;
      this.worker.postMessage("stop");
    }
  }

  terminate() {
    this.cancel();
    this.worker?.terminate();
    this.worker = null;
    this.readyPromise = null;
  }
}

function scoreToWhite(result, fen) {
  let score = result.type === "mate"
    ? (result.score > 0 ? 10000 - result.score : -10000 - result.score)
    : result.score / 100;
  if (fen.split(" ")[1] === "b") score *= -1;
  return score;
}
