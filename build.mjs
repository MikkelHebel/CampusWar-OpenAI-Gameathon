import { mkdir, readFile, writeFile } from "node:fs/promises";
import vm from "node:vm";

const root = new URL("./", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const files = ["index.html", "style.css", "client.js", "match-client.js"];
const assets = Object.fromEntries(await Promise.all(files.map(async file => ["/" + file, await read("app/" + file)])));
const sunlitFiles = ["rules.js", "sunlit-design.js", "sunlit-15000.js", "sunlit-projection.js", "sunlit.js", "review.css", "sunlit.css"];
for (const file of sunlitFiles) assets["/" + file] = await read("design-review/" + file);
assets["/sunlit.html"] = (await read("design-review/sunlit.html"))
  .replace('<script src="sunlit-10000.js" defer></script>', "")
  .replace('<script src="sunlit-20000.js" defer></script>', "")
  .replace("<body>", '<body data-live="sunlit-quad-v1">')
  .replace('href="voxel.html">Voxel gallery', 'href="/">Back to battlefield')
  .replace('href="#playtest">Play the map', 'href="#playtest">Enter battlefield')
  .replace(/<footer>.*?<\/footer>/, '<footer><span>CampusWar · Sunlit Quad</span></footer>');

const context = vm.createContext({ window: {} });
vm.runInContext(assets["/sunlit-design.js"], context);
vm.runInContext(assets["/sunlit-15000.js"], context);
const design = context.window.sunlitDesign;
const { width, height, rows } = context.window.sunlitEditions[15000];
const cells = [];
for (const [row, bands] of rows.entries()) {
  for (let i = 0; i < bands.length; i += 2) {
    for (let col = bands[i]; col < bands[i + 1]; col++) cells.push(row * width + col);
  }
}
if (cells.length !== 15000) throw new Error("Sunlit Quad requires exactly 15,000 tiles.");

const imageKeys = ["overview", "terrain-15000", "asset-overlay", "fort-token",
  ...[...design.landmarks, ...design.cities, ...design.buildings].map(asset => asset.id)];
await Promise.all(imageKeys.map(async key => {
  const path = "sunlit-art/" + key + ".webp";
  assets["/" + path] = (await readFile(new URL("design-review/" + path, root))).toString("base64");
}));

const worker = (await Promise.all(["identity.js", "maps.js", "profile.js", "engine.js", "world.js", "worker.js"]
  .map(file => read("app/" + file)))).join("\n");
await mkdir(new URL("dist/server/", root), { recursive: true });
await writeFile(new URL("dist/server/index.js", root),
  "const assets = " + JSON.stringify(assets) + ";\nconst sunlitMap = " + JSON.stringify({width,height,cells}) + ";\n" + worker);
