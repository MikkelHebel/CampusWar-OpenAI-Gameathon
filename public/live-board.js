function decodeSnapshot(state) {
  if (state instanceof Uint8Array) return new Uint8Array(state);
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(state);
  const raw = atob(state);
  const bytes = new Uint8Array(raw.length);
  for (let tile = 0; tile < raw.length; tile++) bytes[tile] = raw.charCodeAt(tile);
  return bytes;
}

// The transport orders revisions and gives us action objects when they settle.
// The atlas retains display throughout the match. Only snapshots touch the whole
// array; deltas, claims and rollbacks patch the affected tiles in place.
export class LiveBoard {
  #world;
  #display;
  #authority;
  #team;
  #soldiers=0;
  #expansionLimit=0;
  #closed = false;
  #pending = new Map();
  #predicted = new Map();

  constructor(spec, terrain, display, World, onClaim) {
    if (!(display instanceof Uint8Array) || display.length !== terrain.length) {
      throw new RangeError('The display board must match the terrain.');
    }
    this.onClaim=onClaim;
    this.#display = display;
    this.#world = new World(spec, terrain, 0);
  }

  predict(action, team) {
    if (!this.#authority || this.#closed || !['click','gift'].includes(action?.type) ||
        (team !== 1 && team !== 2) || (this.#team !== undefined && this.#team !== team) ||
        this.#pending.has(action)) return false;
    const move = {action, team, tiles: [], observed: false};
    let available=this.#soldiers;
    for(const pending of this.#pending.values())available-=pending.reserved;
    // An attack can spend reinforcements and a gift can transfer soldiers.
    // Wait for their receipt before previewing another paid expansion.
    if(action.type==='gift'||(this.#display[action.tile]&3)===3-team){
      this.#pending.set(action,{...move,observed:true,reserved:Math.max(0,available)});
      return false;
    }
    if(available<=0)return false;
    move.limit=Math.min(available,this.#expansionLimit);
    if (!this.#preview(move)) return false;
    move.limit=move.reserved=move.tiles.length;
    this.#pending.set(action, move);
    return true;
  }

  applyFrame(frame = {}, settledActions = []) {
    const snapshot = frame.state === undefined ? null : decodeSnapshot(frame.state);
    if (snapshot && snapshot.length !== this.#display.length) {
      throw new RangeError('The board snapshot must match the terrain.');
    }
    if (frame.me !== undefined){
      this.#soldiers=frame.me?.soldiers??0;
      this.#expansionLimit=frame.me?.expansionLimit??0;
    }
    if (frame.me !== undefined) this.#team = frame.me?.team ?? 0;
    else if (frame.team !== undefined) this.#team = frame.team;
    if (frame.closed !== undefined) this.#closed = frame.closed;

    const settled = new Set(settledActions);
    for (const [action, move] of this.#pending) {
      if (this.#closed || (this.#team !== undefined && move.team !== this.#team)) settled.add(action);
    }

    if (snapshot) {
      for (const [tile, move] of this.#predicted) {
        if ((snapshot[tile] & 3) === move.team) move.observed = true;
      }
      for (const action of settled) this.#pending.delete(action);
      this.#authority = snapshot;
      this.#display.set(snapshot);
      const world = this.#world;
      world.counts.fill(0);
      for (let tile = 0; tile < snapshot.length; tile++) {
        const owner = snapshot[tile] & 3;
        world.grid.setOwner(tile, owner);
        if (owner === 1 || owner === 2) world.counts[owner]++;
      }
      this.#predicted.clear();
      for (const move of this.#pending.values()) this.#preview(move);
      return true;
    }
    if (!this.#authority) return false;

    let changed = false;
    let needsRebase = false;
    for (const [tile, packed] of frame.tiles ?? []) {
      const before = this.#authority[tile];
      if (before === undefined || before === packed) continue;
      const oldOwner = before & 3;
      const owner = packed & 3;
      this.#authority[tile] = packed;
      const move = this.#predicted.get(tile);
      if (move && owner === move.team) move.observed = true;
      if (move && ((owner && owner !== move.team) || (oldOwner === move.team && owner !== oldOwner))) {
        needsRebase = true;
      }
      if (oldOwner && oldOwner !== owner && this.#predicted.size &&
          this.#world.grid.neighbors(tile).some(neighbor => this.#predicted.get(neighbor)?.team === oldOwner)) {
        needsRebase = true;
      }
      const next = !owner && move && !move.observed ? move.team : packed;
      if (this.#writeTile(tile, next)) changed = true;
    }

    for (const action of settled) {
      const move = this.#pending.get(action);
      if (!move) continue;
      this.#pending.delete(action);
      for (const tile of move.tiles) {
        this.#predicted.delete(tile);
        if (this.#writeTile(tile, this.#authority[tile])) {
          changed = true;
          needsRebase = true;
        }
      }
    }
    if (needsRebase && this.#pending.size) {
      for (const tile of this.#predicted.keys()) {
        if (this.#writeTile(tile, this.#authority[tile])) changed = true;
      }
      this.#predicted.clear();
      for (const move of this.#pending.values()) {
        if (this.#preview(move)) changed = true;
      }
    }
    return changed;
  }

  #preview(move) {
    // A matching authoritative claim can arrive ahead of its acknowledgment.
    // Wait for settlement rather than applying that same click a second time.
    move.tiles = move.observed ? [] : this.#world.captureArea(move.team, move.action.tile,move.limit);
    this.#world.dirty.clear();
    for (const tile of move.tiles) {
      this.#predicted.set(tile, move);
      this.#display[tile] = move.team;
      this.onClaim?.(tile,move.team);
    }
    return move.tiles.length > 0;
  }

  #writeTile(tile, packed) {
    const before = this.#display[tile];
    if (before === packed) return false;
    const owner = packed & 3;
    const oldOwner = before & 3;
    this.#display[tile] = packed;
    if (owner !== oldOwner) {
      if(owner)this.onClaim?.(tile,owner,oldOwner);
      const world = this.#world;
      world.grid.setOwner(tile, owner);
      if (oldOwner === 1 || oldOwner === 2) world.counts[oldOwner]--;
      if (owner === 1 || owner === 2) world.counts[owner]++;
    }
    return true;
  }
}
