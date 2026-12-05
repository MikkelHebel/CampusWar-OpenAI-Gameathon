import { readFileSync } from "node:fs";
import vm from "node:vm";

const [count, width, height] = process.argv.slice(2).map(Number);
if (![count, width, height].every(value => Number.isInteger(value) && value > 0)) {
  throw new Error("Usage: node build-sunlit-map.mjs <land count> <grid width> <grid height>");
}

const context = vm.createContext({ window: {} });
for (const file of ["continental.js", "sunlit-design.js"]) {
  vm.runInContext(readFileSync(new URL("../" + file, import.meta.url), "utf8"), context);
}
const { continentalMap: { coast, water }, sunlitDesign } = context.window;
const { width: artWidth, height: artHeight } = sunlitDesign.sourceSpace;
const polygons = [coast, ...water];
const segments = polygons.flatMap(polygon => polygon.map(([x, y], index) => {
  const [endX, endY] = polygon[(index + 1) % polygon.length];
  return [x, y, endX - x, endY - y];
}));

function inside(polygon, x, y) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i], [bx, by] = polygon[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) result = !result;
  }
  return result;
}

function neighbors(index) {
  const x = index % width;
  const y = Math.floor(index / width);
  return [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1,
    y > 0 ? index - width : -1, y < height - 1 ? index + width : -1].filter(cell => cell >= 0);
}

const priorities = Float64Array.from({ length: width * height }, (_, cell) => {
  const x = (cell % width + .5) * artWidth / width;
  const y = (Math.floor(cell / width) + .5) * artHeight / height;
  let distance = Infinity;
  for (const [ax, ay, dx, dy] of segments) {
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    distance = Math.min(distance, (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2);
  }
  const land = inside(coast, x, y) && !water.some(polygon => inside(polygon, x, y));
  const roughness = .11 * Math.sin(x * 7.4 + y * 2.2) + .07 * Math.cos(x * 3.8 - y * 6.9);
  return (land ? 1 : -1) * Math.sqrt(distance) + roughness;
});

const seed = priorities.indexOf(Math.max(...priorities));
const flags = new Uint8Array(priorities.length);
const frontier = [];
function enqueue(cell) {
  if (flags[cell]) return;
  flags[cell] = 1;
  frontier.push(cell);
  for (let child = frontier.length - 1; child > 0;) {
    const parent = (child - 1) >> 1;
    if (priorities[frontier[parent]] >= priorities[frontier[child]]) break;
    [frontier[parent], frontier[child]] = [frontier[child], frontier[parent]];
    child = parent;
  }
}
function pop() {
  const cell = frontier[0];
  const last = frontier.pop();
  if (frontier.length === 0) return cell;
  frontier[0] = last;
  for (let parent = 0;;) {
    let child = parent * 2 + 1;
    if (child >= frontier.length) break;
    if (child + 1 < frontier.length && priorities[frontier[child+1]] > priorities[frontier[child]]) child++;
    if (priorities[frontier[parent]] >= priorities[frontier[child]]) break;
    [frontier[parent], frontier[child]] = [frontier[child], frontier[parent]];
    parent = child;
  }
  return cell;
}

if (count >= flags.length) throw new Error("Land count must fit inside the grid.");
enqueue(seed);
for (let i = 0; i < count; i++) {
  const cell = pop();
  flags[cell] = 2;
  for (const neighbor of neighbors(cell)) enqueue(neighbor);
}
const cells = [...flags.keys()].filter(cell => flags[cell] === 2);
const usedClaims = new Set();
const claims = Object.fromEntries(sunlitDesign.landmarks.map(({ id, position: [x, y] }) => {
  const score = cell => ((cell % width + .5) * artWidth / width - x) ** 2 +
    ((Math.floor(cell / width) + .5) * artHeight / height - y) ** 2;
  const tile = cells.reduce((best, cell) => !usedClaims.has(cell) && (best === -1 || score(cell) < score(best)) ? cell : best, -1);
  usedClaims.add(tile);
  return [id, tile];
}));

const rows = Array.from({ length: height }, (_, y) => {
  const bounds = [];
  for (let x = 0; x <= width; x++) {
    const here = x < width && flags[y * width + x] === 2;
    const previous = x > 0 && flags[y * width + x - 1] === 2;
    if (here !== previous) bounds.push(x);
  }
  return bounds;
});
if (cells.length !== count || Object.keys(claims).length !== usedClaims.size) throw new Error("Edition validation failed.");
console.log(`(window.sunlitEditions ??= {})[${count}] = ${JSON.stringify({width,height,rows,claims})};`);
