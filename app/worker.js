const categories = {
  lobby: ["Casual", "Competitive", "Playtest"],
  clan: ["Open to all", "Casual", "Competitive"]
};
const contentTypes = {
  "/index.html": "text/html; charset=utf-8",
  "/style.css": "text/css; charset=utf-8",
  "/client.js": "text/javascript; charset=utf-8"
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

async function list(db, user) {
  const [{ results: groups }, { results: members }] = await db.batch([
    db.prepare(`SELECT g.id, g.kind, g.name, g.description, g.category, g.capacity,
      COUNT(m.user_id) AS count, g.owner_id = ? AS isOwner,
      MAX(CASE WHEN m.user_id = ? THEN 1 ELSE 0 END) AS isMember
      FROM groups g LEFT JOIN members m ON g.id = m.group_id
      GROUP BY g.id ORDER BY isMember DESC, g.created_at DESC LIMIT 200`).bind(user.id, user.id),
    db.prepare(`SELECT group_id, display_name, user_id = ? AS isYou
      FROM members WHERE group_id IN (SELECT group_id FROM members WHERE user_id = ?)
      ORDER BY display_name COLLATE NOCASE`).bind(user.id, user.id)
  ]);
  for (const group of groups) {
    if (group.isMember) group.members = members.filter(member => member.group_id === group.id);
  }
  return json({ user: { name: user.name }, groups });
}

async function create(db, user, body) {
  const { kind, category } = body;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const capacity = kind === "lobby" ? Number(body.capacity) : 24;
  if (!Object.hasOwn(categories, kind) || !categories[kind].includes(category) ||
      name.length < 3 || name.length > 36 || description.length > 140 ||
      ![2, 4, 8, 12, 24].includes(capacity) || (kind === "lobby" && capacity === 24)) {
    return json({ error: "Check the name, description, category, and capacity." }, 400);
  }

  const id = crypto.randomUUID();
  const [created] = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO groups (id, kind, name, description, category, capacity, owner_id, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS
      (SELECT 1 FROM members WHERE kind = ? AND user_id = ?)`)
      .bind(id, kind, name, description, category, capacity, user.id, Date.now(), kind, user.id),
    db.prepare(`INSERT INTO members (group_id, kind, user_id, display_name)
      SELECT id, kind, ?, ? FROM groups WHERE id = ?`).bind(user.id, user.name, id)
  ]);
  return created.meta.changes ? json({ id }, 201) :
    json({ error: "Leave your current group first, or choose a unique clan name." }, 409);
}

async function join(db, user, id) {
  const result = await db.prepare(`INSERT OR IGNORE INTO members (group_id, kind, user_id, display_name)
    SELECT g.id, g.kind, ?, ? FROM groups g WHERE g.id = ?
    AND (SELECT COUNT(*) FROM members WHERE group_id = g.id) < g.capacity`)
    .bind(user.id, user.name, id).run();
  if (result.meta.changes) return json({ id });
  const member = await db.prepare("SELECT 1 FROM members WHERE group_id = ? AND user_id = ?")
    .bind(id, user.id).first();
  return member ? json({ id }) : json({ error: "This group is full or closed, or you already belong to another one." }, 409);
}

async function leave(db, user, id) {
  // Hosts close their own lobby. A clan passes to another member when its founder leaves.
  await db.batch([
    db.prepare(`DELETE FROM members WHERE group_id = ? AND
      (user_id = ? OR EXISTS (SELECT 1 FROM groups WHERE id = ? AND kind = 'lobby' AND owner_id = ?))`)
      .bind(id, user.id, id, user.id),
    db.prepare(`UPDATE groups SET owner_id = (SELECT MIN(user_id) FROM members WHERE group_id = ?)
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
          if (body.action === "join") return await join(env.DB, user, body.id);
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
