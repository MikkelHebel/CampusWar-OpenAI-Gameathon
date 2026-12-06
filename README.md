# CampusWar

[Open CampusWar on ChatGPT Sites](https://gameathon.mikkelhebelv2.chatgpt.site/)

A four-person team built CampusWar in a three-hour Gameathon window on its existing ChatGPT Site. It is a competitive, OpenFront-inspired territory game on a fine-grained North America map. The design emphasizes quick onboarding and rapid clicking, with 2D pixel art that looks like 3D voxels. [Gameathon](https://openai-gameathon.pages.dev/) · [OpenFrontIO](https://github.com/openfrontio/OpenFrontIO)

![CampusWar: Waterloo vs. Berkeley on a voxel map of North America](docs/screenshots/hero.jpg)

Waterloo and Berkeley compete in the December 5, 2026 Gameathon. Choose a campus in the lobby to join the shared North America match. Picking a mascot takes a first-time player directly into the live match and shows their one-time tutorial on the map. Guests and signed-in players share the same board over WebSockets. Open **Clans** in the lobby to join a school or custom clan. Returning players can re-enter their campus’s match, and spectators can watch before joining or after the event closes at 10 p.m. America/Toronto (03:00 UTC on December 6).

## Gallery

![Waterloo Goose vs. Oski the Bear](docs/screenshots/teams.jpg)

![The whole Sunlit Quad battlefield, from Alaska to Panama and Greenland](docs/screenshots/world-map.jpg)

| | |
| --- | --- |
| ![West Coast](docs/screenshots/west-coast.jpg) | ![Great Lakes and East Coast](docs/screenshots/great-lakes.jpg) |
| **West Coast.** Berkeley's base by the Golden Gate, with Los Angeles, Seattle and Vancouver nearby. | **Great Lakes.** Waterloo's gold border near Toronto, between Chicago, Montréal and New York City. |
| ![Gulf of Mexico](docs/screenshots/gulf-of-mexico.jpg) | ![Greenland and the Arctic](docs/screenshots/greenland.jpg) |
| **Gulf of Mexico.** New Orleans, Mexico City and Chichén Itzá around the Gulf. | **The North.** Hudson Bay, the Arctic islands and Greenland, which you can reach by sea. |

### In-game UI

| | |
| --- | --- |
| ![Match lobby](docs/screenshots/lobby.png) | ![Battlefield with HUD](docs/screenshots/map.png) |
| **Lobby.** Live standings, campus picker and match deadline. | **Battlefield.** Scoreboard, Supply, Field guide, map controls and the command post. |
| ![Field guide](docs/screenshots/field-guide.png) | ![Supply crate](docs/screenshots/supply.png) |
| **Field guide.** How to play, with landmark and crate-tier references. | **Supply.** Open a banked crate to draw three building blueprints. |

Captured from a local `npm run dev` preview.

## Run locally

Requires Node 22.13 or newer with built-in SQLite.

    npm ci
    npm run dev

Open http://localhost:4173. For another port, run `npm run dev -- --port 4175`. The loopback preview serves the built Site worker and persists its single event in dist/preview.sqlite. Each browser profile gets its own guest cookie for live matches, clans and usernames. Hosted players with an existing ChatGPT session keep their account identity.

## ChatGPT Site

Build with `npm run build`. Apply the repository's Drizzle migrations to the Site's DB binding, including `0003_campus_event.sql`, `0005_sunlit_world.sql` and `0006_player_profiles.sql`, and publish `dist/server/index.js` through the existing Site deployment. Each event stores its board, inventories, crate cooldowns and buildings in D1. Revision-checked writes and replay identifiers keep concurrent or retried batches from collecting a reward twice. The server enforces the cutoff and retains the final board.

## Play

Click neutral land to send a wave of soldiers from your closest connected border. The wave spreads sideways as it advances. Each tile takes 400 ms and costs one soldier. Each campus starts with a shared reserve of 1,000 soldiers. You can send up to eight per order, with capacity for larger orders from factories. Your reserves replenish every 1.5 seconds while you play, and controlling more land raises the reserve limit.

Use **Sail** to spend four soldiers on a landing at a neutral coastal tile. The route needs connected water between your campus’s coast and the destination. Fifteen animal-named bots spawn at outposts when the match opens, each with 500 soldiers. Their territory is light gray. They expand slowly, spend their own troops and earnings, and give recently captured territory a grace period. Take an opposing outpost to earn a 15-credit bounty. The bots slow in the final minute and stop during the last 15 seconds. The lobby and match controls include separate switches for music and effects. Your browser remembers the effects setting. Music starts when you turn it on.

### Crates and buildings

Each tile you capture earns one credit. Spend 20 credits on a Factory, 25 on a Hospital, or 35 on a Missile Silo. New buildings start at Common rarity. Select Build, then choose a vacant land tile. Buildings operate while your campus holds their tile.

Supply depots give bonus credits and a rarity crate. Capture a ready depot or click one on friendly land. The crate flies into Supply. Open a banked crate to reveal three building blueprints, then keep one to deploy or upgrade a matching building you own. New buildings, whether bought with credits or deployed from a blueprint, require an empty tile your campus controls.

Crate tiers are Common, Uncommon, Rare, Epic, and Legendary. Each tier doubles the build or upgrade strength, giving strengths of 1, 2, 4, 8, and 16. The design brief called for showing conservative drop rates to players, with some actual rates higher than advertised. The in-game guide expresses the published rates as minimums.

| Building | Effect |
| --- | --- |
| Factory | Produces soldiers. Your strongest active factory increases how many soldiers one click can spend on expansion. |
| Missile Silo | Strikes distant enemy territory and clears nearby enemy tiles. |
| Auto Collect | Automatically claims ready crates from nearby depots your campus controls. |
| Hospital | Gives nearby defenders a 20% effective defense boost. |
| Gift | Transfers credits and soldiers to a teammate. |

### Scoring and team balance

Teams earn points from land and bonus points for holding objectives. Sunlit Quad has 12 landmarks worth 10 points each. The classic battlefield has three monuments worth 12 points each. The final score determines the winner, and equal scores result in a tie.

The design brief called for a quick catch-up mechanism, with the trailing team staying within roughly 10% of the leader's score, and for bots to fill vacancies when a campus is understaffed. It treated the balancing rules as behind-the-scenes mechanics. The main scoreboard shows land and landmark points earned on the map. Depots claimed by a sufficiently trailing campus refill sooner.

## Audio

Eric’s audio integration crossfades between the lobby, battlefield and results tracks. Confirmed actions have distinct effects, including landmark captures, opening a supply crate and placing a factory. Juhani Junkala (SubspaceAudio) released the three soundtrack tracks under CC0. [5 Chiptunes (Action)](https://opengameart.org/content/5-chiptunes-action)

## Sunlit Quad artwork

The battlefield has 16,543 playable tiles, including 1,543 in Greenland. Its opening view keeps Alaska, Greenland and Panama in frame. Greenland can be reached from an ocean coast. The Field guide lists landmark bonuses and owners and takes players to their capture tiles. **Find my front** zooms to your territory. [Sunlit Quad artwork](design-review/Sunlit-Quad.md)

## Verification

Run `npm test` for capture, progression, multiplayer, persistence, lobby routing and deadline tests. `npm run test:load` exercises the earlier WebSocket transport in src/server.js. The load test measures the WebSocket transport locally. Map credits cover Natural Earth for Sunlit Quad and OpenFront for the classic battlefield. [Map credits](licenses/MAP.md)

## GitHub releases for a separate public Site

On pushes to main, the CampusWar main release workflow tests the game and uploads a source ZIP pinned to that commit. The ZIP keeps the DB binding and omits the original Site project ID, so it can be used to create a separate ChatGPT Site. Its SOURCE_COMMIT lets the Site build identify the revision even outside a Git checkout.

Create the new public Site from that release in ChatGPT Sites. For later releases, open the same new Site and publish its next saved version. Configure the GitHub Actions repository variable CAMPUSWAR_SITE_URL with its public HTTPS origin. The workflow checks /release.json against the main build and requests the public game state from /api/live. A successful check creates a GitHub deployment on the verified commit with the public URL. Verification runs after pushes, manually, and twice an hour. Publishing a Site version is a separate operation.

## Prototypes

The [supply drop lab](public/progression-lab.html) is a separate browser playtest for the choice and roll animation. Eric’s original audio and director patches, simulation scenarios, and balance notes live in [the handoff](eric-gameathon/README.md). The live match adapts the director’s soldier-funded expansion, economy, and capture protection to the named outposts.
