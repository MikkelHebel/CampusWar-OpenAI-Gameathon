const boardWidth = 32;
const boardHeight = 20;

// Original, schematic coastlines in grid coordinates. Water and detached islands
// remain outside the playable land component.
const mapDefinitions = {
  "north-america": {
    name: "North America",
    coast: [[1,3],[4,2],[7,3],[9,2],[13,2],[15,1],[17,3],[19,2],[22,3],[23,5],
      [25,5],[27,4],[29,5],[27,7],[25,8],[27,9],[25,10],[23,11],[22,13],[23,15],
      [22,15],[20,13],[18,13],[17,14],[17,16],[19,16],[20,18],[19,19],[17,18],
      [16,17],[14,17],[13,15],[12,13],[11,13],[12,16],[10,15],[9,13],[8,11],
      [7,9],[6,8],[5,6],[3,6],[2,5],[0,5]],
    water: [[[17,4],[20,4],[21,6],[20,8],[18,8],[17,6]],
      [[20,8],[22,8],[23,9],[21,10],[20,9]], [[22,16],[25,16],[26,17],[23,17]]]
  },
  europe: {
    name: "Europe",
    coast: [[3,14],[5,13],[7,13],[9,11],[10,10],[12,10],[13,8],[14,6],[13,5],
      [13,3],[15,1],[18,1],[19,3],[18,6],[20,5],[21,2],[24,2],[26,4],[31,4],
      [31,17],[28,16],[26,15],[24,16],[25,17],[24,19],[22,18],[21,16],[20,15],
      [19,15],[18,14],[17,14],[17,16],[19,18],[18,19],[16,17],[15,15],[13,14],
      [12,16],[10,16],[9,18],[6,18],[4,19],[3,17]],
    water: [[[15,8],[16,6],[17,6],[18,7],[18,9],[16,10]],
      [[24,13],[27,12],[29,13],[29,15],[27,15],[25,14]]]
  }
};

function containsPoint(polygon, x, y) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i];
    const [bx, by] = polygon[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function gridNeighbors(index, width = boardWidth, height = boardHeight) {
  const x = index % width;
  const y = Math.floor(index / width);
  return [
    x > 0 ? index - 1 : -1,
    x < width - 1 ? index + 1 : -1,
    y > 0 ? index - width : -1,
    y < height - 1 ? index + width : -1
  ].filter(i => i >= 0);
}

function compileMap({ name, coast, water }) {
  const candidates = new Set();
  for (let i = 0; i < boardWidth * boardHeight; i++) {
    const x = i % boardWidth + 0.5;
    const y = Math.floor(i / boardWidth) + 0.5;
    if (containsPoint(coast, x, y) && !water.some(polygon => containsPoint(polygon, x, y))) candidates.add(i);
  }
  let largest = [];
  while (candidates.size) {
    const seed = candidates.values().next().value;
    candidates.delete(seed);
    const component = [seed];
    for (let cursor = 0; cursor < component.length; cursor++) {
      for (const cell of gridNeighbors(component[cursor])) {
        if (candidates.delete(cell)) component.push(cell);
      }
    }
    if (component.length > largest.length) largest = component;
  }
  return { name, cells: largest.sort((a, b) => a - b) };
}

const gameMaps = Object.fromEntries(
  Object.entries(mapDefinitions).map(([id, definition]) => [id, compileMap(definition)])
);
