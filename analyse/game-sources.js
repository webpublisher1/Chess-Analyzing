const CHESS_COM_API = "https://api.chess.com/pub";
const LICHESS_API = "https://lichess.org/api";

async function fetchJson(url) {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) {
    throw new Error(`La plateforme a répondu avec le code ${response.status}.`);
  }
  return response.json();
}

export async function findRecentGames(platform, username) {
  const handle = username.trim();
  if (!handle) throw new Error("Saisissez un pseudo pour rechercher des parties.");

  if (platform === "lichess") {
    const url = `${LICHESS_API}/games/user/${encodeURIComponent(handle)}?max=10&moves=true`;
    const response = await fetch(url, { headers: { Accept: "application/x-chess-pgn" } });
    if (response.status === 404) throw new Error("Pseudo Lichess introuvable.");
    if (!response.ok) throw new Error(`Lichess a répondu avec le code ${response.status}.`);
    const pgn = await response.text();
    return splitPgn(pgn).map((game, index) => ({
      id: `lichess-${index}`,
      pgn: game,
      label: describePgn(game, index)
    }));
  }

  const archives = await fetchJson(`${CHESS_COM_API}/player/${encodeURIComponent(handle.toLowerCase())}/games/archives`);
  const archiveUrls = (archives.archives || []).slice(-3).reverse();
  if (archiveUrls.length === 0) throw new Error("Aucune archive publique trouvée pour ce pseudo Chess.com.");

  const games = [];
  for (const archiveUrl of archiveUrls) {
    const archive = await fetchJson(archiveUrl);
    for (const game of (archive.games || []).slice().reverse()) {
      if (!game.pgn) continue;
      games.push({
        id: game.url || `${games.length}`,
        pgn: game.pgn,
        label: describeChessComGame(game)
      });
      if (games.length === 10) return games;
    }
  }
  return games;
}

function splitPgn(text) {
  return text.trim().split(/(?=^\[Event\s)/m).map((item) => item.trim()).filter(Boolean);
}

function getTag(pgn, tag) {
  return pgn.match(new RegExp(`^\\[${tag}\\s+"(.*?)"\\]`, "m"))?.[1] || "";
}

function describePgn(pgn, index) {
  const white = getTag(pgn, "White") || "Blancs";
  const black = getTag(pgn, "Black") || "Noirs";
  const date = getTag(pgn, "Date");
  const result = getTag(pgn, "Result");
  return `${date && !date.includes("????") ? `${date} · ` : ""}${white} – ${black}${result && result !== "*" ? ` · ${result}` : ""}${index === 0 ? " · récente" : ""}`;
}

function describeChessComGame(game) {
  const white = game.white?.username || "Blancs";
  const black = game.black?.username || "Noirs";
  const date = game.end_time ? new Date(game.end_time * 1000).toLocaleDateString("fr-FR") : "";
  const result = game.white?.result === "win" ? "1-0" : game.black?.result === "win" ? "0-1" : "½-½";
  return `${date ? `${date} · ` : ""}${white} – ${black} · ${result}`;
}
