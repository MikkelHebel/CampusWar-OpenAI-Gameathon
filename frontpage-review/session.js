// The review shares one local session between every preview frame.
const reviewGuest = { id: "campuswar-review-guest", authenticated: false };
reviewGuest.name = animalName(reviewGuest.id);
// Guest previews have no clan, but worldView still uses this catalog.
const schools = [
  { id: "00000000-0000-4000-8000-000000000001", name: "Waterloo" },
  { id: "00000000-0000-4000-8000-000000000002", name: "Berkeley" }
];
const json = (data, status = 200) => Response.json(data, { status });

let match;
let playerSeat;
let revision;
let profile;
let runningSince = null;
let elapsed;
let startTime;

function matchTime() {
  return startTime + elapsed + (runningSince === null ? 0 : Date.now() - runningSince);
}

function resetMatch() {
  // Seed the same mid-game board and timer for each review.
  startTime = Date.UTC(2026, 0, 1) + 132_000;
  elapsed = 0;
  runningSince = null;
  match = startingWorld(startTime - 32 * tickInterval);
  while (match.tick < Math.floor(startTime / tickInterval)) {
    advanceWorld(match, (match.tick + 1) * tickInterval);
  }
  playerSeat = 0;
  revision = 0;
}

function resetProfile() {
  profile = { name: reviewGuest.name, nextChangeAt: 0 };
}

const names = {
  prepare() {
    return {
      bind() {
        return {
          async all() {
            return { results: [{ user_id: reviewGuest.id, username: profile.name }] };
          }
        };
      }
    };
  }
};

function localProfile(body) {
  const now = Date.now();
  const snapshot = () => ({ ...profile, authenticated: false, now });
  if (!body) return json(snapshot());
  const name = typeof body.name === "string" ? body.name.trim().replace(/ +/g, " ") : "";
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _.-]{2,23}$/u.test(name)) {
    return json({ error: "Use 3–24 characters: letters, numbers, spaces, periods, underscores, or hyphens." }, 400);
  }
  if (name === profile.name) return json(snapshot());
  if (now < profile.nextChangeAt) {
    return json({ error: "You can change your username once every 10 minutes.", profile: snapshot() }, 429);
  }
  profile = { name, nextChangeAt: now + 600_000 };
  return json(snapshot());
}

async function localWorld(body) {
  const now = matchTime();
  // Keep the local player present while the reviewer navigates between layouts.
  if (playerSeat) match.players[playerSeat - 1].seenAt = now;
  if (advanceWorld(match, now)) revision++;
  if (body?.action === "join") {
    playerSeat = joinWorld(match, reviewGuest, null, playerSeat, now);
    if (!playerSeat) return json({ error: "There is no room to spawn yet." }, 409);
    revision++;
  } else if (body) {
    if (!playerSeat) return json({ error: "Join the battle before moving troops." }, 403);
    let error;
    if (body.action === "move" && Number.isInteger(body.source) && Number.isInteger(body.target)) {
      error = deployTroops(match, playerSeat, body.source, body.target);
    } else if (body.action === "fort" && Number.isInteger(body.target)) {
      error = buildFort(match, playerSeat, body.target);
    } else {
      return json({ error: "Choose a valid move." }, 400);
    }
    if (error) return json({ error }, 409);
    revision++;
  }
  return worldView(names, match, reviewGuest, playerSeat, now, revision);
}

resetProfile();
resetMatch();
window.campusWarReview = {
  async request(path, options) {
    const body = options?.body ? JSON.parse(options.body) : undefined;
    if (path === "/api/profile") return localProfile(body);
    if (path === "/api/world") return localWorld(body);
    return json({ error: "This action requires the live CampusWar site." }, 404);
  },
  running() {
    return runningSince !== null;
  },
  toggleBots() {
    if (runningSince === null) {
      runningSince = Date.now();
    } else {
      elapsed += Date.now() - runningSince;
      runningSince = null;
    }
  },
  reset: resetMatch
};
