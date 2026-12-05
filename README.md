# Campus Front

One live browser territory game shared by Waterloo and Berkeley players. Requires Node 22 or newer.

    npm ci
    npm run dev

Open http://localhost:4173 or use the host computer's LAN address from another device. The server listens on all interfaces by default. Set HOST or PORT to change the listener. A public deployment needs one running instance behind an HTTPS reverse proxy that forwards WebSocket upgrades on /live. All players must reach the same instance.

Choose a campus. Click a neutral tile along a shared edge to claim it. Three net attacking clicks capture enemy land. A defending click cancels one point. Water blocks travel and both home tiles are permanent. Drag to pan, scroll to zoom, or use the map controls. The map also supports arrow keys and Enter.

World state lives in server memory. Browser refreshes and reconnects receive the current snapshot. Restarting the server resets the world. The player's browser remembers its team.

    npm test
    npm run test:load

The load test starts its own temporary arena. The playable map, server and tests run without external services. To regenerate terrain and relief, check out the upstream revision in licenses/MAP.md, install Python with Pillow and NumPy, and run tools/crop_map.py with that checkout path. The generated files are included.

The source download in the footer packages this running version. See LICENSE and licenses/MAP.md.

With the lobby or game open, each campus starts with three bots. Each bot attempts one legal capture or defense per second. Human arrivals replace bots, and up to three bots can fill the smaller team as attendance changes. The lobby reports bots separately. Bot activity pauses while nobody is connected.
