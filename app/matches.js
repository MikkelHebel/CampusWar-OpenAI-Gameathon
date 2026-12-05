function matchesResponse(state, seat, mapId, startsAt, now, authenticated) {
  const owners = new Map();
  const scores = territoryScores(state);
  const players = state.players.map((player, index) => {
    if (!owners.has(player.team)) owners.set(player.team, index + 1);
    const clan = authenticated ? player.clanName : schools.find(school => school.id === player.clan)?.name;
    return { seat: index + 1, team: owners.get(player.team), name: player.bot ? player.name : animalName(player.id),
      clan, color: player.color, bot: player.bot, territory: scores.get(player.team) ?? 0 };
  });
  return json({ mapId, name: gameMaps[mapId].name, startsAt, now,
    endsAt: startsAt + matchDuration, width: boardWidth, height: boardHeight, board: state.board,
    seat, players, done: state.done, winner: owners.get(state.winner) ?? null });
}

async function scheduledRooms(db, user, now) {
  const startsAt = nextMatch(now);
  const [{ results: counts }, { results: tickets }] = await db.batch([
    db.prepare("SELECT map_id, COUNT(*) AS count FROM match_entries WHERE starts_at = ? GROUP BY map_id").bind(startsAt),
    db.prepare(`SELECT e.map_id AS mapId, e.starts_at AS startsAt, COALESCE(m.finished, 0) AS finished
      FROM match_entries e LEFT JOIN matches m ON e.starts_at = m.starts_at AND e.map_id = m.map_id
      WHERE e.user_id = ? AND e.starts_at BETWEEN ? AND ? ORDER BY e.starts_at DESC LIMIT 8`)
      .bind(user.id, now - matchDuration * 2, startsAt)
  ]);
  const rooms = Object.entries(gameMaps).map(([mapId, map]) => ({
    mapId, name: map.name, count: counts.find(row => row.map_id === mapId)?.count ?? 0
  }));
  return json({ now, startsAt, duration: matchDuration, capacity: maxHumans, rooms, tickets });
}

async function adjustQueue(db, user, action, mapId, startsAt, now) {
  if (startsAt !== nextMatch(now)) return json({ error: "That lobby just started. Try the next one." }, 409);
  if (action === "unqueue") {
    await db.prepare("DELETE FROM match_entries WHERE user_id = ? AND starts_at = ?").bind(user.id, startsAt).run();
    return json({ ok: true });
  }

  const result = await db.prepare(`INSERT INTO match_entries (starts_at, user_id, map_id, display_name, clan_id, clan_name, clan_color)
    SELECT ?, ?, ?, ?, g.id, g.name, g.color FROM (SELECT 1) seed
    LEFT JOIN members m ON m.user_id = ? AND m.kind = 'clan'
    LEFT JOIN groups g ON m.group_id = g.id
    WHERE (SELECT COUNT(*) FROM match_entries WHERE map_id = ? AND starts_at = ? AND user_id <> ?) < ?
    ON CONFLICT (starts_at, user_id) DO UPDATE SET map_id = excluded.map_id,
      display_name = excluded.display_name, clan_id = excluded.clan_id, clan_name = excluded.clan_name, clan_color = excluded.clan_color`)
    .bind(startsAt, user.id, mapId, user.name, user.id, mapId, startsAt, user.id, maxHumans).run();
  return result.meta.changes ? json({ ok: true }) : json({ error: "That match is full." }, 409);
}

async function loadMatch(db, mapId, startsAt) {
  let match = await db.prepare("SELECT revision, state, finished FROM matches WHERE map_id = ? AND starts_at = ?")
    .bind(mapId, startsAt).first();
  if (match) return match;
  const { results: entries } = await db.prepare(
    "SELECT user_id, display_name, clan_id, clan_name, clan_color FROM match_entries WHERE map_id = ? AND starts_at = ? ORDER BY user_id"
  ).bind(mapId, startsAt).all();
  if (!entries.length) return null;
  const initial = roundBoard(gameMaps[mapId], entries, startsAt);
  await db.prepare("INSERT OR IGNORE INTO matches (map_id, starts_at, state) VALUES (?, ?, ?)")
    .bind(mapId, startsAt, JSON.stringify(initial)).run();
  match = await db.prepare("SELECT revision, state, finished FROM matches WHERE map_id = ? AND starts_at = ?")
    .bind(mapId, startsAt).first();
  return match;
}

