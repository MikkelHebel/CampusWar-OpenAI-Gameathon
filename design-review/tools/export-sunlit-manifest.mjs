import { readFileSync } from "node:fs";
import vm from "node:vm";

const context = vm.createContext({ window: {} });
const load = name => vm.runInContext(readFileSync(new URL("../" + name, import.meta.url), "utf8"), context);

load("sunlit-design.js");
const design = context.window.sunlitDesign;
for (const count of design.sizes) load("sunlit-" + count + ".js");

const geographic = process.argv[2];
if (!geographic) {
  console.log(JSON.stringify({ ...design, editions: context.window.sunlitEditions }));
} else {
  const { edition, positions, homes, depots, companies = [] } = JSON.parse(readFileSync(geographic, "utf8"));
  const modelOffset = { "golden-gate": [-.85,.18], "liberty": [.82,.41], "niagara": [.59,.64], "space-needle": [-.69,.12] };
  for (const place of [...design.landmarks, ...design.cities]) {
    place.position = positions[place.id];
    const offset = modelOffset[place.id];
    if (offset) place.modelPosition = place.position.map((value, i) => value + offset[i]);
  }
  console.log(JSON.stringify({ ...design, geographic: true, homes, depots, companies, editions: {15000: edition} }));
}
