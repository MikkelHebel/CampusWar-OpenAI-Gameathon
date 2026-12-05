"use strict";

const $ = id => document.getElementById(id);
const design = window.sunlitDesign;
const projection = window.sunlitProjection;
const canvas = $("atlas");
const context = canvas.getContext("2d", { alpha: false });
const camera = { x: 0, y: 0, scale: 1, fit: 1, width: 0, height: 0, dpr: 1 };
const colors = ["#efc268", "#e6ca79", "#d88782", "#8bb5e0", "#b6a4d5"];
const editions = new Map(design.sizes.map(count => [count, prepare(count)]));
const art = new Map(design.sizes.map(count => [count, artwork("terrain-" + count)]));
const assets = artwork("asset-overlay");
const fortToken = artwork("fort-token");
const majorCities = new Set(["new-york", "toronto", "san-francisco", "los-angeles", "vancouver"]);
const landmarkCards = new Map();
const landmarkIds = new Map(design.landmarks.map(landmark => [landmark.id, landmark]));
const numbers = new Intl.NumberFormat("en-US");
const pixelRatioLimit = 2;

let edition, match, active, cursor, targets, running, elapsed, startTime, indicatorHits;
let pointer = null;
let frame = 0;

function prepare(count) {
  const { width, height, rows, claims } = window.sunlitEditions[count];
  const cells = [];
  for (const [row, bounds] of rows.entries()) {
    for (let i = 0; i < bounds.length; i += 2) {
      for (let col = bounds[i]; col < bounds[i + 1]; col++) cells.push(row * width + col);
    }
  }
  if (cells.length !== count) throw new Error("Wrong Sunlit Quad land count.");
  const size = {
    count, width, height, claims,
    tileWidth: (projection.right[0] - projection.origin[0]) / width,
    tileHeight: (projection.bottom[1] - projection.origin[1]) / height
  };
  size.rules = createReviewRules({ width, height, name: "North America", cells });
  return size;
}

function artwork(name) {
  const image = new Image();
  image.decoding = "async";
  image.src = "sunlit-art/" + name + ".webp";
  image.addEventListener("load", queueDraw);
  image.addEventListener("error", () => {
    if (match) setMessage("A map artwork file could not load.");
  });
  return image;
}

function modelCard(place, monument) {
  const article = document.createElement("article");
  article.innerHTML = `<img src="sunlit-art/${place.id}.webp" alt="" loading="lazy">
    <div><p class="eyebrow">${monument ? place.place : "CITY SKYLINE"}</p><h3>${place.name}</h3>
    <p>${place.model}</p><button class="jump-button" type="button">Find on map ↗</button></div>`;
  const block = article.lastElementChild;
  if (monument) {
    const status = document.createElement("span");
    status.className = "ownership";
    block.insertBefore(status, block.lastElementChild);
    landmarkCards.set(place.id, status);
  }
  article.querySelector("button").addEventListener("click", () => {
    if (monument) {
      cursor = edition.claims[place.id];
      const tile = tilePosition(cursor);
      zoomTo(Math.max(camera.scale, playableScale()), tile.x + edition.tileWidth / 2, tile.y + edition.tileHeight / 2);
      const status = landmarkOwnership(place.id);
      setMessage(place.name + " · " + ownershipLabel(status));
    } else {
      const [x, y] = artPoint(place.position);
      zoomTo(Math.max(camera.scale, playableScale() * .77), x, y);
      setMessage(place.name + " · City skyline");
    }
    $("playtest").scrollIntoView();
    canvas.focus({ preventScroll: true });
    queueDraw();
  });
  return article;
}

for (const [count] of editions) {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "edition-" + count;
  button.textContent = numbers.format(count) + " tiles";
  button.addEventListener("click", () => loadEdition(count));
  $("editions").append(button);
}

for (const region of design.regions) {
  const section = document.createElement("section");
  section.className = "region-group";
  const title = document.createElement("h3");
  title.textContent = region.name;
  const grid = document.createElement("div");
  grid.className = "landmark-grid";
  for (const id of region.landmarks) grid.append(modelCard(landmarkIds.get(id), true));
  section.append(title, grid);
  $("monument-grid").append(section);
}
for (const city of design.cities) $("city-grid").append(modelCard(city, false));
for (const building of design.buildings) {
  const article = document.createElement("article");
  article.innerHTML = `<img src="sunlit-art/${building.id}.webp" alt="" loading="lazy">
    <div><p class="eyebrow">${building.category}</p><h3>${building.name}</h3><p>${building.model}</p></div>`;
  $("building-grid").append(article);
}

