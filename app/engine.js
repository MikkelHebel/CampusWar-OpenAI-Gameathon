const lobbyInterval = 60_000;
const matchDuration = 120_000;
const tickInterval = 4_000;
const maxHumans = 8;
const playerColors = ["#c2f672", "#fa7d87", "#7bd2ff", "#d4a3ff", "#ffc66b", "#6de4bf",
  "#ff9dd9", "#eeee91", "#ff9b71", "#9fbbff", "#d7cebd", "#7ed4a2"];

function nextMatch(now) {
  return (Math.floor(now / lobbyInterval) + 1) * lobbyInterval;
}

function roundBoard(map, entries, start) {
  const teamColors = new Map();
  const players = entries.map((entry, i) => {
    if (entry.clan_id && !teamColors.has(entry.clan_id)) {
      teamColors.set(entry.clan_id, clanColor(entry.clan_id, entry.clan_color));
    }
    return {
      id: entry.user_id, name: entry.display_name, clan: entry.clan_id, clanName: entry.clan_name,
      team: entry.clan_id ? "clan:" + entry.clan_id : "seat:" + i,
      color: teamColors.get(entry.clan_id) ?? playerColors[i], bot: false, movedAt: 0
    };
  });
  for (let i = 0; i < 4; i++) {
    const seat = players.length;
    players.push({ name: ["Flint", "Moss", "Cinder", "Reef"][i], team: "seat:" + seat,
      color: playerColors[seat], bot: true, movedAt: 0 });
  }
  const board = Array(boardWidth * boardHeight).fill(null);
  for (const cell of map.cells) board[cell] = [0, 0, 0];

  const distance = (a, b) => Math.abs(a % boardWidth - b % boardWidth) +
    Math.abs(Math.floor(a / boardWidth) - Math.floor(b / boardWidth));
  const candidates = map.cells.filter(cell => gridNeighbors(cell).filter(n => board[n]).length >= 3);
  const spawns = [candidates[Math.floor(start / lobbyInterval) % candidates.length]];
  while (spawns.length < players.length) {
    let chosen = null;
    let best = -1;
    for (const cell of candidates) {
      const value = Math.min(...spawns.map(other => distance(other, cell)));
      if (value > best) { chosen = cell; best = value; }
    }
    spawns.push(chosen);
  }
  for (const [i, cell] of spawns.entries()) {
    board[cell] = [i + 1, 20, 0];
    const flank = gridNeighbors(cell).find(adjacent => board[adjacent]?.[0] === 0 && !spawns.includes(adjacent));
    if (flank !== undefined) board[flank] = [i + 1, 6, 0];
  }
  return { board, players, tick: 0, done: false, winner: null };
}

function allied(state, seat, owner) {
  return owner > 0 && state.players[seat - 1].team === state.players[owner - 1].team;
}

function canReach(state, seat, source, target) {
  const queue = [source];
  const visited = new Set(queue);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    for (const neighbor of gridNeighbors(queue[cursor])) {
      const tile = state.board[neighbor];
      if (!tile || visited.has(neighbor)) continue;
      if (neighbor === target) return true;
      if (allied(state, seat, tile[0])) { visited.add(neighbor); queue.push(neighbor); }
    }
  }
  return false;
}

function deployTroops(state, seat, source, target) {
  const origin = state.board[source];
  const destination = state.board[target];
  if (!origin || !destination || origin[0] !== seat || source === target || origin[1] < 3) {
    return "Select one of your tiles with at least 3 troops, then choose a destination.";
  }
  if (destination[0] !== seat && allied(state, seat, destination[0])) {
    return "Allied territory can be crossed, but troops must end on your own tile or a target you can capture.";
  }
  if (!canReach(state, seat, source, target)) return "The target must touch connected friendly territory.";

  const strength = Math.floor(origin[1] / 2);
  origin[1] -= strength;
  if (destination[0] === seat) {
    destination[1] = Math.min(60, destination[1] + strength);
  } else {
    const defense = destination[1] + destination[2] * 4;
    if (strength > defense) {
      state.board[target] = [seat, strength - defense, 0];
    } else {
      destination[1] = Math.max(0, destination[1] - strength);
    }
  }
  return null;
}

function buildFort(state, seat, target) {
  const tile = state.board[target];
  if (!tile || tile[0] !== seat) return "You can only build on territory you own.";
  if (tile[2] || tile[1] < 10) return "A fort costs 10 troops. Each tile can hold one fort.";
  tile[1] -= 10;
  tile[2] = 1;
  return null;
}

function territoryScores(state) {
  const scores = new Map();
  for (const tile of state.board) {
    if (!tile?.[0]) continue;
    const player = state.players[tile[0] - 1];
    scores.set(player.team, (scores.get(player.team) ?? 0) + 1);
  }
  return scores;
}

function finishMatch(state) {
  const ranked = [...territoryScores(state)].sort((left, right) => right[1] - left[1]);
  state.done = true;
  state.winner = ranked.length && ranked[0][1] !== ranked[1]?.[1] ? ranked[0][0] : null;
}

function botTurn(state, seat) {
  let best = null;
  for (const [cell, tile] of state.board.entries()) {
    if (!tile || tile[0] !== seat || tile[1] < 4) continue;
    for (const target of gridNeighbors(cell)) {
      const other = state.board[target];
      if (!other || allied(state, seat, other[0])) continue;
      const strength = Math.floor(tile[1] / 2);
      if (strength <= other[1] + other[2] * 4) continue;
      const score = (other[0] ? 40 : 0) + strength - other[1] + ((target + state.tick * 3) % 7);
      if (!best || best.score < score) best = { cell, target, score };
    }
  }
  if (best) deployTroops(state, seat, best.cell, best.target);
}

function advanceRound(state, elapsed) {
  const due = Math.min(Math.floor(elapsed / tickInterval), matchDuration / tickInterval);
  while (!state.done && state.tick < due) {
    state.tick++;
    for (const tile of state.board) {
      if (tile?.[0]) tile[1] = Math.min(60, tile[1] + 1);
    }
    for (const [index, player] of state.players.entries()) {
      if (player.bot) botTurn(state, index + 1);
    }
    if (territoryScores(state).size <= 1) finishMatch(state);
  }
  if (!state.done && elapsed >= matchDuration) finishMatch(state);
}
