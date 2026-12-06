// Signed-in players are keyed by their SHA-256 IDs.
export function balancerActorId(team) { return '@balancer/' + team; }
export function isBalancerActor(id) { return id === '@balancer/1' || id === '@balancer/2'; }

const factoryLimit = 12;

function balancerEconomy(game, team, actor) {
  let power = 0;
  const assets = [];
  for (const [location, building] of Object.entries(game.buildings)) {
    if (building.player !== actor) continue;
    const tile = Number(location);
    const held = game.world.grid.owner(tile) === team;
    assets.push({ tile, held, ...building });
    if (held && building.kind === 'Factory') power = Math.max(power, building.level);
  }
  return { assets, power };
}

function constructionSite(game, team, near, front, protectedTiles) {
  const { grid, homes, progress } = game.world;
  const occupied = new Set([...homes, ...front.depots.keys(), ...front.landmarks.keys()]);
  let best = -1, bestScore = -Infinity;
  for (const tile of front.connected) {
    if (occupied.has(tile) || protectedTiles.has(tile) || game.buildings[tile] || progress[tile]) continue;
    const support = grid.neighbors(tile).filter(n => grid.owner(n) === team).length;
    const score = support * 4 - game.distance(tile, near);
    if (score > bestScore) { best = tile; bestScore = score; }
  }
  return best;
}

function economyCommand(game, team, player, assets, focus, near, now, options) {
  const { front, protectedTiles, random } = options;
  if (now < (focus.nextEconomyAt ?? 0)) return null;
  const factory = assets.find(b => b.held && b.kind === 'Factory');
  const hospital = assets.find(b => b.kind === 'Hospital');
  let action;
  if (player.crates.length) {
    const strength = 2 ** player.crates[0];
    if (factory?.held && factory.level + strength <= factoryLimit && (!hospital || random() < .55)) {
      action = { type: 'upgrade', tile: factory.tile };
    } else if (!factory || (!hospital && strength <= 8)) {
      const kind = !factory ? 'Factory' : 'Hospital';
      if (!game.spec.buildingKinds || game.spec.buildingKinds.includes(kind)) {
        const tile = constructionSite(game, team, kind === 'Factory' ? game.world.homes[team - 1] : near, front, protectedTiles);
        if (tile >= 0) action = { type: 'build', kind, tile };
      }
    } else if (hospital?.held && hospital.level + strength <= 8) {
      action = { type: 'upgrade', tile: hospital.tile };
    }
  }
  if (!action && player.money >= 10 && player.soldiers < 3) action = { type: 'recruit' };
  return action;
}

function extendBalancerFront(game, team, front, origin, now) {
  const { grid, progress } = game.world;
  const queue = [origin];
  for (const tile of queue) {
    if (progress[tile] || front.depots.get(tile)?.ready <= now) front.tiles.add(tile);
    for (const neighbor of grid.neighbors(tile)) {
      if (front.connected.has(neighbor)) continue;
      if (grid.owner(neighbor) === team) {
        front.connected.add(neighbor);
        queue.push(neighbor);
      } else if (grid.playable(neighbor)) {
        front.tiles.add(neighbor);
      }
    }
  }
}

export function makeBalancerFront(game, team, now) {
  const origin = game.world.homes[team - 1];
  const front = {
    connected: new Set([origin]),
    tiles: new Set(),
    depots: new Map(game.depots.map(depot => [depot.tile, depot])),
    landmarks: new Map()
  };
  for (const l of game.spec.landmarks) {
    front.landmarks.set(l.tile, (front.landmarks.get(l.tile) ?? 0) + (l.points ?? 10));
  }
  extendBalancerFront(game, team, front, origin, now);
  return front;
}

function updateBalancerFront(game, team, front, tile, now) {
  const { grid } = game.world;
  if (grid.owner(tile) !== team) return;
  front.connected.add(tile);
  extendBalancerFront(game, team, front, tile, now);
}

