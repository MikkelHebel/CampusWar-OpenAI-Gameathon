const categories = {
  lobby: ["Casual", "Competitive", "Playtest"],
  clan: ["Open to all", "Casual", "Competitive"]
};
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
  "/match-client.js": "text/javascript; charset=utf-8"
};

function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function identity(request) {
  const id = request.headers.get("oai-authenticated-user-id");
  if (!id) return null;
  let name = request.headers.get("oai-authenticated-user-full-name");
  if (name && request.headers.get("oai-authenticated-user-full-name-encoding") === "percent-encoded-utf-8") {
    try { name = decodeURIComponent(name); } catch { name = null; }
  }
  return { id, name: (name?.trim() || "Player").slice(0, 40) };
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
  await settleExpiredMatches(db, Date.now());
  const [{ results: groups }, { results: members }] = await db.batch([
    db.prepare(`SELECT g.id, g.kind, g.name, g.description, g.category, g.color,
      CASE WHEN g.kind = 'lobby' THEN g.capacity END AS capacity, g.join_policy AS joinPolicy,
      g.owner_id = '' AS isSchool,
      (SELECT COUNT(*) FROM clan_match_wins w WHERE w.clan_id = g.id) AS wins,
      COUNT(m.user_id) AS count, g.owner_id = ? AS isOwner,
      MAX(CASE WHEN m.user_id = ? THEN 1 ELSE 0 END) AS isMember
      FROM groups g LEFT JOIN members m ON g.id = m.group_id
      GROUP BY g.id ORDER BY g.kind,
        CASE WHEN g.kind = 'clan' THEN COUNT(m.user_id) END DESC,
        CASE WHEN g.kind = 'clan' THEN g.name END COLLATE NOCASE ASC,
        isMember DESC, g.created_at DESC, g.id`).bind(user.id, user.id),
    db.prepare(`SELECT group_id, display_name, user_id = ? AS isYou
      FROM members WHERE group_id IN (SELECT group_id FROM members WHERE user_id = ?)
      ORDER BY display_name COLLATE NOCASE`).bind(user.id, user.id)
  ]);
  for (const group of groups) {
    if (group.kind === "clan") {
      group.color = clanColor(group.id, group.color);
      group.secondary = schools.find(school => school.id === group.id)?.secondary ?? null;
    }
    if (group.isMember) group.members = members.filter(member => member.group_id === group.id);
  }
  return json({ user: { name: user.name }, groups });
}

