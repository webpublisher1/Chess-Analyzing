const form = document.querySelector("#settings-form");
const status = document.querySelector("#status");

chrome.storage.local.get(
  ["defaultPlatform", "lichessUsername", "chesscomUsername"],
  (settings) => {
    document.querySelector("#default-platform").value = settings.defaultPlatform || "lichess";
    document.querySelector("#lichess-username").value = settings.lichessUsername || "";
    document.querySelector("#chesscom-username").value = settings.chesscomUsername || "";
  }
);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  chrome.storage.local.set({
    defaultPlatform: document.querySelector("#default-platform").value,
    lichessUsername: document.querySelector("#lichess-username").value.trim(),
    chesscomUsername: document.querySelector("#chesscom-username").value.trim()
  }, () => {
    status.textContent = "Préférences enregistrées sur cet appareil.";
  });
});
