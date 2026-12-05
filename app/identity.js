const guestCookie = "__Host-CampusWarGuest";
const guestAdjectives = [
  "Amber", "Brave", "Calm", "Clever", "Copper", "Dapper", "Daring", "Dusky",
  "Fleet", "Golden", "Happy", "Jolly", "Kind", "Lucky", "Misty", "Nimble",
  "Quiet", "Rosy", "Shy", "Silver", "Sleepy", "Snowy", "Spry", "Swift",
  "Bold", "Wary", "Wild", "Witty", "Young", "Zesty", "Bright", "Curious"
];
const guestAnimals = [
  "Badger", "Bison", "Bobcat", "Caribou", "Crane", "Dolphin", "Eagle", "Falcon",
  "Ferret", "Finch", "Fox", "Gecko", "Hare", "Heron", "Jackal", "Koala",
  "Lemur", "Lynx", "Marten", "Moose", "Newt", "Ocelot", "Otter", "Owl",
  "Panda", "Puffin", "Raven", "Seal", "Sparrow", "Tortoise", "Wombat", "Yak"
];

function animalName(id) {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  const value = hash >>> 0;
  return guestAdjectives[value % guestAdjectives.length] + " " +
    guestAnimals[(value >>> 14) % guestAnimals.length];
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function browserGuestToken(request) {
  const parts = request.headers.get("Cookie")?.split(";") ?? [];
  for (const part of parts) {
    const cookie = part.trim();
    if (cookie.startsWith(guestCookie + "=")) {
      const value = cookie.slice(guestCookie.length + 1);
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)) return value;
    }
  }
  return null;
}

function pageGuestCookie(request) {
  if (request.method !== "GET" || request.headers.has("oai-authenticated-user-id") || browserGuestToken(request)) {
    return null;
  }
  return guestCookie + "=" + crypto.randomUUID() + "; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax";
}

async function identity(request) {
  const id = request.headers.get("oai-authenticated-user-id");
  if (id) {
    let displayName = request.headers.get("oai-authenticated-user-full-name");
    if (displayName && request.headers.get("oai-authenticated-user-full-name-encoding") === "percent-encoded-utf-8") {
      try { displayName = decodeURIComponent(displayName); } catch { displayName = null; }
    }
    const name = animalName(id);
    return { id, name, displayName: displayName?.trim().slice(0, 40) || name, authenticated: true };
  }

  const token = browserGuestToken(request);
  if (!token) return null;
  const guestId = "guest:" + await sha256Hex(token);
  const name = animalName(guestId);
  return { id: guestId, name, displayName: name, authenticated: false };
}

function clientProfile({ name, displayName, authenticated }) {
  return { name, displayName, authenticated };
}
