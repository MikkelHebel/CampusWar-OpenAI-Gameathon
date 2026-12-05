"use strict";

const originalDirections = [
  { id: "voxel", title: "Voxel Commons", description: "Floating cliffs, warm foliage and original bear and goose landmarks inspired by the Gameathon artwork.",
    colors: ["#f9d56b", "#e9828a", "#8cc5f5", "#d9a9e1", "#9fddd0"], edge: "#24362b", alpha: .76 },
  { id: "pixel", title: "Pocket Pixel", description: "A low-resolution board with stacked 2D fort sprites and a restrained handheld palette.",
    colors: ["#e4d780", "#ef9680", "#8ebce3", "#c3a2d7", "#8fd3b7"], edge: "#222c3e", alpha: .84 },
  { id: "paper", title: "Cut-Paper Coast", description: "Layered cardstock coastlines, pale seas and colored counters with printed ownership edges.",
    colors: ["#e5bd59", "#dc9282", "#81b4bc", "#baabd1", "#9cb487"], edge: "#5e5445", alpha: .83 },
  { id: "signal", title: "Signal Grid", description: "A dark command board with illuminated borders and a quiet radar grid behind the action.",
    colors: ["#e0ed9a", "#ff99ae", "#9bd4ff", "#dbc3f8", "#90e3cd"], edge: "#101b26", alpha: .46 },
  { id: "atlas", title: "Territory Atlas", description: "An OpenFront-inspired overhead map with contiguous color fills, a crisp coastline and compact numbers.",
    colors: ["#e8c96c", "#df9285", "#8abae2", "#c6addd", "#8ecabb"], edge: "#344346", alpha: .9 }
];

const voxelDirections = [
  { id: "sunlit", title: "Sunlit Quad", description: "Warm grass, redwoods and a campus bell tower. The closest continuation of the original Voxel Commons.",
    colors: ["#f5cb61", "#e17f86", "#7baeea", "#cba0dc", "#84d6cb"], edge: "#2d4632", alpha: .78 },
  { id: "cascade", title: "Cascade Coast", description: "A deep floating continent with cascading water, mist and exposed rock along the coasts.",
    colors: ["#f3ca72", "#f2969b", "#86b9f2", "#dcb3eb", "#92ddc1"], edge: "#2b494e", alpha: .78 },
  { id: "lantern", title: "Lantern League", description: "A night match with amber lanterns, purple cliffs and bright territory colors against the dark board.",
    colors: ["#f7cd7c", "#e9819b", "#82bdf5", "#c5a4f2", "#8cdec6"], edge: "#38334d", alpha: .77 },
  { id: "frost", title: "Frostline Frontier", description: "Snowy northern forests, sea ice and exposed blue rock, with darker faction colors on the pale board.",
    colors: ["#dbac4c", "#d7798a", "#6597cc", "#a383c7", "#59ae95"], edge: "#3e5768", alpha: .87 },
  { id: "toybox", title: "Brickwork Rally", description: "A tabletop map built from studded blocks, with stepped cliffs and chunky mascot pieces.",
    colors: ["#f9c855", "#ec7b81", "#79b1f1", "#cc9fe2", "#83d9ba"], edge: "#504345", alpha: .84 }
];

const continental = window.continentalMap;
const directions = continental ? voxelDirections : originalDirections;
const { boardWidth, boardHeight } = rules;
const $ = (id) => document.getElementById(id);
const board = $("board");
const ctx = board.getContext("2d");
const boardScroll = board.parentElement;
const map = rules.gameMaps["north-america"];
const entries = [{ user_id: "local", display_name: "You", clan_id: null, clan_name: null }];

let theme = directions[0];
let state, cursor, source, crowded, running, startedAt, elapsed, message;
let hitRegions = [];
let showLandmarks = Boolean(continental);
const images = new Map();

