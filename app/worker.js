const clanCategories = ["Open to all", "Casual", "Competitive"];
const schools = [
  { id: "00000000-0000-4000-8000-000000000001", name: "Waterloo", color: "#ffd54f", secondary: "#000000" },
  { id: "00000000-0000-4000-8000-000000000002", name: "Berkeley", color: "#002676", secondary: "#fdb515" }
];
const defaultClanColor = "#c2f672";

function normalizeClanColor(color) {
  return typeof color === "string" && /^#[a-f0-9]{6}$/i.test(color) ? color.toLowerCase() : null;
}

function clanColor(id, color) {
  return schools.find(school => school.id === id)?.color ?? normalizeClanColor(color) ?? defaultClanColor;
}

const contentTypes = {
  "/index.html": "text/html; charset=utf-8",
  "/style.css": "text/css; charset=utf-8",
  "/client.js": "text/javascript; charset=utf-8",
  "/match-client.js": "text/javascript; charset=utf-8",
  "/sunlit.html": "text/html; charset=utf-8",
  "/review.css": "text/css; charset=utf-8",
  "/sunlit.css": "text/css; charset=utf-8"
};

function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

async function seedSchoolClans(db) {
  const existing = await db.prepare("SELECT COUNT(*) AS count FROM groups WHERE owner_id = '' AND kind = 'clan'").first();
  if (existing.count === schools.length) return;
  await db.batch(schools.map(school => db.prepare(
    "INSERT OR IGNORE INTO groups (id, kind, name, description, category, capacity, owner_id, created_at) VALUES (?, 'clan', ?, '', 'Open to all', 0, '', 0)"
  ).bind(school.id, school.name)));
}

async function list(db, user) {
  await seedSchoolClans(db);
  const [{ results: groups }, { results: members }] = await db.batch([
    db.prepare(`SELECT g.id, g.name, g.description, g.category, g.color, g.join_policy AS joinPolicy,
      g.owner_id = '' AS isSchool, (SELECT COUNT(*) FROM clan_match_wins w WHERE w.clan_id = g.id) AS wins,
      COUNT(m.user_id) AS count, g.owner_id = ? AS isOwner,
      MAX(CASE WHEN m.user_id = ? THEN 1 ELSE 0 END) AS isMember
      FROM groups g LEFT JOIN members m ON m.group_id = g.id
      WHERE g.kind = 'clan' GROUP BY g.id
      ORDER BY count DESC, g.name COLLATE NOCASE ASC, g.id`).bind(user.id, user.id),
    db.prepare(`SELECT m.group_id, m.user_id, m.user_id = ? AS isYou, p.username
      FROM members m LEFT JOIN player_profiles p ON p.user_id = m.user_id
      WHERE m.group_id = (SELECT group_id FROM members WHERE kind = 'clan' AND user_id = ?)`)
      .bind(user.id, user.id)
  ]);
  for (const group of groups) {
    group.color = clanColor(group.id, group.color);
    group.secondary = schools.find(school => school.id === group.id)?.secondary ?? null;
    if (group.isMember) {
      group.members = members.filter(member => member.group_id === group.id).map(member => ({
        display_name: member.username ?? animalName(member.user_id), isYou: member.isYou
      })).sort((left, right) => left.display_name.localeCompare(right.display_name));
    }
  }
  return json({ user: await readProfile(db, user), groups });
}

