# CampusWar

[Open CampusWar on ChatGPT Sites](https://gameathon.mikkelhebelv2.chatgpt.site/)

A four-person team built CampusWar in a three-hour Gameathon window on its existing ChatGPT Site. It is a competitive, OpenFront-inspired territory game on a fine-grained North America map. The design emphasizes quick onboarding and rapid clicking, with 2D pixel art that looks like 3D voxels. [Gameathon](https://openai-gameathon.pages.dev/) · [OpenFrontIO](https://github.com/openfrontio/OpenFrontIO)

Waterloo and Berkeley compete in the December 5, 2026 Gameathon. The Varsity League lobby opens Sunlit Quad, a 15,000-tile North America map. Choose a campus and select **Start game** to enter the fullscreen battlefield at `/sunlit`. First-time visitors get the mascot tutorial popup, with guest practice and sign-in options underneath. Clans in the top navigation opens the school and custom clan directory for signed-in players. Returning players can resume, and spectators can watch before joining or after the event closes at 10 p.m. America/Toronto (03:00 UTC on December 6). The classic event keeps its own lobby at `/?world=classic` and battlefield at `/battle`.

## Run locally

Requires Node 22.13 or newer with built-in SQLite.

    npm ci
    npm run dev

Open http://localhost:4173. For another port, run `npm run dev -- --port 4175`. The loopback preview serves the built Site worker and persists its single event in dist/preview.sqlite. Separate browser profiles receive separate preview identities. Hosted requests use the authenticated ChatGPT identity.

## ChatGPT Site

Build with `npm run build`. Apply the repository's Drizzle migrations to the Site's DB binding, including `0003_campus_event.sql` and `0005_sunlit_world.sql`, and publish `dist/server/index.js` through the existing Site deployment. Each event stores its board, inventories, crate cooldowns and buildings in D1. Revision-checked writes and replay identifiers keep concurrent or retried batches from collecting a reward twice. The server enforces the cutoff and retains the final board.

## Play

Click along a shared edge to capture land. Territory clicks have no cooldown, and three net attacks flip an enemy tile. Each campus mascot gives a short tutorial on joining for the first time. The Waterloo Goose introduces Waterloo and Oski the Bear introduces Berkeley. The brief called for a simple tutorial under ten seconds, and the in-game prompt disappears after eight seconds.

### Crates and buildings

Capture a ready supply depot, or click a ready one on friendly land, to earn a crate and credits. Crates respawn at fixed depots after a cooldown. The progression choice is to spend the reward on a new building or bank it for an upgrade. Use Build and choose any vacant land tile, or use Upgrade and select one of your buildings. A building needs friendly territory to operate.

Crate tiers are Common, Uncommon, Rare, Epic, and Legendary. Each tier doubles the build or upgrade strength, giving strengths of 1, 2, 4, 8, and 16. The design brief called for showing conservative drop rates to players, with some actual rates higher than advertised. The in-game guide expresses the published rates as minimums.

| Building | Effect |
| --- | --- |
| Factory | Produces soldiers. Your strongest active factory increases how many soldiers one click can spend on expansion. |
| Missile Silo | Strikes distant enemy territory and clears nearby enemy tiles. |
| Auto Collect | Automatically claims ready crates from nearby depots your campus controls. |
| Hospital | Gives nearby defenders a 20% effective defense boost. |
| Gift | Transfers credits and soldiers to a teammate. |

### Scoring and team balance

Teams earn points from land and bonus points for holding real-world objectives placed at their North American locations. Monuments include Niagara Falls, the CN Tower, and the Golden Gate Bridge. Technology locations include NVIDIA, Apple Park, and Velocity, a Waterloo startup hub. Nearby locations can share a grid tile. The final score determines the winner, and equal scores result in a tie.

The design brief called for a quick catch-up mechanism, with the trailing team staying within roughly 10% of the leader's score, and for bots to fill vacancies when a campus is understaffed. It treated the balancing rules as behind-the-scenes mechanics. The campus rally bonus raises the trailing score to at least 90% of the leader's points, depots claimed by a sufficiently trailing campus refill sooner, and bots fill team vacancies while the match is watched.

## Sunlit Quad artwork

Sunlit Quad opens with the full continent in view. Greenland is an ice-covered island beyond the playable mainland. The Landmarks menu lists 12 objectives with live ownership and takes the player to their capture tiles. **Find my front** zooms to the player's territory. The geographic artwork and its Blender generation steps are documented in [Sunlit Quad](design-review/Sunlit-Quad.md).

## Verification

Run `npm test` for capture, progression, multiplayer, persistence, lobby routing and deadline tests. `npm run test:load` exercises the earlier WebSocket transport in src/server.js. The load test measures the WebSocket transport locally. Map credits cover Natural Earth for Sunlit Quad and OpenFront for the classic battlefield. [Map credits](licenses/MAP.md)

## GitHub releases for a separate public Site

On pushes to main, the CampusWar main release workflow tests the game and uploads a source ZIP pinned to that commit. The ZIP keeps the DB binding and omits the original Site project ID, so it can be used to create a separate ChatGPT Site. Its SOURCE_COMMIT lets the Site build identify the revision even outside a Git checkout.

Create the new public Site from that release in ChatGPT Sites. For later releases, open the same new Site and publish its next saved version. Configure the GitHub Actions repository variable CAMPUSWAR_SITE_URL with its public HTTPS origin. The workflow checks /release.json against the main build and requests the public game state from /api/live. A successful check creates a GitHub deployment on the verified commit with the public URL. Verification runs after pushes, manually, and twice an hour. Publishing a Site version is a separate operation.
