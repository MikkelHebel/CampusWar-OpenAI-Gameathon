"use strict";

const mapCanvas = $("#board");
const context = mapCanvas.getContext("2d");
const cellSize = 30;
const game = {
  world: null, players: new Map(), source: null, cursor: null,
  fetching: false, sending: false, sequence: 0, clockOffset: 0
};

function drawStandings(world) {
  const leaders = world.players.filter(player => player.team === player.seat)
    .sort((left, right) => right.territory - left.territory || left.name.localeCompare(right.name));
  const self = game.players.get(world.seat);
  const humans = world.players.filter(player => !player.bot).length;
  $("#battle-population").textContent = humans + (humans === 1 ? " player" : " players") +
    " · " + (world.players.length - humans) + " bots";
  $("#battle-scores").replaceChildren(...leaders.map(player => {
    const row = element("div", "", "battle-score");
    row.style.setProperty("--seat-color", player.color);
    const label = (player.clan ?? player.name) + (player.team === self?.team ? " (you)" : player.bot ? " (bot)" : "");
    row.append(element("span", label), element("strong", String(player.territory)));
    return row;
  }));
}

function updateWorld(world) {
  if (game.world && world.revision < game.world.revision) return;
  const previouslyHadLand = game.world?.hasLand;
  game.world = world;
  game.clockOffset = world.now - Date.now();
  game.players = new Map(world.players.map(player => [player.seat, player]));
  if (game.source !== null && world.board[game.source]?.[0] !== world.seat) game.source = null;
  if (game.cursor === null || (!previouslyHadLand && world.hasLand)) {
    game.cursor = world.board.findIndex(tile => tile && (!world.seat || tile[0] === world.seat));
  }
  const join = $("#join-battle");
  join.hidden = world.hasLand;
  join.disabled = game.sending;
  join.textContent = world.seat ? "Respawn" : "Join battle";
  const status = world.hasLand ? "North America · You’re in the battle" :
    world.seat ? "North America · Your territory was captured" : "North America · Enter anytime";
  if ($("#battle-status").textContent !== status) $("#battle-status").textContent = status;
  $("#score-status").hidden = false;
  $("#battle-clock").textContent = countdown(world.nextScoreAt - world.now);
  drawStandings(world);
  renderBoard();
}

async function readWorld() {
  if (state.view !== "battle" || document.hidden || game.fetching || game.sending) return;
  game.fetching = true;
  const sequence = game.sequence;
  try {
    const world = await requestJson("/api/world");
    if (sequence === game.sequence) updateWorld(world);
  } catch (error) {
    if (sequence === game.sequence) $("#battle-status").textContent = error.message;
  } finally {
    game.fetching = false;
  }
}

async function sendMove(body) {
  if (game.sending || !game.world) return;
  game.sending = true;
  game.sequence++;
  $("#join-battle").disabled = true;
  $("#battle-action").textContent = "";
  try {
    updateWorld(await requestJson("/api/world", body));
    if (body.action === "join") mapCanvas.focus({ preventScroll: true });
  } catch (error) {
    $("#battle-action").textContent = error.message;
  } finally {
    game.sending = false;
    $("#join-battle").disabled = false;
  }
}

function renderBoard() {
  const world = game.world;
  if (!world) return;
  const width = world.width * cellSize;
  const height = world.height * cellSize;
  if (mapCanvas.width !== width || mapCanvas.height !== height) {
    mapCanvas.width = width;
    mapCanvas.height = height;
  }
  const self = game.players.get(world.seat);
  const inks = new Map(world.players.map(player => [player.seat, contrastingInk(player.color)]));
  context.fillStyle = "#102333";
  context.fillRect(0, 0, width, height);
  context.font = "700 12px system-ui";
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const [index, tile] of world.board.entries()) {
    if (!tile) continue;
    const [owner, troops, fort] = tile;
    const player = game.players.get(owner);
    const x = index % world.width * cellSize;
    const y = Math.floor(index / world.width) * cellSize;
    context.fillStyle = player?.color ?? ((index + Math.floor(index / world.width)) % 2 ? "#3b5350" : "#445c56");
    context.fillRect(x + 0.6, y + 0.6, cellSize - 1.2, cellSize - 1.2);
    if (player) {
      context.fillStyle = inks.get(owner);
      context.fillText(String(troops), x + cellSize / 2, y + cellSize / 2 + (fort ? 2 : 0));
      if (fort) context.fillRect(x + 10, y + 3, 10, 3);
      if (player.team === self?.team) context.fillRect(x + 3, y + cellSize - 5, owner === world.seat ? 8 : 3, 2);
    }
    if (index === game.source || index === game.cursor) {
      context.strokeStyle = index === game.source ? "#fff6b0" : "#ffffff";
      context.lineWidth = index === game.source ? 3 : 1.5;
      context.strokeRect(x + 2, y + 2, cellSize - 4, cellSize - 4);
    }
  }

  const tile = world.board[game.cursor];
  const owner = tile && game.players.get(tile[0]);
  const label = !tile ? "Water" : !owner ? "Unclaimed territory" :
    (tile[0] === world.seat ? "Your territory" : owner.team === self?.team ? "Allied territory" : owner.name) +
    " · " + tile[1] + " troops" + (tile[2] ? " · fort" : "");
  const announcement = label + (game.source === game.cursor && game.source !== null ? " · selected" : "");
  if ($("#tile-status").textContent !== announcement) $("#tile-status").textContent = announcement;
  const source = world.board[game.source];
  $("#build-fort").disabled = !world.hasLand || source?.[0] !== world.seat || source[1] < 10 || Boolean(source[2]);
}

function chooseTile(index) {
  const world = game.world;
  if (!world || index < 0) return;
  game.cursor = index;
  const tile = world.board[index];
  if (tile && world.hasLand) {
    if (tile[0] === world.seat) {
      game.source = index;
      $("#battle-action").textContent = "";
    } else if (game.source !== null) {
      sendMove({ action: "move", source: game.source, target: index });
    } else {
      $("#battle-action").textContent = "Select one of your tiles first.";
    }
  }
  renderBoard();
}

mapCanvas.addEventListener("click", (event) => {
  const world = game.world;
  if (!world) return;
  const bounds = mapCanvas.getBoundingClientRect();
  const x = Math.max(0, Math.min(world.width - 1, Math.floor((event.clientX - bounds.left) * world.width / bounds.width)));
  const y = Math.max(0, Math.min(world.height - 1, Math.floor((event.clientY - bounds.top) * world.height / bounds.height)));
  chooseTile(y * world.width + x);
});

mapCanvas.addEventListener("keydown", (event) => {
  const world = game.world;
  if (!world) return;
  const direction = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
  if (direction) {
    event.preventDefault();
    const x = Math.min(world.width - 1, Math.max(0, game.cursor % world.width + direction[0]));
    const y = Math.min(world.height - 1, Math.max(0, Math.floor(game.cursor / world.width) + direction[1]));
    game.cursor = y * world.width + x;
    renderBoard();
  } else if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    chooseTile(game.cursor);
  }
});

$("#join-battle").addEventListener("click", () => sendMove({ action: "join" }));
$("#build-fort").addEventListener("click", () => sendMove({ action: "fort", target: game.source }));
window.addEventListener("hashchange", readWorld);
document.addEventListener("visibilitychange", readWorld);
setInterval(readWorld, 1300);
setInterval(() => {
  if (game.world && state.view === "battle") {
    $("#battle-clock").textContent = countdown(game.world.nextScoreAt - (Date.now() + game.clockOffset));
  }
}, 1000);
readWorld();