// Include every possible reinforcement from one press in the point limit.
function safeBalancerClick(game, team, tile, reserve, front, canTouch, maxSwing) {
  const { grid, progress } = game.world;
  if (!canTouch(tile)) return false;
  const owner = grid.owner(tile);
  if (owner === team) return true;
  const extraHits = owner ? Math.max(0, 2 - progress[tile]) : 0;
  if (reserve < extraHits) return true;
  let swing = (owner ? 2 : 1) * (1 + (front.landmarks.get(tile) ?? 0));
  if (swing > maxSwing) return false;
  let spare = reserve - extraHits;
  if (spare <= 0) return true;
  const captured = [tile], seen = new Set(captured);
  for (const origin of captured) {
    for (const next of grid.neighbors(origin)) {
      if (seen.has(next) || grid.owner(next) || !grid.playable(next)) continue;
      if (!canTouch(next)) return false;
      swing += 1 + (front.landmarks.get(next) ?? 0);
      if (swing > maxSwing) return false;
      if (--spare === 0) return true;
      seen.add(next);
      captured.push(next);
    }
  }
  return true;
}

// Choose a front objective from available moves and work it for a limited time.
function refreshCampaign(game, team, now, focus, front, random) {
  if (focus.campaign?.until > now) return;
  const { grid, homes } = game.world;
  const buffer = Math.min(5, Math.max(1, Math.floor(game.distance(homes[0], homes[1]) / 3)));
  const rival = homes[2 - team];
  const objectives = [...front.tiles].filter(tile =>
    grid.owner(tile) === 3 - team && game.distance(tile, rival) > buffer);
  if (!objectives.length) {
    delete focus.campaign;
    return;
  }
  focus.campaign = {
    tile: objectives[Math.floor(random() * objectives.length)],
    until: now + 85_000 + random() * 145_000,
    assault: random() < .72
  };
}

function chooseBalancerClick(game, team, now, focus, options, reserve) {
  const { grid, homes, progress } = game.world;
  const { allyTile, rivalTile, front, maxSwing, protectedTiles, random } = options;
  const duelTile = [allyTile, rivalTile].filter(tile => grid.valid(tile))
    .sort((a, b) => game.distance(a, homes[team - 1]) - game.distance(b, homes[team - 1]))[0];
  const homeBuffer = Math.min(5, Math.max(1, Math.floor(game.distance(homes[0], homes[1]) / 3)));
  const canTouch = tile => !homes.includes(tile) && game.distance(tile, homes[2 - team]) > homeBuffer
    && !protectedTiles.has(tile) && !(options.campaign && options.recentCaptures?.[tile] > now)
    && (!game.buildings[tile] || grid.owner(tile) !== 3 - team || isBalancerActor(game.buildings[tile].player));
  const campaign = options.campaign ? focus.campaign : null;
  const actor = balancerActorId(team);
  const neutralReserve = Math.max(0, game.expansionLimit(actor) - 1);
  let best = -1, bestScore = -Infinity;
  for (const tile of front.tiles) {
    const owner = grid.owner(tile);
    if (owner !== team && !game.people[actor].soldiers) continue;
    const hits = progress[tile];
    const depot = front.depots.get(tile)?.ready <= now;
    if (owner === team && !depot && !hits) {
      front.tiles.delete(tile);
      continue;
    }
    const support = grid.neighbors(tile).filter(n => front.connected.has(n)).length;
    if (owner !== team && !support) continue;
    // Leave the shared crate for a teammate already near it.
    if (depot && grid.valid(allyTile) && game.distance(tile, allyTile) <= 3) continue;
    let score;
    if (depot && owner === team) score = 84;
    else if (owner === team) score = 45 + hits * 12 + support * 3;
    else if (owner) score = (support >= 2 ? 23 : 4) + hits * 19;
    else score = 36;
    if (owner !== team) {
      score += (support - 1) * 18;
      if (depot) score += 24;
      score += Math.min(10, front.landmarks.get(tile) ?? 0);
    }
    score -= game.distance(tile, homes[team - 1]) * .52;
    if (grid.valid(duelTile)) score += Math.max(0, (options.duel ? 44 : 14) - game.distance(tile, duelTile) * 6);
    if (focus.until > now) score += Math.max(0, 11 - game.distance(tile, focus.tile) * 3);
    if (campaign) {
      const distance = game.distance(tile, campaign.tile);
      const objective = Math.max(0, 1 - distance / 25);
      if (owner === team) score += (campaign.assault ? -48 : -15) + objective * 26;
      else score += (owner ? 17 : 0) + objective * (campaign.assault ? 105 : 55);
    }
    score += random() * 7;
    if (score <= bestScore || !safeBalancerClick(game, team, tile, owner ? reserve : neutralReserve, front, canTouch, maxSwing)) continue;
    best = tile;
    bestScore = score;
  }
  return best < 0 ? null : { type: 'click', tile: best };
}