function openHold(source, seat, size) {
  const found = new Set([source]);
  const queue = [source];
  const reserved = new Set(Object.values(edition.claims));
  let taken = 0;
  for (let i = 0; i < queue.length && taken < size; i++) {
    const cell = queue[i];
    if (match.board[cell][0] || (cell !== source && reserved.has(cell))) continue;
    match.board[cell] = [seat, 4 + (cell % 11), 0];
    taken++;
    for (const neighbor of edition.rules.gridNeighbors(cell)) {
      if (!found.has(neighbor) && match.board[neighbor] && !match.board[neighbor][0]) {
        found.add(neighbor);
        queue.push(neighbor);
      }
    }
  }
  match.board[source] = [seat, 28, 0];
}

function loadEdition(count) {
  if (!editions.has(count)) return;
  edition = editions.get(count);
  const rules = edition.rules;
  const map = rules.gameMaps["north-america"];
  match = rules.roundBoard(map, [
    { user_id: "you", display_name: "You", clan_id: "campus", clan_name: "Campus" }
  ], 0);
  // Seed a review position around the landmarks so capture markers can be tested immediately.
  for (const cell of map.cells) match.board[cell] = [0, 0, 0];
  match.players[1].team = match.players[0].team;
  match.players[1].name = "Campus allies";
  const focus = edition.claims["golden-gate"];
  active = rules.gridNeighbors(focus).find(cell => match.board[cell] !== null);
  openHold(active, 1, Math.round(count * .008));
  for (const [i, id] of ["banff", "rushmore", "liberty", "chichen-itza"].entries()) {
    openHold(edition.claims[id], i + 2, Math.round(count * .009));
  }
  cursor = active;
  elapsed = 0;
  startTime = 0;
  running = false;
  updateTargets();
  if (camera.width) fitMap();
  setMessage("Your tile is selected. Click the Golden Gate marker to capture its land tile.");
  updatePanel();
  queueDraw();
}

function tilePosition(index) {
  return {
    x: projection.origin[0] + index % edition.width * edition.tileWidth,
    y: projection.origin[1] + Math.floor(index / edition.width) * edition.tileHeight
  };
}

function artPoint([x, y]) {
  return [
    projection.origin[0] + x / design.sourceSpace.width * (projection.right[0] - projection.origin[0]),
    projection.origin[1] + y / design.sourceSpace.height * (projection.bottom[1] - projection.origin[1])
  ];
}

function tileAt(x, y) {
  const col = Math.floor((x - projection.origin[0]) / edition.tileWidth);
  const row = Math.floor((y - projection.origin[1]) / edition.tileHeight);
  return col >= 0 && col < edition.width && row >= 0 && row < edition.height ? row * edition.width + col : null;
}

function landmarkOwnership(id) {
  const tile = match.board[edition.claims[id]];
  if (!tile[0]) return "neutral";
  return edition.rules.allied(match, 1, tile[0]) ? "team" : "rival";
}

function ownershipLabel(status) {
  return { neutral: "Neutral · Open to claim", team: "Held by your team", rival: "Held by a rival" }[status];
}

function updateTargets() {
  targets = new Set();
  if (active === null || match.done || match.board[active]?.[0] !== 1 || match.board[active][1] < 3) return;
  const queue = [active];
  const visited = new Set(queue);
  for (let i = 0; i < queue.length; i++) {
    for (const next of edition.rules.gridNeighbors(queue[i])) {
      if (visited.has(next)) continue;
      visited.add(next);
      const tile = match.board[next];
      if (!tile) continue;
      const ally = edition.rules.allied(match, 1, tile[0]);
      if (ally) queue.push(next);
      if (tile[0] === 1 || !ally) targets.add(next);
    }
  }
}

function setMessage(message) {
  if ($("message").textContent !== message) $("message").textContent = message;
}

function updatePanel() {
  for (const count of design.sizes) $("edition-" + count).setAttribute("aria-pressed", count === edition.count);
  $("map-status").textContent = numbers.format(edition.count) + " land tiles · " + edition.width + " × " + edition.height;
  const seconds = Math.max(0, Math.ceil((edition.rules.matchDuration - elapsed) / 1000));
  $("map-time").textContent = match.done ? "Final" : Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  $("clock").textContent = running ? "Pause clock" : "Run clock";
  $("clock").setAttribute("aria-pressed", running);
  $("clock").disabled = match.done;
  const tile = active === null ? null : match.board[active];
  $("selection").textContent = tile ? tile[1] + " troops selected" + (tile[2] ? " · Fort" : "") : "Select a tile your team controls";
  $("fort").disabled = !tile || tile[0] !== 1 || tile[1] < 10 || !!tile[2] || match.done;
  for (const [id, status] of landmarkCards) {
    const next = landmarkOwnership(id);
    if (status.dataset.owner === next) continue;
    status.dataset.owner = next;
    status.textContent = ownershipLabel(next);
  }
}

