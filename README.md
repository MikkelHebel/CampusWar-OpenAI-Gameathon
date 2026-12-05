# CampusWar

One live Waterloo–Berkeley territory match for the December 5, 2026 Gameathon. The match closes at 10 p.m. America/Toronto (03:00 UTC on December 6). A signed-in player selects a campus once. Spectators can watch the same board before joining and after the event closes.

## Run locally

Requires Node 22.13 or newer with built-in SQLite.

    npm ci
    npm run dev

Open http://localhost:4173. For another port, run `npm run dev -- --port 4175`. The loopback preview serves the built Site worker and persists its single event in dist/preview.sqlite. Separate browser profiles receive separate preview identities. Hosted requests use the authenticated ChatGPT identity.

## ChatGPT Site

Build with `npm run build`. Apply the repository's Drizzle migrations to the Site's DB binding, including 0003_campus_event.sql, and publish dist/server/index.js through the existing Site deployment. The singleton D1 row stores the board, inventories, crate cooldowns, and buildings. Revision-checked writes and replay identifiers keep concurrent or retried batches from collecting a reward twice. The server enforces the cutoff and retains the final board.

## Play

Click along a shared edge to capture land. Three net attacks flip an enemy tile. Capture a ready depot, or click a ready one on friendly land, to earn a crate and credits. Tier strengths are 1, 2, 4, 8 and 16. Use Build or Upgrade and choose any vacant land tile for construction, or select your existing building to upgrade. Factories produce soldiers for extra expansion, hospitals strengthen nearby defenses, silos disrupt distant enemy territory, collectors claim nearby refills and Gift stations transfer balances between teammates. A building needs friendly territory to operate. The first tutorial disappears after eight seconds.

Points come from land, monuments, and technology locations. Nearby places can share one grid tile. The campus rally bonus raises the trailing score to at least 90% of the leader's points. A trailing campus also refills collected depots sooner. Bots fill team vacancies while the match is watched. The final scoreboard can show a tie.

## Sunlit Quad artwork

The live map uses the design branch’s Sunlit Quad terrain and voxel models. The map texture follows the production capture grid so existing territory and inventories load at their original positions. The landmark guide shows live ownership and focuses each objective. To regenerate the live artwork from the gallery assets, run `python3 tools/sunlit-board.py` and `python3 tools/make-monument-sprites.py` with Pillow and NumPy installed.

## Verification

Run `npm test` for capture, progression, multiplayer, persistence and deadline tests. `npm run test:load` exercises the earlier WebSocket transport in src/server.js. It does not benchmark hosted D1 capacity. The game map uses OpenFront terrain; see licenses/MAP.md and the source download in the footer.

## GitHub releases for a separate public Site

On pushes to main, the CampusWar main release workflow tests the game and uploads a source ZIP pinned to that commit. The ZIP keeps the DB binding and omits the original Site project ID, so it can be used to create a separate ChatGPT Site. Its SOURCE_COMMIT lets the Site build identify the revision even outside a Git checkout.

Create the new public Site from that release in ChatGPT Sites. For later releases, open the same new Site and publish its next saved version. Configure the GitHub Actions repository variable CAMPUSWAR_SITE_URL with its public HTTPS origin. The workflow checks /release.json against the main build and requests the public game state from /api/live. A successful check creates a GitHub deployment on the verified commit with the public URL. Verification runs after pushes, manually, and twice an hour. Publishing a Site version is a separate operation.
