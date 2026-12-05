const tutorialToggle = document.querySelector("#tutorial-toggle");
const tutorialPanel = document.querySelector("#battle-tutorial");
const tutorialStep = document.querySelector("#tutorial-step");
const tutorialInstruction = document.querySelector("#tutorial-instruction");
const tutorialProgress = { captured: false, built: false };

const welcomeDialog = document.querySelector("#welcome");

function setTutorial(open) {
  tutorialPanel.hidden = !open;
  tutorialToggle.setAttribute("aria-expanded", String(open));
  if (open && location.hash === "#clans") {
    location.hash = "battle";
    updateView();
  }
  if (game.world) renderBoard();
  if (open) tutorialStep.focus();
}

tutorialToggle.addEventListener("click", () => setTutorial(tutorialPanel.hidden || state.view === "clan"));
window.addEventListener("hashchange", () => {
  if (location.hash === "#clans") setTutorial(false);
});
document.querySelector("#welcome-tutorial").addEventListener("click", () => {
  welcomeDialog.close();
  setTutorial(true);
});
document.querySelector("#welcome-guest").addEventListener("click", () => {
  welcomeDialog.close();
  if (game.world.hasLand) mapCanvas.focus();
  else sendMove({ action: "join" });
});
welcomeDialog.showModal();

function recordTutorialAction(body) {
  if (tutorialPanel.hidden) return;
  if (body.action === "join") {
    tutorialProgress.captured = false;
    tutorialProgress.built = false;
  }
  if (body.action === "move" && game.world.board[body.target]?.[0] === game.world.seat) {
    tutorialProgress.captured = true;
  }
  if (body.action === "fort") tutorialProgress.built = true;
  renderBoard();
}

function suggestedTarget(world, game, source) {
  const origin = world.board[source];
  if (!origin || origin[1] < 3) return null;
  const strength = Math.floor(origin[1] / 2);
  const team = game.players.get(world.seat).team;
  const queue = [source];
  const seen = new Set(queue);
  let weakerEnemy = null;
  for (const cell of queue) {
    const x = cell % world.width;
    for (const index of [x > 0 ? cell - 1 : -1, x < world.width - 1 ? cell + 1 : -1,
      cell - world.width, cell + world.width]) {
      const tile = world.board[index];
      if (!tile || seen.has(index)) continue;
      seen.add(index);
      const [owner, troops, fort] = tile;
      if (owner === 0 && strength > troops) return index;
      if (game.players.get(owner)?.team === team) queue.push(index);
      else if (strength > troops + fort * 4) weakerEnemy ??= index;
    }
  }
  return weakerEnemy;
}

function updateTutorial(world, game) {
  if (tutorialPanel.hidden) return null;
  let step;
  let text;
  let hint = null;
  const ownTiles = world.board.map((tile, index) => ({ tile, index }))
    .filter(({ tile }) => tile?.[0] === world.seat && world.seat > 0)
    .sort((left, right) => right.tile[1] - left.tile[1]);
  if (!world.hasLand) {
    step = "1 of 4 · Join";
    text = "Choose Join battle to claim your starting tiles. You can play as a guest.";
  } else if (tutorialProgress.captured && tutorialProgress.built) {
    step = "Walkthrough complete";
    text = "Keep expanding through connected allied land. Every ten minutes, the leading active clan can earn a win.";
  } else if (tutorialProgress.captured) {
    step = "4 of 4 · Build a fort";
    const fortTile = ownTiles.find(({ tile }) => tile[1] >= 10 && !tile[2]);
    hint = fortTile?.index ?? null;
    text = fortTile
      ? "Select an owned tile with at least 10 troops, then choose Build fort. A fort costs 10 troops."
      : "Forts cost 10 troops. Wait for reinforcements by running the bots, then select an owned tile with at least 10 troops and choose Build fort.";
  } else if (game.source === null) {
    step = "2 of 4 · Select your territory";
    hint = ownTiles.find(({ index }) => suggestedTarget(world, game, index) !== null)?.index ?? ownTiles[0]?.index ?? null;
    text = "Pick one of your underlined tiles. The dashed outline marks a strong starting tile.";
  } else {
    step = "3 of 4 · Capture a tile";
    hint = suggestedTarget(world, game, game.source);
    text = hint !== null
      ? "Pick the outlined target to send half your troops. You can reach it through connected allied land."
      : "Send half your troops to a tile along your connected front. If this tile has no winning target, select one with more troops.";
  }
  if (tutorialStep.textContent !== step) tutorialStep.textContent = step;
  if (tutorialInstruction.textContent !== text) tutorialInstruction.textContent = text;
  return hint;
}