function choose(index, monument = null) {
  if (match.done || index === null) return;
  cursor = index;
  const tile = match.board[index];
  if (!tile) {
    setMessage("Water is outside the playable board.");
  } else if (index === active) {
    active = null;
    setMessage("Selection cleared.");
  } else if (active !== null && targets.has(index)) {
    const before = tile[0];
    const error = edition.rules.deployTroops(match, 1, active, index);
    const capturedLandmark = design.landmarks.find(place => edition.claims[place.id] === index);
    setMessage(error ?? (before === 1 ? "Troops reinforced." : match.board[index][0] === 1
      ? capturedLandmark ? capturedLandmark.name + " captured. Its marker cleared." : "Territory captured."
      : "The defender held."));
  } else if (tile[0] === 1) {
    active = index;
    setMessage("Choose a highlighted tile to deploy, or build a fort here.");
  } else {
    const label = monument ? monument.name + " · " + ownershipLabel(landmarkOwnership(monument.id)) :
      (tile[0] ? match.players[tile[0] - 1].name + " · " + tile[1] + " troops" : "Neutral territory");
    setMessage(label + ". Select one of your tiles in reach.");
  }
  updateTargets();
  updatePanel();
  queueDraw();
}

function clampCamera() {
  const w = projection.width * camera.scale;
  const h = projection.height * camera.scale;
  camera.x = w <= camera.width ? (camera.width - w) / 2 : Math.max(camera.width - w, Math.min(0, camera.x));
  camera.y = h <= camera.height ? (camera.height - h) / 2 : Math.max(camera.height - h, Math.min(0, camera.y));
}

function fitMap() {
  camera.scale = camera.fit;
  clampCamera();
  queueDraw();
}

function playableScale() {
  return Math.max(camera.fit * 3, 23 / edition.tileWidth);
}

function zoomTo(scale, x, y, px = camera.width / 2, py = camera.height / 2) {
  camera.scale = Math.min(Math.max(camera.fit * 14, playableScale() * 2), Math.max(camera.fit, scale));
  camera.x = px - x * camera.scale;
  camera.y = py - y * camera.scale;
  clampCamera();
  queueDraw();
}

function zoomBy(factor, x = camera.width / 2, y = camera.height / 2) {
  zoomTo(camera.scale * factor, (x - camera.x) / camera.scale, (y - camera.y) / camera.scale, x, y);
}

function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const previousFit = camera.scale === camera.fit;
  const x = (camera.width / 2 - camera.x) / camera.scale;
  const y = (camera.height / 2 - camera.y) / camera.scale;
  Object.assign(camera, { width, height, dpr: Math.min(window.devicePixelRatio || 1, pixelRatioLimit) });
  canvas.width = Math.round(width * camera.dpr);
  canvas.height = Math.round(height * camera.dpr);
  camera.fit = Math.min(width / projection.width, height / projection.height);
  if (previousFit) fitMap();
  else zoomTo(camera.scale, x, y);
}

function queueDraw() {
  if (!frame) frame = requestAnimationFrame(draw);
}