async function create(db, user, body) {
  const { kind, category } = body;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const isClan = kind === "clan";
  const capacity = isClan ? 0 : Number(body.capacity);
  const color = isClan ? normalizeClanColor(body.color ?? defaultClanColor) : null;
  const joinPolicy = isClan ? body.joinPolicy ?? "open" : "open";
  if (!Object.hasOwn(categories, kind) || !categories[kind].includes(category) ||
      !["open", "invite"].includes(joinPolicy) ||
      name.length < 3 || name.length > 36 || description.length > 140 ||
      (isClan && !color) || (!isClan && ![2, 4, 8, 12].includes(capacity))) {
    return json({ error: "Check the name, description, category, and settings." }, 400);
  }

  if (isClan && schools.some(school => school.name.toLowerCase() === name.toLowerCase())) {
    return json({ error: "That name belongs to a built-in school clan." }, 409);
  }

  const id = crypto.randomUUID();
  const [created] = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO groups (id, kind, name, description, category, capacity, owner_id, created_at, join_policy, color)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS
      (SELECT 1 FROM members WHERE kind = ? AND user_id = ?)`)
      .bind(id, kind, name, description, category, capacity, user.id, Date.now(), joinPolicy, color, kind, user.id),
    db.prepare(`INSERT INTO members (group_id, kind, user_id, display_name)
      SELECT id, kind, ?, ? FROM groups WHERE id = ?`).bind(user.id, user.name, id)
  ]);
  return created.meta.changes ? json({ id }, 201) :
    json({ error: "Leave your current group first, or choose a unique clan name." }, 409);
}

async function hashCode(code) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function invite(db, user, id, revoke) {
  const code = revoke ? null : crypto.randomUUID().replaceAll("-", "");
  const digest = code ? await hashCode(code) : null;
  const result = await db.prepare(
    "UPDATE groups SET invite_hash = ? WHERE id = ? AND kind = 'clan' AND join_policy = 'invite' AND owner_id = ?"
  ).bind(digest, id, user.id).run();
  return result.meta.changes ? json({ code }) : json({ error: "Only the owner can manage invitations." }, 403);
}

async function join(db, user, id, code) {
  const group = await db.prepare("SELECT join_policy FROM groups WHERE id = ?").bind(id).first();
  if (!group) return json({ error: "This group is closed." }, 404);
  const digest = typeof code === "string" && /^[a-f0-9]{32}$/i.test(code.trim())
    ? await hashCode(code.trim().toLowerCase()) : null;
  const result = await db.prepare(`INSERT OR IGNORE INTO members (group_id, kind, user_id, display_name)
    SELECT g.id, g.kind, ?, ? FROM groups g WHERE g.id = ?
    AND (g.join_policy = 'open' OR g.invite_hash = ?)
    AND (g.kind = 'clan' OR (SELECT COUNT(*) FROM members WHERE group_id = g.id) < g.capacity)`)
    .bind(user.id, user.name, id, digest).run();
  if (result.meta.changes) return json({ id });
  const member = await db.prepare("SELECT 1 FROM members WHERE group_id = ? AND user_id = ?")
    .bind(id, user.id).first();
  if (member) return json({ id });
  if (group.join_policy === "invite") {
    const valid = await db.prepare("SELECT 1 FROM groups WHERE id = ? AND invite_hash = ?").bind(id, digest).first();
    if (!valid) return json({ error: "Enter a valid invite code from the clan owner." }, 403);
  }
  return json({ error: "This group is full or closed, or you already belong to another one." }, 409);
}

async function updateClanColor(db, user, id, requestedColor) {
  const color = normalizeClanColor(requestedColor);
  if (!color) return json({ error: "Choose a valid clan color." }, 400);
  const result = await db.prepare("UPDATE groups SET color = ? WHERE id = ? AND kind = 'clan' AND owner_id = ?")
    .bind(color, id, user.id).run();
  return result.meta.changes ? json({ color }) : json({ error: "Only the clan owner can change its color." }, 403);
}

async function leave(db, user, id) {
  // Hosts close their own lobby. A clan passes to another member when its founder leaves.
  await db.batch([
    db.prepare(`DELETE FROM members WHERE group_id = ? AND
      (user_id = ? OR EXISTS (SELECT 1 FROM groups WHERE id = ? AND kind = 'lobby' AND owner_id = ?))`)
      .bind(id, user.id, id, user.id),
    db.prepare(`UPDATE groups SET owner_id = (SELECT MIN(user_id) FROM members WHERE group_id = ?), invite_hash = NULL
      WHERE id = ? AND kind = 'clan' AND owner_id = ?
      AND EXISTS (SELECT 1 FROM members WHERE group_id = ?)`).bind(id, id, user.id, id),
    db.prepare(`DELETE FROM groups WHERE id = ? AND owner_id = ?
      AND NOT EXISTS (SELECT 1 FROM members WHERE group_id = ?)`).bind(id, user.id, id)
  ]);
  return json({ id });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/api/")) {
        const user = identity(request);
        if (!user) return json({ error: "Sign in with ChatGPT to continue." }, 401);
        if (["/api/matches", "/api/matches/queue", "/api/matches/play"].includes(url.pathname)) {
          return await routeMatches(request, env.DB, user, url);
        }
        if (request.method === "GET" && url.pathname === "/api/groups") return await list(env.DB, user);
        if (request.method !== "POST" || url.pathname !== "/api/groups") return json({ error: "Not found." }, 404);
        if (request.headers.get("Origin") && request.headers.get("Origin") !== url.origin) {
          return json({ error: "Request origin is invalid." }, 403);
        }
        if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
          return json({ error: "Expected JSON." }, 415);
        }
        const raw = await request.text();
        if (raw.length > 2048) return json({ error: "Request is too large." }, 413);
        let body;
        try { body = JSON.parse(raw); } catch { return json({ error: "Invalid request." }, 400); }
        if (!body || typeof body !== "object") return json({ error: "Invalid request." }, 400);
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

      const path = url.pathname === "/" ? "/index.html" : url.pathname;
      if (!Object.hasOwn(contentTypes, path)) return new Response("Not found", { status: 404 });
      return new Response(assets[path], {
        headers: {
          "Content-Type": contentTypes[path],
          "Cache-Control": "no-cache",
          "X-Content-Type-Options": "nosniff"
        }
      });
    } catch (error) {
      console.error(error);
      return json({ error: "Gameathon is temporarily unavailable. Try again shortly." }, 503);
    }
  }
};
