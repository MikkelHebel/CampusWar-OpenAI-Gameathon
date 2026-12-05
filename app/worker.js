const contentTypes = {
  "/index.html": "text/html; charset=utf-8",
  "/style.css": "text/css; charset=utf-8",
  "/client.js": "text/javascript; charset=utf-8",
  "/match-client.js": "text/javascript; charset=utf-8",
  "/sunlit.html": "text/html; charset=utf-8",
  "/review.css": "text/css; charset=utf-8",
  "/sunlit.css": "text/css; charset=utf-8"
};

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
        return await handleClans(request, url, env.DB, user);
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