async function saveMatch(db, mapId, startsAt, revision, snapshot) {
  const winnerClan = snapshot.players.find(player => player.team === snapshot.winner)?.clan ?? null;
  const update = db.prepare(`UPDATE matches SET revision = revision + 1, state = ?, finished = ?, winner_clan_id = ?
    WHERE map_id = ? AND starts_at = ? AND revision = ? AND finished = 0`)
    .bind(JSON.stringify(snapshot), Number(snapshot.done), winnerClan, mapId, startsAt, revision);
  if (!snapshot.done) return (await update.run()).meta.changes;

  const [result] = await db.batch([
    update,
    db.prepare(`INSERT OR IGNORE INTO clan_match_wins (map_id, starts_at, clan_id)
      SELECT map_id, starts_at, winner_clan_id FROM matches
      WHERE map_id = ? AND starts_at = ? AND finished = 1 AND winner_clan_id IS NOT NULL`).bind(mapId, startsAt)
  ]);
  return result.meta.changes;
}

async function settleExpiredMatches(db, now) {
  const { results } = await db.prepare(`SELECT map_id, starts_at, revision, state FROM matches
    WHERE finished = 0 AND starts_at <= ? ORDER BY starts_at LIMIT 5`).bind(now - matchDuration).all();
  for (const row of results) {
    const state = JSON.parse(row.state);
    advanceRound(state, now - row.starts_at);
    await saveMatch(db, row.map_id, row.starts_at, row.revision, state);
  }
}

async function play(db, user, mapId, startsAt, body) {
  const now = Date.now();
  if (startsAt > now) return json({ error: "The match hasn’t started yet." }, 409);
  const entry = await db.prepare("SELECT 1 FROM match_entries WHERE map_id = ? AND starts_at = ? AND user_id = ?")
    .bind(mapId, startsAt, user.id).first();
  if (!entry) return json({ error: "Join the lobby before the start time to play." }, 403);

  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await loadMatch(db, mapId, startsAt);
    if (!row) return json({ error: "That match is unavailable." }, 404);
    const state = JSON.parse(row.state);
    const seat = state.players.findIndex(player => player.id === user.id) + 1;
    if (!seat) return json({ error: "Your seat is unavailable." }, 403);
    advanceRound(state, now - startsAt);
    let error = null;
    if (body && !state.done) {
      const player = state.players[seat - 1];
      if (now - player.movedAt < 650) return json({ error: "Wait a moment before moving again." }, 429);
      if (body.action === "move" && Number.isInteger(body.source) && Number.isInteger(body.target)) {
        error = deployTroops(state, seat, body.source, body.target);
      } else if (body.action === "fort" && Number.isInteger(body.target)) {
        error = buildFort(state, seat, body.target);
      } else {
        return json({ error: "Invalid move." }, 400);
      }
      if (!error) {
        player.movedAt = now;
        if (territoryScores(state).size <= 1) finishMatch(state);
      }
    }
    if (error) return json({ error }, 409);
    if (!row.finished && (state.done || body || JSON.stringify(state) !== row.state)) {
      if (!await saveMatch(db, mapId, startsAt, row.revision, state)) continue;
    }
    return matchesResponse(state, seat, mapId, startsAt, now, user.authenticated);
  }

  return json({ error: "The match changed. Try again." }, 409);
}

async function routeMatches(request, db, user, url) {
  const now = Date.now();
  if (request.method === "GET" && url.pathname === "/api/matches") return scheduledRooms(db, user, now);
  let body = null;
  if (request.method === "POST") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) return json({ error: "Request origin is invalid." }, 403);
    if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
      return json({ error: "Expected JSON." }, 415);
    }
    const raw = await request.text();
    if (raw.length > 1024) return json({ error: "Request is too large." }, 413);
    try { body = JSON.parse(raw); } catch { return json({ error: "Invalid request." }, 400); }
    if (!body || typeof body !== "object") return json({ error: "Invalid request." }, 400);
  } else if (request.method !== "GET") {
    return json({ error: "Not found." }, 404);
  }
  const mapId = body?.mapId ?? url.searchParams.get("map");
  const startsAt = Number(body?.startsAt ?? url.searchParams.get("start"));
  if (!Object.hasOwn(gameMaps, mapId) || !Number.isSafeInteger(startsAt) ||
      startsAt <= 0 || startsAt % lobbyInterval !== 0) return json({ error: "Invalid match." }, 400);
  if (url.pathname === "/api/matches/queue" && ["queue", "unqueue"].includes(body?.action)) {
    return adjustQueue(db, user, body.action, mapId, startsAt, now);
  }
  if (url.pathname === "/api/matches/play") return play(db, user, mapId, startsAt, body);
  return json({ error: "Not found." }, 404);
}
