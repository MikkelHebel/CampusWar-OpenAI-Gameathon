import { Grid } from './grid.js';

export const neutralClaimSize = 8;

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

  // Search backward from the target so the first frontier is the closest one
  // by playable neutral path length, even on a winding or distant coast.
  #neutralRoute(team, target) {
    const grid = this.grid;
    this.routeSearch ??= {
      queue: new Int32Array(grid.state.length),
      next: new Int32Array(grid.state.length),
      visited: new Uint8Array(grid.state.length)
    };
    const {queue, next, visited} = this.routeSearch;
    visited.fill(0);
    queue[0] = target;
    visited[target] = 1;
    let end = 1;
    for (let cursor = 0; cursor < end; cursor++) {
      const tile = queue[cursor];
      for (const neighbor of grid.neighbors(tile)) {
        if (!grid.playable(neighbor)) continue;
        const owner = grid.owner(neighbor);
        if (owner === team) return {frontier: tile, next};
        if (owner || visited[neighbor] || this.homes.includes(neighbor)) continue;
        visited[neighbor] = 1;
        next[neighbor] = tile;
        queue[end++] = neighbor;
      }
    }
    return null;
  }

  planCapture(team, target, limit = neutralClaimSize) {
    const grid = this.grid;
    const neutral = tile => grid.playable(tile) && !grid.owner(tile) && !this.homes.includes(tile);
    if ((team !== 1 && team !== 2) || !neutral(target) || !Number.isSafeInteger(limit) || limit < 1) return [];

    const startsAtTarget = this.hasNeighbor(target, team);
    const route = startsAtTarget ? null : this.#neutralRoute(team, target);
    if (!startsAtTarget && !route) return [];
    const captured = [];
    let tile = route?.frontier ?? target;
    while (captured.length < limit) {
      captured.push(tile);
      if (tile === target) break;
      tile = route.next[tile];
    }
    if (captured.length === limit || captured.at(-1) !== target) return captured;

    // Spend the remaining claims near the target, working outward from the
    // newly held path only. Each successful click opens the next layer.
    const edge = captured.slice().reverse();
    const planned = new Set(captured);
    for (let cursor = 0; cursor < edge.length && captured.length < limit; cursor++) {
      for (const neighbor of grid.neighbors(edge[cursor])) {
        if (neutral(neighbor) && !planned.has(neighbor)) {
          planned.add(neighbor);
          captured.push(neighbor);
          edge.push(neighbor);
          if (captured.length === limit) break;
        }
      }
    }
    return captured;
  }

  captureArea(team, target, limit = neutralClaimSize) {
    return this.planCapture(team, target, limit).filter(tile => this.click(team, tile));
  }

  planWave(team, target, limit) {
    const neutral=tile=>this.grid.playable(tile)&&!this.grid.owner(tile)&&!this.homes.includes(tile);
    if(!neutral(target)||limit<1)return [];
    const frontier=this.hasNeighbor(target,team)?target:this.#neutralRoute(team,target)?.frontier;
    if(frontier===undefined)return [];
    // Follow the selected direction within each ring, then spread sideways.
    const width=this.grid.width;
    const distance=tile=>Math.abs(tile%width-target%width)+Math.abs(Math.floor(tile/width)-Math.floor(target/width));
    const tiles=[frontier],planned=new Set(tiles);
    for(let i=0;i<tiles.length&&tiles.length<limit;i++){
      const neighbors=this.grid.neighbors(tiles[i]).filter(neutral).sort((a,b)=>distance(a)-distance(b));
      for(const tile of neighbors){
        if(planned.has(tile))continue;
        planned.add(tile);
        tiles.push(tile);
        if(tiles.length===limit)break;
      }
    }
    return tiles;
  }

  claimNeutral(team,tile){
    if(!this.grid.playable(tile)||this.grid.owner(tile))return false;
    this.grid.setOwner(tile,team);
    this.progress[tile]=0;
    this.counts[team]++;
    this.dirty.add(tile);
    return true;
  }

  waterDistance(team,target){
    const grid=this.grid;
    if(!grid.playable(target)||grid.owner(target))return 0;
    const coast=grid.neighbors(target).filter(tile=>!(grid.terrain[tile]&128));
    const distance=new Uint16Array(grid.state.length);
    const queue=coast.slice();
    for(const tile of coast)distance[tile]=1;
    for(let i=0;i<queue.length;i++){
      const tile=queue[i];
      for(const neighbor of grid.neighbors(tile)){
        if(grid.owner(neighbor)===team)return distance[tile];
        if(distance[neighbor]||(grid.terrain[neighbor]&128))continue;
        distance[neighbor]=distance[tile]+1;
        queue.push(neighbor);
      }
    }
    return 0;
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