function draw() {
  frame = 0;
  if (!match || !camera.width) return;
  const { dpr, scale, width, height } = camera;
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.fillStyle = "#386f84";
  context.fillRect(0, 0, width, height);
  context.translate(camera.x, camera.y);
  context.scale(scale, scale);
  const terrain = art.get(edition.count);
  if (terrain.naturalWidth) context.drawImage(terrain, 0, 0);

  const [originX, originY] = projection.origin;
  const tw = edition.tileWidth;
  const th = edition.tileHeight;
  const x0 = Math.max(0, Math.floor((-camera.x / scale - originX) / tw));
  const x1 = Math.min(edition.width - 1, Math.ceil(((width - camera.x) / scale - originX) / tw));
  const y0 = Math.max(0, Math.floor((-camera.y / scale - originY) / th));
  const y1 = Math.min(edition.height - 1, Math.ceil(((height - camera.y) / scale - originY) / th));
  const counters = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const index = y * edition.width + x;
      const tile = match.board[index];
      if (!tile) continue;
      const [owner, troops, fort] = tile;
      const px = originX + x * tw;
      const py = originY + y * th;
      if (owner) {
        context.globalAlpha = .79;
        context.fillStyle = colors[owner - 1];
        context.fillRect(px, py, tw + .12, th + .12);
        context.globalAlpha = 1;
        if (tw * scale > 14) counters.push([px + tw / 2, py + th / 2, troops, fort]);
      }
    }
  }
  if (assets.naturalWidth) context.drawImage(assets, 0, 0);
  context.lineWidth = 1.2 / scale;
  context.strokeStyle = "#f9e4a7";
  context.setLineDash([2.5 / scale, 1.8 / scale]);
  for (const index of targets) {
    if (match.board[index][0] === 1) continue;
    const { x, y } = tilePosition(index);
    if (tw * scale > 8) context.strokeRect(x + 1, y + 1, tw - 2, th - 2);
  }
  context.setLineDash([]);
  for (const [index, color] of [[cursor, "#f4f2dc"], [active, "#ffe6a0"]]) {
    if (index === null) continue;
    const { x, y } = tilePosition(index);
    context.lineWidth = 3.5 / scale;
    context.strokeStyle = "#263139";
    context.strokeRect(x, y, tw, th);
    context.lineWidth = 1.7 / scale;
    context.strokeStyle = color;
    context.strokeRect(x, y, tw, th);
  }
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "bold " + Math.min(16, Math.round(tw * scale * .47)) + "px system-ui";
  context.lineWidth = 2.4;
  context.strokeStyle = "#203038";
  context.fillStyle = "#fff3da";
  for (const [x, y, troops, fort] of counters) {
    const px = camera.x + x * scale;
    const py = camera.y + y * scale;
    const troopY = py + (fort ? Math.min(8, th * scale * .28) : 0);
    if (fort && fortToken.naturalWidth) {
      const size = Math.min(25, tw * scale * .93);
      context.drawImage(fortToken, px - size / 2, py - size * .89, size, size);
    }
    context.strokeText(troops, px, troopY);
    context.fillText(troops, px, troopY);
  }
  drawAnnotations();
}

function drawAnnotations() {
  const markerBoxes = [];
  indicatorHits = [];
  for (const landmark of design.landmarks) {
    const state = landmarkOwnership(landmark.id);
    if (state === "team") continue;
    const [x, y] = projection.pins[landmark.id];
    const px = camera.x + x * camera.scale;
    const py = camera.y + y * camera.scale - 9;
    if (!visible(px, py)) continue;
    context.lineWidth = 2;
    context.strokeStyle = "#443631";
    context.beginPath();
    context.moveTo(px, py);
    context.lineTo(px, py + 12);
    context.stroke();
    if (state === "neutral") {
      context.fillStyle = "#ffd47e";
      context.beginPath();
      context.moveTo(px, py - 6);
      context.lineTo(px + 6, py);
      context.lineTo(px, py + 6);
      context.lineTo(px - 6, py);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = "#795439";
      context.fillRect(px - 1, py - 1, 2, 2);
    } else {
      context.fillStyle = "#aa4a50";
      context.fillRect(px - 6, py - 6, 12, 12);
      context.strokeRect(px - 6, py - 6, 12, 12);
      context.font = "bold 11px system-ui";
      context.fillStyle = "#ffefde";
      context.textAlign = "center";
      context.fillText("×", px, py);
    }
    indicatorHits.push({ x: px, y: py, landmark });
    markerBoxes.push([px - 9, py - 8, px + 9, py + 12]);
  }
  const boxes = [[0, 0, 201, 33], [camera.width - 70, 0, camera.width, 33], ...markerBoxes];
  const cityOrder = [...design.cities].sort((a, b) => majorCities.has(b.id) - majorCities.has(a.id));
  for (const city of cityOrder) {
    const prominent = majorCities.has(city.id);
    if (!prominent && camera.scale < camera.fit * 1.6) continue;
    const [x, y] = artPoint(city.position);
    const px = camera.x + x * camera.scale;
    const py = camera.y + y * camera.scale;
    if (!visible(px, py)) continue;
    context.font = "bold " + (prominent ? 13 : 11) + "px system-ui";
    context.textAlign = "left";
    const width = context.measureText(city.name).width;
    const [dx, dy] = city.label;
    for (const [ox, oy] of [[dx, dy], [dx, -dy], [-dx, dy], [-dx, -dy], [dx, dy * 2]]) {
      const left = px + ox - (ox < 0 ? width : 0);
      const line = py + oy;
      const box = [left - 4, line - 7, left + width + 3, line + 7];
      if (box[0] < 0 || box[1] < 0 || box[2] >= camera.width || box[3] >= camera.height ||
          boxes.some(([a, b, c, d]) => box[0] < c && box[2] > a && box[1] < d && box[3] > b)) continue;
      boxes.push(box);
      context.fillStyle = "#f9ebc5";
      context.fillRect(px - 2, py - 2, 4, 4);
      context.strokeStyle = "#263e3b";
      context.lineWidth = 3;
      context.strokeText(city.name, left, line);
      context.fillText(city.name, left, line);
      break;
    }
  }
}

