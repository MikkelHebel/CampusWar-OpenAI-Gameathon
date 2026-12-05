const worldMap = gameMaps["north-america"];
const tickInterval = 4000;
const presenceInterval = 15_000;
const inactivityLimit = 10 * 60_000;
const scoreInterval = 10 * 60_000;
const humanColorCount = playerColors.length - botNames.length;

function startingWorld(now) {
  const players = botNames.map((name, index) => ({
    name, team: "bot:" + index, color: playerColors[humanColorCount + index], bot: true
  }));
  const board = Array(boardWidth * boardHeight).fill(null);
  for (const cell of worldMap.cells) board[cell] = [0, 0, 0];
  const state = {
    board, players, tick: Math.floor(now / tickInterval),
    scoredAt: Math.floor(now / scoreInterval) * scoreInterval, winnerClan: null
  };
  players.forEach((_, index) => spawnTerritory(state, index + 1));
  return state;
}

function scoreWorld(state, time) {
  const boundary = Math.floor(time / scoreInterval) * scoreInterval;
  if (boundary <= state.scoredAt) return;
  state.scoredAt = boundary;
  state.winnerClan = null;
  const scores = [...territoryScores(state)].sort((left, right) => right[1] - left[1]);
  const leader = scores[0];
  if (!leader || leader[1] === scores[1]?.[1]) return;
  const participant = state.players.find(player =>
    player?.clan && player.team === leader[0] && player.seenAt >= boundary - 90_000);
  state.winnerClan = participant?.clan ?? null;
}

function advanceWorld(state, now) {
  const target = Math.floor(now / tickInterval);
  if (target <= state.tick) return false;
  for (const [index, player] of state.players.entries()) {
    if (!player || player.bot || now - player.seenAt < inactivityLimit) continue;
    for (const tile of state.board) {
      if (tile?.[0] === index + 1) tile.fill(0);
    }
    state.players[index] = null;
  }
  // Skip old idle ticks so the world can recover quickly when players return.
  state.tick = Math.max(state.tick, target - 20);
  while (state.tick < target) {
    state.tick++;
    const alive = new Set();
    for (const tile of state.board) {
      if (!tile?.[0]) continue;
      tile[1] = Math.min(60, tile[1] + 1);
      alive.add(tile[0]);
    }
    for (const [index, player] of state.players.entries()) {
      if (!player?.bot) continue;
      if (!alive.has(index + 1)) spawnTerritory(state, index + 1);
      botTurn(state, index + 1);
    }
    scoreWorld(state, state.tick * tickInterval);
  }
  return true;
}

async function playerClan(db, user) {
  if (!user.authenticated) return null;
  return db.prepare(`SELECT g.id, g.name, g.color FROM members m
    JOIN groups g ON m.group_id = g.id WHERE m.kind = 'clan' AND m.user_id = ?`).bind(user.id).first();
}

function joinWorld(state, user, clan, seat, now) {
  if (seat && state.board.some(tile => tile?.[0] === seat)) return seat;
  const vacancy = state.players.indexOf(null);
  const index = seat ? seat - 1 : vacancy < 0 ? state.players.length : vacancy;
  if (!spawnTerritory(state, index + 1, true)) return 0;
  state.players[index] = {
    id: user.id, clan: clan?.id ?? null, clanName: clan?.name ?? null,
    color: clan ? clanColor(clan.id, clan.color) : playerColors[(index - botNames.length) % humanColorCount],
    team: clan ? "clan:" + clan.id : "player:" + user.id, bot: false,
    seenAt: now, movedAt: 0
  };
  return index + 1;
}

async function worldRow(db, now) {
  const query = db.prepare("SELECT revision, state FROM live_world WHERE id = 1");
  const row = await query.first();
  if (row) return row;
  const start = startingWorld(now);
  await db.prepare("INSERT OR IGNORE INTO live_world (id, state, scored_at) VALUES (1, ?, ?)")
    .bind(JSON.stringify(start), start.scoredAt).run();
  return query.first();
}