// Search from the connected border so water and rival territory count as
// barriers. A neutral order aimed at this depot follows the game's own route.
function openingDepot(game, team, player, now, options) {
  const { front, protectedTiles } = options;
  const { grid } = game.world;
  const ready = new Set(game.depots.filter(d => d.ready <= now && !protectedTiles.has(d.tile)).map(d => d.tile));
  for (const tile of ready) {
    if (front.connected.has(tile)) return tile;
  }
  const seen = new Set();
  let layer = [...front.tiles];
  for (let cost = 1; cost <= player.soldiers && layer.length; cost++) {
    const next = [];
    for (const tile of layer) {
      if (seen.has(tile) || !grid.playable(tile) || grid.owner(tile) || protectedTiles.has(tile)) continue;
      seen.add(tile);
      if (ready.has(tile)) return tile;
      for (const neighbor of grid.neighbors(tile)) if (!seen.has(neighbor)) next.push(neighbor);
    }
    layer = next;
  }
  return -1;
}

export function playBalancerMove(game, team, now, focus, options) {
  const actor = balancerActorId(team);
  const name = 'Match balancer';
  if (!game.people[actor] && game.act(actor, name, { type: 'join', team }, now)) return null;
  const player = game.people[actor];
  const { random, front } = options;
  const { assets, power } = balancerEconomy(game, team, actor);
  const near = options.allyTile ?? options.rivalTile ?? focus.tile ?? game.world.homes[team - 1];
  const economy = options.allowEconomy && economyCommand(game, team, player, assets, focus, near, now, options);
  if (economy && !game.act(actor, name, economy, now)) {
    focus.nextEconomyAt = now + 2400 + random() * 4300;
    return economy;
  }
  if (options.campaign) refreshCampaign(game, team, now, focus, front, random);
  const reserve = Math.min(Math.max(0, player.soldiers - 1), power);
  const depot = !assets.some(b => b.held && b.kind === 'Factory') && !player.crates.length
    ? openingDepot(game, team, player, now, options) : -1;
  let action = depot >= 0 ? {type: 'click', tile: depot} : chooseBalancerClick(game, team, now, focus, options, reserve);
  // A neutral order spends a whole group. Allow one group to move when the
  // trailing campus (or an empty match) cannot make a smaller gain.
  const orderSize = game.expansionLimit(actor);
  if (!action && (options.watching || game.director.assist === team) && options.maxSwing < orderSize) {
    action = chooseBalancerClick(game, team, now, focus, { ...options, maxSwing: orderSize }, reserve);
  }
  if (!action) return null;
  const owner = game.world.grid.owner(action.tile);
  game.protectedTiles = options.protectedTiles;
  try {
    if (game.act(actor, name, action, now)) return null;
  } finally {
    delete game.protectedTiles;
  }
  if (owner !== team) updateBalancerFront(game, team, front, action.tile, now);
  if (!(focus.until > now) || game.distance(focus.tile, action.tile) > 4) {
    focus.tile = action.tile;
    focus.until = now + 1500 + random() * 3200;
  }
  return { ...action, capturedEnemy: owner === 3 - team && game.world.grid.owner(action.tile) === team };
}
