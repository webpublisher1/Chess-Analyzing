const PIECE_NAMES = {
  p: "pion",
  n: "cavalier",
  b: "fou",
  r: "tour",
  q: "dame",
  k: "roi"
};

export function buildCoachRemark({ label, move, bestMoveSan, theoreticalOpening, loss, context }) {
  const pieceName = PIECE_NAMES[move.piece] || "pièce";
  const moveName = move.san || "ce coup";
  const pawnLoss = formatPawns(loss);
  let observation;
  let reason = "";
  let action = "";

  if (label === "Brillant") {
    observation = `« ${moveName} » est exceptionnel : le moteur reconnaît une idée tactique rare plutôt qu’un simple coup spectaculaire.`;
    reason = context.sacrifice
      ? "Le matériel est temporairement sacrifié, mais la compensation tactique ou positionnelle protège l’avantage."
      : "Ce coup offre une combinaison précise dans laquelle les menaces limitent fortement les réponses adverses.";
  } else if (label === "Très bon coup") {
    observation = `« ${moveName} » est un très bon coup décisif dans cette position.`;
    reason = "Il trouve une ressource difficile, change nettement les perspectives ou sauve une position défavorable.";
  } else if (label === "Meilleur") {
    observation = `« ${moveName} » est le meilleur coup selon Stockfish.`;
    reason = "Cette ligne optimise l’évaluation tout en tenant compte des menaces immédiates et de la sécurité du roi.";
  } else if (label === "Excellent") {
    observation = `« ${moveName} » est excellent et conserve pratiquement toute la force du meilleur coup.`;
    reason = `Le moteur estime seulement ${pawnLoss} d’écart avec sa meilleure ligne${bestMoveSan ? `, ${bestMoveSan}` : ""}.`;
  } else if (label === "Bon") {
    observation = `« ${moveName} » est un bon coup correct.`;
    reason = "Il ne met pas la position en danger, même si une possibilité légèrement plus forte existe.";
  } else if (label === "Théorique") {
    observation = `« ${moveName} » appartient à une ligne théorique connue${theoreticalOpening ? ` : ${theoreticalOpening}` : ""}.`;
    reason = "Ce coup a été identifié comme une réponse d’ouverture répertoriée.";
  } else if (label === "Imprécision") {
    observation = `« ${moveName} » est une légère imprécision.`;
    reason = `Cette suite reste jouable, mais elle abandonne environ ${pawnLoss} par rapport à la ligne la plus forte.`;
  } else if (label === "Erreur") {
    observation = `« ${moveName} » est une erreur claire.`;
    reason = `La position se détériore d’environ ${pawnLoss}, ce qui donne à l’adversaire davantage de liberté ou de matériel.`;
  } else if (label === "Occasion manquée") {
    observation = `« ${moveName} » laisse passer une erreur adverse.`;
    reason = "L’adversaire avait fourni une possibilité tactique ou une prise avantageuse que ce coup ne saisit pas.";
  } else {
    observation = `« ${moveName} » est une gaffe majeure.`;
    reason = `Cette suite fait perdre environ ${pawnLoss}, souvent du matériel ou une position défensive essentielle.`;
  }

  const positionalReasons = [];
  if (context.centre) positionalReasons.push(`le ${pieceName} occupe ou soutient une case centrale`);
  if (context.development) positionalReasons.push(`ce coup développe ${context.development}`);
  if (context.castling) positionalReasons.push("il met le roi à l’abri tout en activant la tour");
  if (context.check) positionalReasons.push("l’échec restreint les réponses disponibles");
  if (context.capture) positionalReasons.push(`la prise gagne environ ${context.capture} point${context.capture > 1 ? "s" : ""} de matériel`);
  if (context.pawnAdvance) positionalReasons.push("l’avance de pion gagne de l’espace");

  if (positionalReasons.length) {
    reason += ` Sur le plan positionnel, ${joinFrench(positionalReasons)}.`;
  }

  if (context.threat) {
    reason += ` La position crée aussi cette menace : ${context.threat}.`;
  }

  if (label === "Meilleur" || label === "Excellent" || label === "Très bon coup" || label === "Brillant") {
    action = bestMoveSan
      ? `Continuez la partie avec cette idée : cherchez à conserver ${bestMoveSan} comme ligne directrice.`
      : "Conservez l’activité de vos pièces et surveillez la prochaine menace adverse.";
  } else if (label === "Théorique") {
    action = "Vous pouvez suivre la théorie, puis vérifiez les sorties tactiques naturelles de votre adversaire.";
  } else if (label === "Occasion manquée") {
    action = bestMoveSan
      ? `Avant le prochain coup, vérifiez ${bestMoveSan} et toutes les captures, échecs et menaces directes.`
      : "Avant de jouer, examinez les captures gagnantes et les échecs disponibles.";
  } else if (bestMoveSan) {
    action = `À partir de cette position, privilégiez ${bestMoveSan}. Comparez ses menaces avec celles créées par « ${moveName} ».`;
  } else {
    action = "Repérez les pièces attaquées, les lignes ouvertes et les cases où votre roi reste exposé.";
  }

  if (context.kingSafety) reason += ` ${context.kingSafety}`;
  return `${observation} ${reason} ${action}`.replace(/\s+/g, " ").trim();
}

function formatPawns(value) {
  if (!Number.isFinite(value) || value <= 0.05) return "moins de 0,1 pion";
  return `${value.toFixed(value >= 10 ? 0 : 1).replace(".", ",")} pion${value >= 1.95 ? "s" : ""}`;
}

function joinFrench(items) {
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} et ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, et ${items.at(-1)}`;
}