function visible(x, y) {
  return x >= 7 && y >= 7 && x <= camera.width - 7 && y <= camera.height - 7;
}

function pointerPosition(event) {
  const box = canvas.getBoundingClientRect();
  return [event.clientX - box.left, event.clientY - box.top];
}

canvas.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0) return;
  const [x, y] = pointerPosition(event);
  pointer = { id: event.pointerId, x, y, cameraX: camera.x, cameraY: camera.y, dragged: false };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", event => {
  if (pointer?.id !== event.pointerId) return;
  const [x, y] = pointerPosition(event);
  const dx = x - pointer.x;
  const dy = y - pointer.y;
  if (!pointer.dragged && Math.hypot(dx, dy) < 5) return;
  pointer.dragged = true;
  canvas.classList.add("dragging");
  camera.x = pointer.cameraX + dx;
  camera.y = pointer.cameraY + dy;
  clampCamera();
  queueDraw();
});
canvas.addEventListener("pointerup", event => {
  if (pointer?.id !== event.pointerId) return;
  const [x, y] = pointerPosition(event);
  if (!pointer.dragged) {
    const hit = indicatorHits?.find(marker => Math.hypot(x - marker.x, y - marker.y) < 9);
    if (hit) choose(edition.claims[hit.landmark.id], hit.landmark);
    else choose(tileAt((x - camera.x) / camera.scale, (y - camera.y) / camera.scale));
  }
  pointer = null;
  canvas.classList.remove("dragging");
});
canvas.addEventListener("lostpointercapture", () => {
  pointer = null;
  canvas.classList.remove("dragging");
});
canvas.addEventListener("wheel", event => {
  if (event.ctrlKey || event.metaKey || (camera.scale === camera.fit && event.deltaY > 0)) return;
  event.preventDefault();
  const [x, y] = pointerPosition(event);
  zoomBy(Math.exp(-Math.min(80, Math.max(-80, event.deltaY)) * .005), x, y);
}, { passive: false });

canvas.addEventListener("keydown", event => {
  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    choose(cursor);
  } else if (directions[event.key]) {
    event.preventDefault();
    const [dx, dy] = directions[event.key];
    const col = Math.max(0, Math.min(edition.width - 1, cursor % edition.width + dx));
    const row = Math.max(0, Math.min(edition.height - 1, Math.floor(cursor / edition.width) + dy));
    cursor = row * edition.width + col;
    const { x, y } = tilePosition(cursor);
    zoomTo(Math.max(camera.scale, playableScale()), x + edition.tileWidth / 2, y + edition.tileHeight / 2);
    const tile = match.board[cursor];
    setMessage(tile ? tile[0] ? match.players[tile[0] - 1].name + " · " + tile[1] + " troops" : "Neutral tile" : "Water");
  }
});

$("fit").addEventListener("click", fitMap);
$("zoom-in").addEventListener("click", () => zoomBy(1.60));
$("zoom-out").addEventListener("click", () => zoomBy(1 / 1.60));
$("reset").addEventListener("click", () => loadEdition(edition.count));
$("fort").addEventListener("click", () => {
  setMessage(edition.rules.buildFort(match, 1, active) ?? "Fort built. It adds 4 defense.");
  updateTargets();
  updatePanel();
  queueDraw();
});
$("clock").addEventListener("click", () => {
  running = !running;
  if (running) startTime = performance.now() - elapsed;
  updatePanel();
});
setInterval(() => {
  if (!running) return;
  elapsed = Math.min(edition.rules.matchDuration, performance.now() - startTime);
  const last = match.tick;
  edition.rules.advanceRound(match, elapsed);
  if (active !== null && match.board[active][0] !== 1) active = null;
  if (match.done) {
    running = false;
    const winner = match.players.find(player => player.team === match.winner);
    setMessage(winner ? winner.team === match.players[0].team ? "Your team won." : winner.name + " won." : "The match ended in a draw.");
  }
  if (last !== match.tick || match.done) {
    updateTargets();
    queueDraw();
  }
  updatePanel();
}, 250);

loadEdition(design.sizes[0]);
new ResizeObserver(resize).observe(canvas);
resize();