for (const [index, direction] of directions.entries()) {
  const preview = new Image();
  const artwork = "art/" + direction.id + (continental ? ".webp" : ".png");
  preview.src = artwork;
  preview.addEventListener("load", () => {
    if (state && theme === direction) render();
  });
  images.set(direction.id, preview);

  const card = document.createElement("a");
  card.className = "card";
  card.href = "#sandbox";
  card.innerHTML = `<img src="${artwork}" alt="" class="${direction.id === "pixel" ? "pixelated" : ""}">
    <div class="card-copy"><strong class="card-title">${direction.title}</strong><p>${direction.description}</p></div>`;
  card.addEventListener("click", () => setTheme(direction));
  $("cards").append(card);

  const button = document.createElement("button");
  button.type = "button";
  button.textContent = String(index + 1) + "  " + direction.title;
  button.id = "theme-" + direction.id;
  button.addEventListener("click", () => setTheme(direction));
  $("themes").append(button);
}

function seed(crowdedFront) {
  const round = rules.roundBoard(map, entries, 420000);
  if (continental && crowdedFront) {
    for (const index of map.cells) round.board[index] = [0, 0, 0];
    const pitches = [[38,21], [34,23], [45,22], [42,25], [47,16]];
    for (const [index, [col, row]] of pitches.entries()) {
      const tileDistance = cell => Math.abs(cell % boardWidth - col) + Math.abs(Math.floor(cell / boardWidth) - row);
      const spawn = map.cells.reduce((best, cell) =>
        tileDistance(cell) < tileDistance(best) ? cell : best);
      round.board[spawn] = [index + 1, 24, 0];
    }
  }
  round.players[0].bot = true;
  rules.advanceRound(round, crowdedFront ? 108000 : 44000);
  round.players[0].bot = false;
  const frontier = map.cells.filter(index => round.board[index][0] === 1 &&
    rules.gridNeighbors(index).some(next => round.board[next] && round.board[next][0] !== 1));
  const [focusCol, focusRow] = continental ? [39, 21] : [15, 8];
  const focus = frontier.sort((a, b) => {
    const distance = index => Math.abs(index % boardWidth - focusCol) +
      Math.abs(Math.floor(index / boardWidth) - focusRow);
    return distance(a) - distance(b);
  })[0] ?? round.board.findIndex(tile => tile?.[0] === 1);
  if (focus >= 0) round.board[focus][1] = 28;
  for (let seat = 2; seat <= round.players.length; seat++) {
    const index = round.board.findIndex((tile, index) => tile?.[0] === seat &&
      rules.gridNeighbors(index).some(next => round.board[next]?.[0] === seat));
    if (index >= 0) {
      round.board[index][1] = Math.max(round.board[index][1], 18);
      rules.buildFort(round, seat, index);
    }
  }
  round.tick = crowdedFront ? 20 : 7;
  return { round, focus };
}

function reset(nextCrowded = false) {
  crowded = nextCrowded;
  const { round, focus } = seed(crowded);
  state = round;
  cursor = focus;
  source = focus;
  elapsed = round.tick * 4000;
  running = false;
  message = "Choose a highlighted tile to deploy, or build a fort here.";
  render();
}

function setTheme(direction) {
  theme = direction;
  render();
}

function screenPosition(col, row) {
  const p = projection[theme.id];
  const width = p.right[0] - p.origin[0];
  const height = p.down[1] - p.origin[1];
  return { x: p.origin[0] + col * width, y: p.origin[1] + row * height, width, height };
}

function screenCell(index) {
  return screenPosition(index % boardWidth, Math.floor(index / boardWidth));
}

function setZoom(level, target) {
  const oldWidth = board.clientWidth;
  const oldHeight = board.clientHeight;
  const x = target ? target.x / board.width : (boardScroll.scrollLeft + boardScroll.clientWidth / 2) / oldWidth;
  const y = target ? target.y / board.height : (boardScroll.scrollTop + boardScroll.clientHeight / 2) / oldHeight;
  const fitWidth = Math.max(boardScroll.clientWidth, 860);
  board.style.width = level === 1 ? "" : fitWidth * level + "px";
  boardScroll.classList.toggle("zoomed", level > 1);
  boardScroll.scrollTo({
    left: board.clientWidth * x - boardScroll.clientWidth / 2,
    top: board.clientHeight * y - boardScroll.clientHeight / 2
  });
}