async function create(db, user, body) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const color = normalizeClanColor(body.color ?? defaultClanColor);
  const joinPolicy = body.joinPolicy ?? "open";
  if (body.kind !== "clan" || !clanCategories.includes(body.category) ||
      !["open", "invite"].includes(joinPolicy) || !color ||
      name.length < 3 || name.length > 36 || description.length > 140) {
    return json({ error: "Check the clan name, description, and settings." }, 400);
  }
  if (schools.some(school => school.name.toLowerCase() === name.toLowerCase())) {
    return json({ error: "That name belongs to a built-in school clan." }, 409);
  }

  const id = crypto.randomUUID();
  const [created] = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO groups (id, kind, name, description, category, capacity, owner_id, created_at, join_policy, color)
      SELECT ?, 'clan', ?, ?, ?, 0, ?, ?, ?, ? WHERE NOT EXISTS
      (SELECT 1 FROM members WHERE kind = 'clan' AND user_id = ?)`)
      .bind(id, name, description, body.category, user.id, Date.now(), joinPolicy, color, user.id),
    db.prepare(`INSERT INTO members (group_id, kind, user_id, display_name)
      SELECT id, kind, ?, ? FROM groups WHERE id = ?`).bind(user.id, user.name, id)
  ]);
  return created.meta.changes ? json({ id }, 201) :
    json({ error: "Leave your current clan first, or choose a unique clan name." }, 409);
}

async function invite(db, user, id, revoke) {
  const code = revoke ? null : crypto.randomUUID().replaceAll("-", "");
  const digest = code ? await sha256Hex(code) : null;
  const result = await db.prepare(
    "UPDATE groups SET invite_hash = ? WHERE id = ? AND kind = 'clan' AND join_policy = 'invite' AND owner_id = ?"
  ).bind(digest, id, user.id).run();
  return result.meta.changes ? json({ code }) : json({ error: "Only the owner can manage invitations." }, 403);
}

async function join(db, user, id, code) {
  const group = await db.prepare("SELECT join_policy FROM groups WHERE id = ? AND kind = 'clan'").bind(id).first();
  if (!group) return json({ error: "That clan is unavailable." }, 404);
  const digest = typeof code === "string" && /^[a-f0-9]{32}$/i.test(code.trim())
    ? await sha256Hex(code.trim().toLowerCase()) : null;
  const result = await db.prepare(`INSERT OR IGNORE INTO members (group_id, kind, user_id, display_name)
    SELECT g.id, g.kind, ?, ? FROM groups g WHERE g.id = ? AND g.kind = 'clan'
    AND (g.join_policy = 'open' OR g.invite_hash = ?)`)
    .bind(user.id, user.name, id, digest).run();
  if (result.meta.changes) return json({ id });
  const member = await db.prepare("SELECT 1 FROM members WHERE group_id = ? AND user_id = ?")
    .bind(id, user.id).first();
  if (member) return json({ id });
  if (group.join_policy === "invite") {
    const valid = await db.prepare("SELECT 1 FROM groups WHERE id = ? AND invite_hash = ?").bind(id, digest).first();
    if (!valid) return json({ error: "Enter a valid invite code from the clan owner." }, 403);
  }
  return json({ error: "You already belong to another clan." }, 409);
}

async function updateClanColor(db, user, id, requestedColor) {
  const color = normalizeClanColor(requestedColor);
  if (!color) return json({ error: "Choose a valid clan color." }, 400);
  const result = await db.prepare("UPDATE groups SET color = ? WHERE id = ? AND kind = 'clan' AND owner_id = ?")
    .bind(color, id, user.id).run();
  return result.meta.changes ? json({ color }) : json({ error: "Only the clan owner can change its color." }, 403);
}

async function leave(db, user, id) {
  await db.batch([
    db.prepare("DELETE FROM members WHERE group_id = ? AND user_id = ? AND kind = 'clan'")
      .bind(id, user.id),
    db.prepare(`UPDATE groups SET owner_id = (SELECT MIN(user_id) FROM members WHERE group_id = ?), invite_hash = NULL
      WHERE id = ? AND kind = 'clan' AND owner_id = ?
      AND EXISTS (SELECT 1 FROM members WHERE group_id = ?)`).bind(id, id, user.id, id),
    db.prepare(`DELETE FROM groups WHERE id = ? AND kind = 'clan' AND owner_id = ?
      AND NOT EXISTS (SELECT 1 FROM members WHERE group_id = ?)`).bind(id, user.id, id)
  ]);
  return json({ id });
}

async function postBody(request, url) {
  if (request.method !== "POST") return json({ error: "Not found." }, 404);
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) return json({ error: "Request origin is invalid." }, 403);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
    return json({ error: "Expected JSON." }, 415);
  }
  const raw = await request.text();
  if (raw.length > 2048) return json({ error: "Request is too large." }, 413);
  try {
    const body = JSON.parse(raw);
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {}
  return json({ error: "Invalid request." }, 400);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/api/")) {
        const user = await identity(request);
        if (!user) return json({ error: "Reload CampusWar with cookies enabled to play as a guest." }, 401);
        if (url.pathname === "/api/world" || url.pathname === "/api/sunlit") {
          const world = url.pathname === "/api/sunlit" ? featuredWorld : classicWorld;
          if (request.method === "GET") return await liveWorld(env.DB, user, null, world);
          const body = await postBody(request, url);
          return body instanceof Response ? body : await liveWorld(env.DB, user, body, world);
        }
        if (url.pathname === "/api/profile") {
          if (request.method === "GET") return json(await readProfile(env.DB, user));
          const body = await postBody(request, url);
          return body instanceof Response ? body : await renamePlayer(env.DB, user, body.name);
        }
        if (url.pathname !== "/api/groups") return json({ error: "Not found." }, 404);
        if (!user.authenticated) return json({ error: "Sign in with ChatGPT to manage clans." }, 403);
        if (request.method === "GET") return await list(env.DB, user);
        const body = await postBody(request, url);
        if (body instanceof Response) return body;
        if (body.action === "create") return await create(env.DB, user, body);
        if (typeof body.id === "string" && /^[a-f0-9-]{36}$/.test(body.id)) {
          if (body.action === "color") return await updateClanColor(env.DB, user, body.id, body.color);
          if (body.action === "join") return await join(env.DB, user, body.id, body.code);
          if (body.action === "invite" || body.action === "revoke-invite") {
            return await invite(env.DB, user, body.id, body.action === "revoke-invite");
          }
          if (body.action === "leave") return await leave(env.DB, user, body.id);
        }
        return json({ error: "Invalid request." }, 400);
      }

      const path = url.pathname === "/" ? "/index.html" : url.pathname === "/sunlit" ? "/sunlit.html" : url.pathname;
      if (!Object.hasOwn(assets, path)) return new Response("Not found", { status: 404 });
      const isPage = path.endsWith(".html");
      const image = path.endsWith(".webp");
      const headers = new Headers({
        "Content-Type": image ? "image/webp" : contentTypes[path] ?? "text/javascript; charset=utf-8",
        "Cache-Control": isPage ? "private, no-store" : "no-cache",
        "X-Content-Type-Options": "nosniff"
      });
      const cookie = isPage ? pageGuestCookie(request) : null;
      if (cookie) headers.append("Set-Cookie", cookie);
      return new Response(image ? Uint8Array.from(atob(assets[path]), char => char.charCodeAt(0)) : assets[path], { headers });
    } catch (error) {
      console.error(error);
      return json({ error: "CampusWar is temporarily unavailable. Try again shortly." }, 503);
    }
  }
};
