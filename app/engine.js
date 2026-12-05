const playerColors = ["#c2f672", "#fa7d87", "#7bd2ff", "#d4a3ff", "#ffc66b", "#6de4bf",
  "#ff9dd9", "#eeee91", "#ff9b71", "#9fbbff", "#d7cebd", "#7ed4a2"];

const botNames = ["Flint", "Moss", "Cinder", "Reef"];

function spawnTerritory(state, seat, allowBotLand = false) {
  const occupied = [];
  const distance = Array(state.board.length).fill(Infinity);
  for (const [cell, tile] of state.board.entries()) {
    if (tile?.[0]) {
      distance[cell] = 0;
      occupied.push(cell);
    }
  }
  for (let i = 0; i < occupied.length; i++) {
    for (const next of gridNeighbors(occupied[i], state.width, state.height)) {
      if (!state.board[next] || distance[next] !== Infinity) continue;
      distance[next] = distance[occupied[i]] + 1;
      occupied.push(next);
    }
  }

  let target = -1;
  let best = -Infinity;
  for (const [cell, tile] of state.board.entries()) {
    if (!tile) continue;
    const [owner, troops] = tile;
    if (owner && (!allowBotLand || !state.players[owner - 1]?.bot)) continue;
    const neighbors = gridNeighbors(cell, state.width, state.height).filter(next => state.board[next]).length;
    const score = owner ? -10 - troops + neighbors : Math.min(30, distance[cell]) * 4 + neighbors;
    if (score > best) { best = score; target = cell; }
  }
  if (target < 0) return false;
  state.board[target] = [seat, 20, 0];
  const flank = gridNeighbors(target, state.width, state.height).find(next => state.board[next]?.[0] === 0);
  if (flank !== undefined) state.board[flank] = [seat, 6, 0];
  return true;
}

function allied(state, seat, owner) {
  return owner > 0 && state.players[seat - 1].team === state.players[owner - 1].team;
}

function canReach(state, seat, source, target) {
  const queue = [source];
  const visited = new Set(queue);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    for (const neighbor of gridNeighbors(queue[cursor], state.width, state.height)) {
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

function botTurn(state, seat) {
  let best = null;
  for (const [cell, tile] of state.board.entries()) {
    if (!tile || tile[0] !== seat || tile[1] < 4) continue;
    for (const target of gridNeighbors(cell, state.width, state.height)) {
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
