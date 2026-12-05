import { readFileSync } from "node:fs";
import vm from "node:vm";

const context = vm.createContext({ window: {} });
const load = name => vm.runInContext(readFileSync(new URL("../" + name, import.meta.url), "utf8"), context);

load("sunlit-design.js");
const design = context.window.sunlitDesign;
for (const count of design.sizes) load("sunlit-" + count + ".js");

console.log(JSON.stringify({ ...design, editions: context.window.sunlitEditions }));
