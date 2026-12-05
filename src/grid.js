// Adapted from OpenFront GameMapImpl, revision in licenses/MAP.md.
// © OpenFront and Contributors. AGPL-3.0-only with upstream additional terms.
export class Grid {
  constructor(width, height, terrain) {
    if (terrain.length !== width * height) throw new Error("Invalid terrain dimensions");
    this.width = width;
    this.height = height;
    this.terrain = terrain;
    this.state = new Uint16Array(terrain.length);
  }

  valid(tile) {
    return Number.isInteger(tile) && tile >= 0 && tile < this.state.length;
  }

  playable(tile) {
    return this.valid(tile) && (this.terrain[tile] & 128) !== 0 && (this.terrain[tile] & 31) !== 31;
  }

  owner(tile) { return this.state[tile] & 0xfff; }

  setOwner(tile, team) { this.state[tile] = (this.state[tile] & ~0xfff) | team; }

  neighbors(tile) {
    const result = [];
    const w = this.width;
    const x = tile % w;
    if (tile >= w) result.push(tile - w);
    if (tile < (this.height - 1) * w) result.push(tile + w);
    if (x !== 0) result.push(tile - 1);
    if (x !== w - 1) result.push(tile + 1);
    return result;
  }
}