function drawLandmarkPins() {
  if (!showLandmarks) return;
  ctx.font = "bold 15px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const landmark of continental.landmarks) {
    const { x, y } = screenPosition(landmark.x, landmark.y);
    const side = landmark.id === "golden-gate" ? -1 : 1;
    const dy = landmark.id === "niagara" ? -32 : 29;
    const markerX = x + side * 29;
    const markerY = y + dy;
    const labelX = markerX + side * (ctx.measureText(landmark.name).width / 2 + 7);
    const labelWidth = Math.ceil(ctx.measureText(landmark.name).width + 13);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(markerX, markerY);
    ctx.strokeStyle = "#fff2c3";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#fff2c3";
    ctx.fillRect(x - 2, y - 2, 4, 4);
    ctx.fillStyle = "#192c39";
    ctx.fillRect(labelX - labelWidth / 2, markerY - 11, labelWidth, 22);
    ctx.fillStyle = "#fff2c3";
    ctx.fillText(landmark.name, labelX, markerY);
  }
}

function reachable(index) {
  const tile = state.board[index];
  return source !== null && source !== index && state.board[source]?.[0] === 1 && state.board[source][1] >= 3 &&
    (tile[0] === 1 || !rules.allied(state, 1, tile[0])) && rules.canReach(state, 1, source, index);
}

function outline(x, y, width, height, stroke, line = 2, dash = []) {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = line;
  ctx.setLineDash(dash);
  ctx.strokeRect(x, y, width, height);
  ctx.setLineDash([]);
}

// Top-down pixel masks, ground first. Canvas offsets each flat layer to imply height.
const fortFloors = [
  ["1111111", "1111111", "1111111", "1111111", "1111111"],
  ["1111111", "1111111", "1111111", "1111111", "1111111"],
  ["0111110", "0111110", "0111110", "0111110", "0111110"],
  ["0111110", "0111110", "0111110", "0111110", "0111110"],
  ["0101010", "0000000", "0000000", "0000000", "0101010"]
];
const fortSprite = document.createElement("canvas");
fortSprite.width = 9;
fortSprite.height = 12;
const sprite = fortSprite.getContext("2d");
for (const [z, layer] of fortFloors.entries()) {
  for (const [y, row] of layer.entries()) {
    for (const [x, pixel] of [...row].entries()) {
      if (pixel !== "1") continue;
      sprite.fillStyle = ["#262f46", "#6a6376", "#a0999a", "#ded0b0", "#fff4d1"][z];
      sprite.fillRect(x + 1, y + 5 - z, 1, 1);
    }
  }
}

function fortIcon(x, y, color) {
  if (theme.id === "pixel") {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(fortSprite, Math.round(x - 9), Math.round(y - 12), 18, 24);
    return;
  }
  ctx.fillStyle = "#142028";
  const size = continental ? 5 : 8;
  ctx.fillRect(x - size, y - size / 2, size * 2, size);
  ctx.fillStyle = color;
  ctx.fillRect(x - size + 2, y - size / 4, size * 2 - 4, size / 2);
  for (const offset of [2-size, -1, size-4]) ctx.fillRect(x + offset, y - size / 2, 2, 2);
}

