
class ChessEngine {
  constructor() {
    this.worker = null;
    this.ready = false;
    this.listeners = [];
    this.blobUrl = null;
  }

  init() {
    return new Promise((resolve, reject) => {
      try {
        const engineURL = chrome.runtime.getURL(
          "engine/stockfish-19-lite-single.js"
        );

        const wasmURL = chrome.runtime.getURL(
          "engine/stockfish-19-lite-single.wasm"
        );

        // Le script intermédiaire charge Stockfish.
        const bootstrap = `
          importScripts(${JSON.stringify(engineURL)});
        `;

        const blob = new Blob(
          [bootstrap],
          { type: "application/javascript" }
        );

        // On transmet à Stockfish le chemin exact du WASM.
        this.blobUrl =
          URL.createObjectURL(blob) +
          "#" + encodeURIComponent(wasmURL);

        this.worker = new Worker(this.blobUrl);

        this.worker.onmessage = (event) => {
          const line = String(event.data);

          console.log("[Stockfish]", line);

          if (line === "uciok") {
            this.send("isready");
          }

          if (line === "readyok") {
            this.ready = true;
            resolve();
          }

          this.listeners.forEach(callback => callback(line));
        };

        this.worker.onerror = (error) => {
          console.error("Erreur Stockfish :", error);
          reject(error);
        };

        this.send("uci");

      } catch (error) {
        reject(error);
      }
    });
  }

  send(command) {
    if (!this.worker) {
      throw new Error("Stockfish n'est pas initialisé.");
    }

    this.worker.postMessage(command);
  }


  analyze(fen, depth = 12) {
    if (!this.ready) {
      throw new Error("Stockfish n'est pas prêt.");
    }

    return new Promise((resolve, reject) => {
      let bestMove = null;
      let evaluation = null;
      let evaluationType = null;

      const listener = (line) => {
        if (line.startsWith("info ") && line.includes(" score ")) {
          const cp = line.match(/score cp (-?\d+)/);
          const mate = line.match(/score mate (-?\d+)/);

          if (cp) {
            evaluation = parseInt(cp[1], 10) / 100;
            evaluationType = "cp";
          } else if (mate) {
            evaluation = parseInt(mate[1], 10);
            evaluationType = "mate";
          }
        }

        if (line.startsWith("bestmove ")) {
          bestMove = line.split(" ")[1];

          this.listeners = this.listeners.filter(
            callback => callback !== listener
          );

          resolve({
            bestMove,
            evaluation,
            evaluationType
          });
        }
      };

      this.listeners.push(listener);

      this.send("position fen " + fen);
      this.send("go depth " + depth);
    });
  }

  stop() {
    this.send("stop");
  }

  terminate() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
      this.ready = false;
    }

    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl.split("#")[0]);
      this.blobUrl = null;
    }
  }
}

globalThis.ChessEngine = ChessEngine;
