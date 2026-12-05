import { readFile, writeFile } from "node:fs/promises";
import { directions } from "./directions.mjs";

const read = (name) => readFile(new URL(name, import.meta.url), "utf8");
const [shell, reviewCss, reviewJs, sandbox, frameJs, directionCss, mapArt, tutorial, basePage, baseCss, client, matchClient, world] =
  await Promise.all([
    read("index.html"), read("review.css"), read("review.js"), read("session.js"), read("frame.js"),
    read("directions.css"), read("map-art.js"), read("tutorial.js"), read("../app/index.html"), read("../app/style.css"),
    read("../app/client.js"), read("../app/match-client.js"),
    Promise.all(["identity", "maps", "engine", "world"].map(name => read("../app/" + name + ".js")))
      .then(files => files.join("\n"))
  ]);

const joinButton = '<button id="join-battle" class="primary" type="button" disabled>Join battle</button>';
const artLabels = {
  continental: ["Territory control", "Territory chart", "North America"],
  field: ["Shared battlefield", "Tactical map", "32 × 20 grid"],
  varsity: ["Campus territory league", "Field of play", "Live standings below"],
  "war-room": ["Persistent battlefield", "Operations map", "North America"],
  pocket: ["Territory campaign", "Campaign board", "Choose a tile"]
};
const tutorialToggle = '<button id="tutorial-toggle" type="button" aria-expanded="false" aria-controls="battle-tutorial">Tutorial</button>';
const welcome = `
<dialog id="welcome" aria-labelledby="welcome-title" aria-describedby="welcome-help" closedby="any">
  <h2 id="welcome-title" tabindex="-1" autofocus>Welcome to CampusWar</h2>
  <p id="welcome-help">Log in on the live site to join a clan, or try the battlefield here.</p>
  <div class="welcome-actions">
    <a href="https://gameathon.mikkelhebelv2.chatgpt.site/signin-with-chatgpt?return_to=%2F" target="_blank" rel="noopener">Login with ChatGPT</a>
    <button type="button" class="primary" id="welcome-guest" disabled>Play as Guest</button>
    <button type="button" id="welcome-tutorial">Tutorial</button>
  </div>
</dialog>`;
const tutorialPanel = `
      <section id="battle-tutorial" aria-label="How to play" aria-live="polite" hidden>
        <h2 id="tutorial-step" tabindex="-1">1 of 4 · Join</h2>
        <p id="tutorial-instruction">Choose Join battle to claim your starting tiles.</p>
      </section>`;
const signInNotice = `
<dialog id="review-sign-in" aria-labelledby="review-sign-in-title">
  <form method="dialog">
    <h2 id="review-sign-in-title">ChatGPT sign-in</h2>
    <p>This preview uses a local guest session. Sign in on the live CampusWar site to access clans.</p>
    <div class="dialog-actions"><button>Close</button></div>
  </form>
</dialog>`;

function swap(source, before, after) {
  if (!source.includes(before)) throw new Error("Preview template no longer contains " + before);
  return source.replace(before, () => after);
}

function renderPage(design) {
  let page = basePage;
  let match = matchClient;
  const variant = design.id !== "original";
  if (variant) {
    const [eyebrow, heading, detail] = artLabels[design.id];
    page = swap(page, '<html lang="en">', '<html lang="en" data-design="' + design.id + '">');
    page = swap(page, '<h1 id="battle-title">Live battlefield</h1>', '<p class="arena-label">' + eyebrow +
      '</p><h1 id="battle-title">' + design.title + '</h1>');
    page = swap(page, '<canvas id="board"', '<header class="map-heading"><h2>' + heading + '</h2><span>' +
      detail + '</span></header>\n          <canvas id="board"');
    page = swap(page, '      </nav>', '        ' + tutorialToggle + '\n      </nav>');
    page = swap(page, '</main>', '</main>' + welcome);
    page = swap(page, '<div class="battle-grid">', tutorialPanel + '\n      <div class="battle-grid">');
    if (design.id === "war-room") {
      page = swap(page, joinButton, "");
      page = swap(page, '<button id="build-fort"', joinButton + '\n            <button id="build-fort"');
    }
    const first = matchClient.indexOf('  const self = game.players.get(world.seat);', matchClient.indexOf('function renderBoard()'));
    const last = matchClient.indexOf('  const tile = world.board[game.cursor];', first);
    if (first < 0 || last < 0) throw new Error("Could not locate the original map drawing block.");
    match = matchClient.slice(0, first) + "  drawReviewMap(context, world, game, cellSize);\n\n" + matchClient.slice(last)
      .replace("owner.team === self?.team", "owner.team === game.players.get(world.seat)?.team");
    match = swap(match, '  const join = $("#join-battle");', '  $("#welcome-guest").disabled = false;\n  const join = $("#join-battle");');
    match = swap(match, '    updateWorld(await requestJson("/api/world", body));',
      '    updateWorld(await requestJson("/api/world", body));\n    recordTutorialAction(body);');
  }
  page = swap(page, '<link rel="stylesheet" href="/style.css">', '<style>\n' + baseCss + (variant ? directionCss : "") + '\n</style>');
  page = swap(page, '<script src="/client.js" defer></script>', "");
  page = swap(page, '<script src="/match-client.js" defer></script>', "");
  return swap(page, '</body>', signInNotice + '\n<script>\n' +
    [frameJs, client, variant ? tutorial + "\n" + mapArt : "", match].join("\n") + '\n</script>\n</body>');
}

const previews = await Promise.all(directions.map(async design => {
  const page = renderPage(design);
  if (process.argv.includes("--no-thumbnails")) return { ...design, page };
  const image = await readFile(new URL("thumbnails/" + design.id + ".webp", import.meta.url));
  return { ...design, page, image: "data:image/webp;base64," + image.toString("base64") };
}));
const script = "const directions = " + JSON.stringify(previews).replaceAll("<", "\\u003c") + ";\n" +
  [world, sandbox, reviewJs].join("\n");
const html = swap(swap(shell, "<!-- REVIEW_STYLE -->", "<style>\n" + reviewCss + "\n</style>"),
  "<!-- REVIEW_SCRIPTS -->", "<script>\n" + script + "\n</script>");
const target = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "frontpage-review/review.html";
await writeFile(target, html);
