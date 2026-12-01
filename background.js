
const ANALYZER_URL = "https://webpublisher1.github.io/Chess-Analyzing/analyse/";

chrome.action.onClicked.addListener((activeTab) => {
  const activeUrl = getUrl(activeTab.url);
  chrome.storage.local.get(
    ["lichessUsername", "chesscomUsername", "defaultPlatform"],
    (settings) => {
      const platform = getPlatform(activeUrl) || settings.defaultPlatform || "lichess";
      const username = platform === "chesscom"
        ? settings.chesscomUsername
        : settings.lichessUsername;
      const parameters = new URLSearchParams({
        source: "extension",
        platform
      });

      if (username && username.trim()) {
        parameters.set("username", username.trim());
      }

      chrome.tabs.create({
        url: `${ANALYZER_URL}#${parameters.toString()}`
      });
    }
  );
});

function getUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function getPlatform(url) {
  if (!url) return null;
  if (url.hostname === "lichess.org" || url.hostname.endsWith(".lichess.org")) {
    return "lichess";
  }
  if (url.hostname === "chess.com" || url.hostname.endsWith(".chess.com")) {
    return "chesscom";
  }
  return null;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== "GET_LICHESS_PGN") {
    return;
  }

  async function getPgn() {
    const gameId = message.gameId;

    if (!/^[a-zA-Z0-9]{8}$/.test(gameId)) {
      throw new Error("Identifiant de partie Lichess invalide.");
    }

    const url =
      "https://lichess.org/game/export/" +
      encodeURIComponent(gameId);

    const response = await fetch(url, {
      headers: {
        "Accept": "application/x-chess-pgn"
      }
    });

    if (!response.ok) {
      throw new Error(
        "Lichess a répondu avec le code " + response.status
      );
    }

    return await response.text();
  }

  getPgn()
    .then(pgn => sendResponse({ ok: true, pgn }))
    .catch(error => {
      sendResponse({
        ok: false,
        error: error.message
      });
    });

  return true;
});