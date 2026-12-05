"use strict";

const arena = $("#battle");
const mapCanvas = $("#board");
const context = mapCanvas.getContext("2d");
const cellSize = 27;
const matchmaking = { schedule: null, offset: 0, auto: null, renderingKey: "", fetching: false, sending: false };
const game = { ticket: null, match: null, source: null, cursor: null, fetching: false, sending: false, sequence: 0 };

function remaining(end, offset = matchmaking.offset) {
  const seconds = Math.max(0, Math.ceil((end - (Date.now() + offset)) / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

async function matchCall(path, body) {
  const request = body ? { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body) } : undefined;
  const response = await fetch(path, request);
  return payload(response);
}

function rooms() {
  const schedule = matchmaking.schedule;
  if (!schedule) return;
  const now = Date.now() + matchmaking.offset;
  const teamQueue = schedule.tickets.find(ticket => ticket.startsAt === schedule.startsAt);
  const recent = schedule.tickets.filter(ticket => ticket.startsAt <= now);
  const key = JSON.stringify([schedule.startsAt, schedule.rooms, teamQueue, recent]);
  if (key === matchmaking.renderingKey) return;
  matchmaking.renderingKey = key;
  $("#match-rooms").replaceChildren();
  const quick = $("#quick-play");
  const queuedNow = schedule.tickets.some(ticket => ticket.startsAt === schedule.startsAt);
  quick.textContent = queuedNow ? "Leave the queue" : "Play one round";
  quick.disabled = !queuedNow && !schedule.rooms.some(room => room.count < schedule.capacity);
  for (const room of schedule.rooms) {
    const card = element("article", "", "match-room");
    const copy = element("div");
    copy.append(element("h3", room.name), element("p",
      room.count + "/" + schedule.capacity + " players queued", "muted"));
    const queued = room.mapId === teamQueue?.mapId;
    const full = room.count >= schedule.capacity;
    const button = actionButton(queued ? "Leave queue" : full ? "Full" : "Queue",
      () => queueFor(room.mapId, schedule.startsAt, queued), full && !queued);
    button.setAttribute("aria-label", button.textContent + " " + room.name);
    if (!queued && !full) button.classList.add("primary");
    card.append(copy, button);
    $("#match-rooms").append(card);
  }
  const tickets = recent.map(ticket => {
    const name = schedule.rooms.find(room => room.mapId === ticket.mapId)?.name;
    const ended = ticket.finished || now >= ticket.startsAt + schedule.duration;
    return actionButton((ended ? "View result · " : "Enter match · ") + name, () => openMatch(ticket));
  });
  $("#match-tickets").replaceChildren(...tickets);
}

$("#quick-play").addEventListener("click", async () => {
  const schedule = matchmaking.schedule;
  if (!schedule) { await readSchedule(); return; }
  const queued = schedule.tickets.find(ticket => ticket.startsAt === schedule.startsAt);
  if (queued) { await queueFor(queued.mapId, queued.startsAt, true); return; }
  const room = schedule.rooms.find(candidate => candidate.count < schedule.capacity);
  if (!room) { $("#queue-status").textContent = "The next round is full. Try again shortly."; return; }
  await queueFor(room.mapId, schedule.startsAt, false);
});

async function readSchedule() {
  if (matchmaking.fetching || $("#scheduled").hidden) return;
  matchmaking.fetching = true;
  try {
    const schedule = await matchCall("/api/matches");
    matchmaking.schedule = schedule;
    matchmaking.offset = schedule.now - Date.now();
    if ($("#queue-status").dataset.connectionError || $("#queue-status").textContent === "Loading scheduled matches…") {
      $("#queue-status").textContent = "";
      delete $("#queue-status").dataset.connectionError;
    }
    rooms();
  } catch (error) {
    $("#queue-status").textContent = error.message;
    $("#queue-status").dataset.connectionError = "true";
  } finally {
    matchmaking.fetching = false;
  }
}

async function queueFor(mapId, startsAt, cancel) {
  if (matchmaking.sending) return;
  matchmaking.sending = true;
  $("#queue-status").textContent = "";
  try {
    await matchCall("/api/matches/queue", { action: cancel ? "unqueue" : "queue", mapId, startsAt });
    matchmaking.auto = cancel ? null : { mapId, startsAt };
    await readSchedule();
  } catch (error) {
    await readSchedule();
    $("#queue-status").textContent = error.message;
  } finally {
    matchmaking.sending = false;
  }
}

function openMatch(ticket) {
  if (arena.open) return;
  game.ticket = ticket;
  game.match = null;
  game.source = null;
  game.cursor = null;
  $("#battle-title").textContent = "Match";
  $("#battle-status").textContent = "Loading match…";
  $("#battle-action").textContent = "";
  $("#battle-clock").textContent = "";
  $("#battle-scores").replaceChildren();
  $("#tile-status").textContent = "";
  $("#build-fort").disabled = true;
  context.clearRect(0, 0, mapCanvas.width, mapCanvas.height);
  arena.showModal();
  readMatch();
}

async function readMatch() {
  if (!arena.open || !game.ticket || game.fetching || game.sending) return;
  game.fetching = true;
  const ticket = game.ticket;
  const sequence = game.sequence;
  try {
    const query = new URLSearchParams({ map: ticket.mapId, start: ticket.startsAt });
    const match = await matchCall("/api/matches/play?" + query);
    if (game.ticket === ticket && game.sequence === sequence && arena.open) setMatch(match);
  } catch (error) {
    if (game.ticket === ticket && game.sequence === sequence && arena.open) $("#battle-status").textContent = error.message;
  } finally {
    game.fetching = false;
  }
}

function setMatch(match) {
  const wasDone = game.match?.done;
  game.match = match;
  matchmaking.offset = match.now - Date.now();
  if (game.cursor === null) game.cursor = match.board.findIndex(tile => tile?.[0] === match.seat);
  if (game.source !== null && match.board[game.source]?.[0] !== match.seat) game.source = null;

  $("#battle-title").textContent = match.name;
  const self = match.players[match.seat - 1];
  const winner = match.players.find(player => player.team === match.winner);
  $("#battle-status").textContent = match.done
    ? winner ? (winner.team === self.team ? "Your team won!" : (winner.clan ?? winner.name) + " won.") : "Match drawn."
    : "Capture the most territory before time runs out.";
  $("#battle-clock").textContent = match.done ? "Final" : remaining(match.endsAt);

  const leaders = match.players.filter(player => player.team === player.seat)
    .sort((left, right) => right.territory - left.territory);
  $("#battle-scores").replaceChildren(...leaders.map(player => {
    const row = element("div", "", "battle-score");
    row.style.setProperty("--seat-color", player.color);
    const label = (player.clan ?? player.name) + (player.team === self.team ? " (you)" : player.bot ? " (bot)" : "");
    row.append(element("span", label), element("strong", String(player.territory)));
    return row;
  }));
  renderBoard();
  if (match.done && !wasDone) {
    readSchedule();
    refresh();
  }
}

function renderBoard() {
  const match = game.match;
  if (!match) return;
  const width = match.width * cellSize;
  const height = match.height * cellSize;
  if (mapCanvas.width !== width || mapCanvas.height !== height) {
    mapCanvas.width = width;
    mapCanvas.height = height;
  }
  const self = match.players[match.seat - 1];
  context.fillStyle = "#0d202b";
  context.fillRect(0, 0, width, height);
  context.font = "600 11px system-ui";
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const [index, tile] of match.board.entries()) {
    if (!tile) continue;
    const [owner, troops, fort] = tile;
    const player = match.players[owner - 1];
    const x = index % match.width * cellSize;
    const y = Math.floor(index / match.width) * cellSize;
    context.fillStyle = player?.color ?? ((index + Math.floor(index / match.width)) % 2 ? "#344645" : "#3a4c49");
    context.globalAlpha = player && player.team !== self.team ? 0.75 : 1;
    context.fillRect(x + 0.6, y + 0.6, cellSize - 1.2, cellSize - 1.2);
    context.globalAlpha = 1;
    if (player) {
      context.fillStyle = "#101818";
      context.fillText(String(troops), x + cellSize / 2, y + cellSize / 2 + (fort ? 2 : 0));
      if (fort) context.fillRect(x + 9, y + 3, 9, 3);
      if (player.team === self.team && owner !== match.seat) context.fillRect(x + 2, y + cellSize - 5, 4, 3);
    }
    if (index === game.source || index === game.cursor) {
      context.strokeStyle = index === game.source ? "#fff6b0" : "#ffffff";
      context.lineWidth = index === game.source ? 3 : 1.5;
      context.strokeRect(x + 2, y + 2, cellSize - 4, cellSize - 4);
    }
  }
  const cell = match.board[game.cursor];
  const player = cell && match.players[cell[0] - 1];
  const info = !cell ? "Water" : !player ? "Unclaimed territory" :
    (cell[0] === match.seat ? "Your territory" : player.team === self.team ? "Allied territory" : "Enemy territory") +
    " · " + cell[1] + " troops" + (cell[2] ? " · fort" : "");
  const announcement = info + (game.source === game.cursor && game.source !== null ? " · selected" : "");
  if ($("#tile-status").textContent !== announcement) $("#tile-status").textContent = announcement;
  const source = match.board[game.source];
  $("#build-fort").disabled = match.done || source?.[0] !== match.seat || source[1] < 10 || Boolean(source[2]);
}

async function sendMove(body) {
  if (game.sending || !game.match || game.match.done) return;
  game.sending = true;
  game.sequence++;
  const ticket = game.ticket;
  $("#battle-action").textContent = "";
  try {
    const match = await matchCall("/api/matches/play", { ...ticket, ...body });
    if (game.ticket === ticket && arena.open) setMatch(match);
  } catch (error) {
    if (game.ticket === ticket && arena.open) $("#battle-action").textContent = error.message;
  } finally {
    game.sending = false;
  }
}

function chooseTile(index) {
  const match = game.match;
  if (!match || index < 0) return;
  game.cursor = index;
  const tile = match.board[index];
  if (tile && !match.done) {
    if (tile[0] === match.seat) {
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
  const match = game.match;
  if (!match) return;
  const bounds = mapCanvas.getBoundingClientRect();
  const x = Math.min(match.width - 1, Math.floor((event.clientX - bounds.left) * match.width / bounds.width));
  const y = Math.min(match.height - 1, Math.floor((event.clientY - bounds.top) * match.height / bounds.height));
  chooseTile(y * match.width + x);
});

mapCanvas.addEventListener("keydown", (event) => {
  const match = game.match;
  if (!match) return;
  const direction = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
  if (direction) {
    event.preventDefault();
    const x = Math.min(match.width - 1, Math.max(0, game.cursor % match.width + direction[0]));
    const y = Math.min(match.height - 1, Math.max(0, Math.floor(game.cursor / match.width) + direction[1]));
    game.cursor = y * match.width + x;
    renderBoard();
  } else if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    chooseTile(game.cursor);
  }
});

$("#build-fort").addEventListener("click", () => sendMove({ action: "fort", target: game.source }));
$("#battle-close").addEventListener("click", () => arena.close());
arena.addEventListener("close", () => { game.ticket = null; readSchedule(); });
window.addEventListener("hashchange", readSchedule);
setInterval(() => { if (!document.hidden) readSchedule(); }, 4000);
setInterval(() => { if (!document.hidden && !game.match?.done) readMatch(); }, 1800);
setInterval(() => {
  const schedule = matchmaking.schedule;
  if (schedule) {
    const now = Date.now() + matchmaking.offset;
    $("#queue-clock").textContent = remaining(schedule.startsAt);
    if (now >= schedule.startsAt && !document.hidden) readSchedule();
    const auto = matchmaking.auto;
    if (auto && now >= auto.startsAt && !$("#scheduled").hidden && !document.hidden && !arena.open) {
      matchmaking.auto = null;
      if (now < auto.startsAt + schedule.duration) openMatch(auto);
    }
  }
  if (game.match && !game.match.done && arena.open) $("#battle-clock").textContent = remaining(game.match.endsAt);
}, 1000);
readSchedule();