function paintCell(index, tile) {
  const [owner] = tile;
  const {x, y, width, height} = screenCell(index);
  if (!owner) return;
  const color = theme.colors[owner - 1];
  const pad = theme.id === "atlas" || theme.id === "signal" ? .02 : continental ? .52 : 1.25;
  ctx.globalAlpha = theme.alpha;
  ctx.fillStyle = color;
  ctx.fillRect(x + pad, y + pad, width - 2 * pad + .25, height - 2 * pad + .25);
  ctx.globalAlpha = 1;
  const neighbors = rules.gridNeighbors(index);
  const sides = [
    [index - boardWidth, x, y, x + width, y],
    [index + 1, x + width, y, x + width, y + height],
    [index + boardWidth, x, y + height, x + width, y + height],
    [index - 1, x, y, x, y + height]
  ];
  ctx.lineWidth = theme.id === "signal" ? 2.6 : continental ? 1.17 : 1.7;
  ctx.strokeStyle = theme.id === "signal" ? color : theme.edge;
  ctx.beginPath();
  for (const [other, x1, y1, x2, y2] of sides) {
    if (neighbors.includes(other) && state.board[other]?.[0] === owner) continue;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
}

function paintLabels(index, tile) {
  const [owner, troops, fort] = tile;
  const {x, y, width, height} = screenCell(index);
  const selected = index === source;
  const pointed = index === cursor;
  if (pointed || selected) {
    const darkLine = continental ? 3.1 : 5;
    const lightLine = continental ? 1.4 : 2.5;
    outline(x + 2, y + 2, width - 4, height - 4, "#15202a", darkLine);
    outline(x + 2, y + 2, width - 4, height - 4, selected ? "#ffe09e" : "#fff5da", lightLine);
  } else if (continental && owner === 1 && hitRegions[index]) {
    ctx.fillStyle = "#fff4ca";
    ctx.fillRect(x + width - 4, y + height - 4, 2, 2);
  } else if (hitRegions[index]) {
    outline(x + 3, y + 3, width - 6, height - 6, "#243238", 3.5, [4, 4]);
    outline(x + 3, y + 3, width - 6, height - 6, "#fff4ca", 1.3, [4, 4]);
    if (!owner) {
      ctx.fillStyle = "#27352f";
      ctx.beginPath();
      ctx.arc(x + width / 2, y + height / 2, 3, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  if (!owner) return;
  const fortNumberOffset = theme.id === "pixel" ? .74 : .68;
  const textY = y + height * (fort ? fortNumberOffset : .52);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = continental ? "bold 10.5px system-ui" : theme.id === "pixel" ? "bold 18px monospace" : "bold 20px system-ui";
  ctx.lineWidth = continental ? 2 : 3;
  ctx.strokeStyle = "#18212a";
  ctx.strokeText(troops, x + width * .54, textY);
  ctx.fillStyle = "#fff9eb";
  ctx.fillText(troops, x + width * .54, textY);
  if (fort) fortIcon(x + width * .57, y + height * .29, "#fff2c8");
  if (owner === 1) {
    ctx.fillStyle = "#18212a";
    const badgeSize = continental ? 6 : 11;
    const corner = continental ? 1 : 3;
    ctx.fillRect(x + corner, y + corner, badgeSize, badgeSize);
    ctx.font = continental ? "bold 6px system-ui" : "bold 8px system-ui";
    ctx.fillStyle = "#fff3bc";
    ctx.fillText("Y", x + corner + badgeSize / 2, y + corner + badgeSize / 2);
  }
}

function render() {
  for (const direction of directions) {
    $("theme-" + direction.id).setAttribute("aria-pressed", direction === theme);
  }
  const image = images.get(theme.id);
  ctx.clearRect(0, 0, board.width, board.height);
  if (image.complete && image.naturalWidth) {
    ctx.imageSmoothingEnabled = theme.id !== "pixel";
    ctx.drawImage(image, 0, 0, board.width, board.height);
  }
  hitRegions = [];
  for (const index of map.cells) {
    const tile = state.board[index];
    hitRegions[index] = !state.done && reachable(index);
    paintCell(index, tile);
  }
  for (const index of map.cells) paintLabels(index, state.board[index]);
  drawLandmarkPins();

  const seconds = Math.max(0, Math.ceil((rules.matchDuration - elapsed) / 1000));
  $("clock").textContent = state.done ? "Final" : Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  $("play").textContent = running ? "Pause clock" : "Run clock";
  $("play").setAttribute("aria-pressed", running);
  $("play").disabled = state.done;
  $("fixture").setAttribute("aria-pressed", crowded);
  $("fixture").textContent = crowded ? "Opening front" : "Crowded front";
  const selected = source === null ? null : state.board[source];
  $("fort").disabled = state.done || !selected || selected[0] !== 1 || selected[1] < 10 || !!selected[2];
  $("selection").textContent = selected ? "Selected tile · " + selected[1] + " troops" + (selected[2] ? " · Fort" : "") : "Select a tile marked Y";
  if ($("message").textContent !== message) $("message").textContent = message;

  const scores = rules.territoryScores(state);
  $("scores").replaceChildren(...state.players.map((player, index) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="swatch" aria-hidden="true"></span>${player.name} <strong>${scores.get(player.team) ?? 0}</strong>`;
    li.style.setProperty("--seat", theme.colors[index]);
    return li;
  }));
}

function choose(index) {
  if (state.done) return;
  cursor = index;
  const tile = state.board[index];
  if (!tile) {
    message = "Water is outside the playable board.";
  } else if (source === index) {
    source = null;
    message = "Selection cleared.";
  } else if (source !== null && hitRegions[index]) {
    const previous = tile[0];
    const fort = tile[2];
    const error = rules.deployTroops(state, 1, source, index);
    message = error ?? (previous === 1 ? "Troops reinforced." :
      state.board[index][0] === 1 ? "Territory captured." :
        fort ? "Attack resolved. The fort held." : "Attack resolved. The defender held.");
  } else if (tile[0] === 1) {
    source = index;
    message = "Choose a highlighted destination or build a fort.";
  } else {
    const player = state.players[tile[0] - 1];
    message = (player ? player.name + " · " + tile[1] + " troops" + (tile[2] ? " · Fort." : ".") : "Unclaimed territory.") +
      (source === null ? " Select a tile marked Y first." : " This tile is out of reach.");
  }
  render();
}

board.addEventListener("click", event => {
  const rect = board.getBoundingClientRect();
  const x = (event.clientX - rect.left) * board.width / rect.width;
  const y = (event.clientY - rect.top) * board.height / rect.height;
  const p = projection[theme.id];
  const col = Math.floor((x - p.origin[0]) / (p.right[0] - p.origin[0]));
  const row = Math.floor((y - p.origin[1]) / (p.down[1] - p.origin[1]));
  if (col >= 0 && col < boardWidth && row >= 0 && row < boardHeight) choose(row * boardWidth + col);
});
board.addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    choose(cursor);
    return;
  }
  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const move = moves[event.key];
  if (!move) return;
  event.preventDefault();
  const x = Math.max(0, Math.min(boardWidth - 1, cursor % boardWidth + move[0]));
  const y = Math.max(0, Math.min(boardHeight - 1, Math.floor(cursor / boardWidth) + move[1]));
  cursor = x + y * boardWidth;
  if (continental && boardScroll.classList.contains("zoomed")) {
    const cell = screenCell(cursor);
    const cellX = (cell.x + cell.width / 2) * board.clientWidth / board.width;
    const cellY = (cell.y + cell.height / 2) * board.clientHeight / board.height;
    const margin = 35;
    if (cellX < boardScroll.scrollLeft + margin || cellX > boardScroll.scrollLeft + boardScroll.clientWidth - margin ||
        cellY < boardScroll.scrollTop + margin || cellY > boardScroll.scrollTop + boardScroll.clientHeight - margin) {
      boardScroll.scrollTo({ left: cellX - boardScroll.clientWidth / 2, top: cellY - boardScroll.clientHeight / 2 });
    }
  }
  const tile = state.board[cursor];
  message = tile ? (state.players[tile[0] - 1]?.name ?? "Unclaimed") + " tile · " +
    tile[1] + " troops" + (tile[2] ? " · Fort." : ".") : "Water.";
  render();
});
$("fort").addEventListener("click", () => {
  message = rules.buildFort(state, 1, source) ?? "Fort built. It adds 4 defense.";
  render();
});
if (continental) {
  $("zoom").addEventListener("change", event => setZoom(Number(event.target.value)));
  window.addEventListener("resize", () => setZoom(Number($("zoom").value)));
  $("landmark-toggle").addEventListener("click", event => {
    showLandmarks = !showLandmarks;
    event.currentTarget.setAttribute("aria-pressed", showLandmarks);
    render();
  });
  for (const link of document.querySelectorAll("[data-locate]")) {
    link.addEventListener("click", () => {
      const landmark = continental.landmarks.find(item => item.id === link.dataset.locate);
      $("zoom").value = "3";
      showLandmarks = true;
      $("landmark-toggle").setAttribute("aria-pressed", "true");
      setZoom(3, screenPosition(landmark.x, landmark.y));
      render();
    });
  }
}
$("fixture").addEventListener("click", () => reset(!crowded));
$("reset").addEventListener("click", () => reset(crowded));
$("play").addEventListener("click", () => {
  running = !running;
  if (running) startedAt = performance.now() - elapsed;
  render();
});
setInterval(() => {
  if (!running) return;
  elapsed = Math.min(rules.matchDuration, performance.now() - startedAt);
  rules.advanceRound(state, elapsed);
  if (source !== null && state.board[source]?.[0] !== 1) source = null;
  if (state.done) {
    running = false;
    const winner = state.players.find(player => player.team === state.winner);
    message = winner ? (winner.team === "seat:0" ? "You won." : winner.name + " won.") : "The match ended in a draw.";
  }
  render();
}, 250);

reset();
