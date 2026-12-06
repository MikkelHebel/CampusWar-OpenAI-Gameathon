// Three seats per campus at opening. Later, fill up to three vacancies on
// the smaller side without counting automated players as human connections.
export function botCounts(players) {
  const target = Math.max(3, players[1], players[2]);
  return [0, Math.min(3,target-players[1]), Math.min(3,target-players[2])];
}

export function chooseBotTile(world, team, random, expandOnly = false, protectedTiles = new Set()) {
  const grid = world.grid;
  const goal = world.homes[2-team];
  let bestTile = -1, bestScore = -Infinity;
  for (let t=0; t<grid.state.length; t++) {
    if (!grid.playable(t) || world.homes.includes(t) || protectedTiles.has(t)) continue;
    const owner = grid.owner(t);
    if (expandOnly && owner) continue;
    if (owner === team ? !world.progress[t] : !world.hasNeighbor(t,team)) continue;
    const distance = Math.abs(t%grid.width-goal%grid.width) +
      Math.abs(Math.floor(t/grid.width)-Math.floor(goal/grid.width));
    const priority = owner === team ? 120 : owner ? 80 : 0;
    const score = priority - distance + random()*12;
    if (score>bestScore) { bestScore=score; bestTile=t; }
  }
  return bestTile;
}

export function botTurn(world, counts, random=Math.random) {
  const first = random()<.5 ? 2 : 1;
  for (let i=0; i<Math.max(counts[1],counts[2]); i++) {
    for (const team of [first,3-first]) {
      if (i>=counts[team]) continue;
      const tile=chooseBotTile(world,team,random);
      if (tile>=0) world.click(team,tile);
    }
  }
}

const animalNames=['Lynx','Otter','Bison','Fox','Moose','Raven','Beaver','Badger','Falcon','Wolf','Cougar','Coyote','Osprey','Elk','Pika'];
export const outpostBounty=15;

function spawnOutpost(game, units, now, protectedTiles) {
  const {world,depots,spec}=game;
  const {grid}=world;
  const team=1+units.length%2;
  const home=world.homes[team-1], rival=world.homes[2-team];
  const reserved=new Set([...world.homes,...depots.map(d=>d.tile),...spec.landmarks.map(l=>l.tile),...units.map(u=>u.tile)]);
  const occupied=[...world.homes,...units.map(u=>u.tile)];
  let best=-1, rating=-Infinity;
  for(const depot of depots)for(const tile of grid.neighbors(depot.tile)){
    if(reserved.has(tile)||protectedTiles.has(tile)||game.buildings[tile]||!grid.playable(tile)||grid.owner(tile))continue;
    const distance=game.distance(tile,home),enemyDistance=game.distance(tile,rival);
    const spacing=Math.min(...occupied.map(anchor=>game.distance(tile,anchor)));
    const score=spacing-.3*distance-Math.max(0,distance-enemyDistance);
    if(score>rating){best=tile;rating=score;}
  }
  if(best<0||!world.claimNeutral(team,best))return false;
  units.push({name:animalNames[units.length],team,tile:best,front:[best],next:now+6000,soldiers:2});
  return true;
}

export function advanceOutposts(game, roster, now, protectedTiles, intervalScale) {
  const {world}=game, {grid}=world;
  let changed=false;
  if(roster.units.length<animalNames.length && now>=roster.nextSpawn){
    spawnOutpost(game,roster.units,now,protectedTiles);
    roster.nextSpawn=now+1200;
    changed=true;
  }
  for(const bot of roster.units){
    if(bot.defeated||bot.next>now)continue;
    changed=true;
    bot.next=now+6000*intervalScale;
    bot.soldiers=Math.min(3,bot.soldiers+1);
    // Expand around the outpost along the edges of its own captured tiles.
    bot.front=bot.front.filter(tile=>grid.owner(tile)===bot.team);
    let best=-1, distance=Infinity;
    for(const origin of bot.front)for(const tile of grid.neighbors(origin)){
      if(protectedTiles.has(tile)||!grid.playable(tile)||grid.owner(tile))continue;
      const steps=game.distance(tile,bot.tile);
      if(steps<distance){best=tile;distance=steps;}
    }
    if(best>=0&&world.click(bot.team,best)){
      bot.front.push(best);
      bot.soldiers--;
    }
  }
  return changed;
}
