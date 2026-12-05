const renameInterval = 10 * 60_000;

async function readProfile(db, user, now = Date.now()) {
  const row = await db.prepare("SELECT username, changed_at FROM player_profiles WHERE user_id = ?")
    .bind(user.id).first();
  return {
    name: row?.username ?? user.name,
    authenticated: user.authenticated,
    nextChangeAt: row ? row.changed_at + renameInterval : 0,
    now
  };
}

async function renamePlayer(db, user, requestedName) {
  const name = typeof requestedName === "string" ? requestedName.trim().replace(/ +/g, " ") : "";
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _.-]{2,23}$/u.test(name)) {
    return json({ error: "Use 3–24 characters: letters, numbers, spaces, periods, underscores, or hyphens." }, 400);
  }
  const now = Date.now();
  const current = await readProfile(db, user, now);
  if (current.name === name) return json(current);
  const result = await db.prepare(`INSERT INTO player_profiles (user_id, username, changed_at)
    VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET
    username = excluded.username, changed_at = excluded.changed_at
    WHERE player_profiles.changed_at <= ?`)
    .bind(user.id, name, now, now - renameInterval).run();
  const profile = await readProfile(db, user, now);
  return result.meta.changes ? json(profile) : json({
    error: "You can change your username once every 10 minutes.",
    profile
  }, 429);
}
