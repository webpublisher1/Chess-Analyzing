const OPENING_LINES = [
  { name: "Partie espagnole", moves: ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6"] },
  { name: "Partie italienne", moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3", "Nf6"] },
  { name: "Partie écossaise", moves: ["e4", "e5", "Nf3", "Nc6", "d4", "exd4", "Nxd4"] },
  { name: "Partie viennoise", moves: ["e4", "e5", "Nc3", "Nf6", "f4"] },
  { name: "Gambit du roi", moves: ["e4", "e5", "f4", "exf4", "Nf3"] },
  { name: "Défense sicilienne", moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4"] },
  { name: "Défense sicilienne", moves: ["e4", "c5", "Nf3", "Nc6", "d4", "cxd4", "Nxd4"] },
  { name: "Défense française", moves: ["e4", "e6", "d4", "d5", "Nc3", "Bb4"] },
  { name: "Défense Caro-Kann", moves: ["e4", "c6", "d4", "d5", "Nc3", "dxe4"] },
  { name: "Défense scandinave", moves: ["e4", "d5", "exd5", "Qxd5", "Nc3"] },
  { name: "Défense Pirc", moves: ["e4", "d6", "d4", "Nf6", "Nc3", "g6"] },
  { name: "Défense Alekhine", moves: ["e4", "Nf6", "e5", "Nd5", "d4", "d6"] },
  { name: "Gambit dame", moves: ["d4", "d5", "c4", "e6", "Nc3", "Nf6"] },
  { name: "Défense slave", moves: ["d4", "d5", "c4", "c6", "Nf3", "Nf6"] },
  { name: "Défense indienne du roi", moves: ["d4", "Nf6", "c4", "g6", "Nc3", "Bg7", "e4", "d6"] },
  { name: "Défense Grünfeld", moves: ["d4", "Nf6", "c4", "g6", "Nc3", "d5"] },
  { name: "Défense nimzo-indienne", moves: ["d4", "Nf6", "c4", "e6", "Nc3", "Bb4"] },
  { name: "Défense indienne de la dame", moves: ["d4", "Nf6", "c4", "e6", "Nf3", "b6"] },
  { name: "Ouverture anglaise", moves: ["c4", "e5", "Nc3", "Nf6", "g3"] },
  { name: "Ouverture Réti", moves: ["Nf3", "d5", "c4", "e6"] },
  { name: "Système de Londres", moves: ["d4", "d5", "Nf3", "Nf6", "Bf4"] },
  { name: "Défense hollandaise", moves: ["d4", "f5", "g3", "Nf6"] },
  { name: "Ouverture Bird", moves: ["f4", "d5", "Nf3", "Nf6"] }
];

export function getTheoreticalOpening(moves, index) {
  const playedMoves = moves.slice(0, index + 1).map((move) => move.san);
  if (!playedMoves.length) return null;

  const matchingLines = OPENING_LINES.filter((opening) =>
    playedMoves.length <= opening.moves.length
      && playedMoves.every((move, moveIndex) => move === opening.moves[moveIndex])
  );
  if (!matchingLines.length) return null;

  const names = new Set(matchingLines.map((opening) => opening.name));
  return names.size === 1 ? matchingLines[0].name : "Théorie d'ouverture";
}
