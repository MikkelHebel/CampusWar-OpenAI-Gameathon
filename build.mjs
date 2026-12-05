import { mkdir, readFile, writeFile } from "node:fs/promises";

const files = ["index.html", "style.css", "client.js"];
const assets = Object.fromEntries(await Promise.all(files.map(async (file) =>
  ["/" + file, await readFile(new URL("./app/" + file, import.meta.url), "utf8")]
)));
const worker = await readFile(new URL("./app/worker.js", import.meta.url), "utf8");
await mkdir(new URL("./dist/server/", import.meta.url), { recursive: true });
await writeFile(new URL("./dist/server/index.js", import.meta.url),
  'const assets = ' + JSON.stringify(assets) + ';\n' + worker);