async function saveWorld(db, row, state, previousScore) {
  const update = db.prepare(`UPDATE live_world SET revision = revision + 1, state = ?,
    scored_at = ?, winner_clan_id = ? WHERE id = 1 AND revision = ?`)
    .bind(JSON.stringify(state), state.scoredAt, state.winnerClan, row.revision);
  if (previousScore === state.scoredAt || !state.winnerClan) return (await update.run()).meta.changes;
  const [result] = await db.batch([
    update,
    db.prepare(`INSERT OR IGNORE INTO clan_match_wins (map_id, starts_at, clan_id)
      SELECT 'live', scored_at, winner_clan_id FROM live_world
      WHERE id = 1 AND scored_at = ? AND winner_clan_id IS NOT NULL`).bind(state.scoredAt)
  ]);
  return result.meta.changes;
}

async function worldView(db, state, user, seat, now, revision) {
  const ids = state.players.filter(player => player && !player.bot).map(player => player.id);
  const { results } = ids.length ? await db.prepare(`SELECT user_id, username FROM player_profiles
    WHERE user_id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all() : { results: [] };
  const names = new Map(results.map(row => [row.user_id, row.username]));
  const teams = new Map();
  const scores = territoryScores(state);
  const players = [];
  for (const [index, player] of state.players.entries()) {
    if (!player) continue;
    if (!teams.has(player.team)) teams.set(player.team, index + 1);
    players.push({
      seat: index + 1, team: teams.get(player.team), color: player.color, bot: player.bot,
      name: player.bot ? player.name : names.get(player.id) ?? animalName(player.id),
      clan: user.authenticated ? player.clanName : schools.find(school => school.id === player.clan)?.name,
      territory: scores.get(player.team) ?? 0
    });
  }

  return json({
    width: boardWidth, height: boardHeight, board: state.board, players, seat, now, revision,
    nextScoreAt: (Math.floor(now / scoreInterval) + 1) * scoreInterval,
    hasLand: state.board.some(tile => tile?.[0] === seat && seat > 0)
  });
}

async function liveWorld(db, user, action) {
  const now = Date.now();
  const clan = action?.action === "join" ? await playerClan(db, user) : null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await worldRow(db, now);
    const state = JSON.parse(row.state);
    const previousScore = state.scoredAt;
    let dirty = advanceWorld(state, now);
    let seat = state.players.findIndex(player => player?.id === user.id) + 1;
    const player = state.players[seat - 1];

    if (action?.action === "join") {
      const startingSeat = seat;
      const wasAlive = seat > 0 && state.board.some(tile => tile?.[0] === seat);
      seat = joinWorld(state, user, clan, seat, now);
      if (!seat) return json({ error: "There is no room to spawn yet. Try again when land opens up." }, 409);
      dirty ||= startingSeat !== seat || !wasAlive;
    } else if (action) {
      if (!seat) return json({ error: "Join the battle before moving troops." }, 403);
      if (now - player.movedAt < 650) return json({ error: "Wait a moment before moving again." }, 429);
      let error;
      if (action.action === "move" && Number.isInteger(action.source) && Number.isInteger(action.target)) {
        error = deployTroops(state, seat, action.source, action.target);
      } else if (action.action === "fort" && Number.isInteger(action.target)) {
        error = buildFort(state, seat, action.target);
      } else {
        return json({ error: "Choose a valid move." }, 400);
      }
      if (error) return json({ error }, 409);
      player.movedAt = now;
      player.seenAt = now;
      dirty = true;
    }
    if (player && now - player.seenAt >= presenceInterval) {
      player.seenAt = now;
      dirty = true;
    }

    if (dirty && !await saveWorld(db, row, state, previousScore)) continue;
    return worldView(db, state, user, seat, now, row.revision + Number(dirty));
  }
  return json({ error: "The battlefield changed. Try again." }, 409);
}
