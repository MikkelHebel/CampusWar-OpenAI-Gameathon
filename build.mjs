import { mkdir, readFile, writeFile } from "node:fs/promises";

const files = ["index.html", "style.css", "client.js", "match-client.js"];
const assets = Object.fromEntries(await Promise.all(files.map(async (file) =>
  ["/" + file, await readFile(new URL("./app/" + file, import.meta.url), "utf8")]
)));
const worker = (await Promise.all(["identity.js", "maps.js", "profile.js", "engine.js", "world.js", "worker.js"].map((file) =>
  readFile(new URL("./app/" + file, import.meta.url), "utf8")
))).join("\n");
await mkdir(new URL("./dist/server/", import.meta.url), { recursive: true });
await writeFile(new URL("./dist/server/index.js", import.meta.url),
  'const assets = ' + JSON.stringify(assets) + ';\n' + worker);
