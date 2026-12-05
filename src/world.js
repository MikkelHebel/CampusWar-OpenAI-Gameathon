import { Grid } from './grid.js';

export class World {
  constructor(spec, terrain, seedSize = 12) {
    this.grid = new Grid(spec.width, spec.height, terrain);
    this.homes = spec.homes;
    this.progress = new Uint8Array(terrain.length);
    this.counts = [0, 0, 0];
    this.land = terrain.reduce((sum, _, t) => sum + Number(this.grid.playable(t)), 0);
    this.dirty = new Set();
    this.homes.forEach((home, i) => this.seed(home, i + 1, seedSize));
    this.dirty.clear();
  }

  seed(home, team, size) {
    const queue = [home];
    const seen = new Set(queue);
    for (let i = 0; this.counts[team] < size; i++) {
      if (i >= queue.length) throw new Error('Insufficient connected starting land');
      const tile = queue[i];
      if (!this.grid.playable(tile) || this.grid.owner(tile)) continue;
      this.grid.setOwner(tile, team);
      this.counts[team]++;
      for (const n of this.grid.neighbors(tile)) {
        if (!seen.has(n)) { seen.add(n); queue.push(n); }
      }
    }
  }

  hasNeighbor(tile, team) {
    return this.grid.neighbors(tile).some(n => this.grid.owner(n) === team);
  }

  click(team, tile) {
    if ((team !== 1 && team !== 2) || !this.grid.playable(tile) || this.homes.includes(tile)) return false;
    const owner = this.grid.owner(tile);
    if (owner === team) {
      if (!this.progress[tile]) return false;
      this.progress[tile]--;
    } else {
      if (!this.hasNeighbor(tile, team)) return false;
      if (!owner || ++this.progress[tile] === 3) {
        if (owner) this.counts[owner]--;
        this.counts[team]++;
        this.grid.setOwner(tile, team);
        this.progress[tile] = 0;
        for (const n of this.grid.neighbors(tile)) {
          if (this.progress[n] && !this.hasNeighbor(n, 3 - this.grid.owner(n))) {
            this.progress[n] = 0;
            this.dirty.add(n);
          }
        }
      }
    }
    this.dirty.add(tile);
    return true;
  }

  packed(tile) { return this.grid.owner(tile) | (this.progress[tile] << 2); }

  snapshot() { return Buffer.from(this.progress.map((_, t) => this.packed(t))).toString('base64'); }
}
