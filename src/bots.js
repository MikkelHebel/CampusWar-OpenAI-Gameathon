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
const startingBotSoldiers=500;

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
  const name=animalNames[units.length];
  units.push({id:'@outpost/'+name,bot:true,name,team,tile:best,front:[best],next:now+6000+units.length*250,
    soldiers:startingBotSoldiers,money:0,crates:[]});
  return true;
}

function outpostEconomy(game,bot,built,now){
  if(bot.soldiers<3 && bot.money>=10)return game.act(bot.id,bot.name,{type:'recruit'},now)==='';
  const building=built.get(bot.id);
  if(building && bot.crates.length && building.level<8){
    return game.act(bot.id,bot.name,{type:'upgrade',tile:building.tile},now)==='';
  }
  if(building||bot.money<20)return false;
  const tile=bot.front.find(t=>t!==bot.tile&&!game.buildings[t]&&!game.depots.some(d=>d.tile===t));
  if(tile===undefined)return false;
  const threatened=game.world.grid.neighbors(tile).some(neighbor=>game.world.grid.owner(neighbor)===3-bot.team);
  const kind=bot.money>=25 && threatened?'Hospital':'Factory';
  return game.act(bot.id,bot.name,{type:'build',tile,kind},now)==='';
}

export function advanceOutposts(game, roster, now, protectedTiles, intervalScale) {
  const {world}=game, {grid}=world;
  let changed=false;
  if(roster.units.length<animalNames.length && now>=roster.nextSpawn){
    while(roster.units.length<animalNames.length && spawnOutpost(game,roster.units,now,protectedTiles)){}
    roster.nextSpawn=now+1200;
    changed=true;
  }
  const due=roster.units.filter(bot=>!bot.defeated&&bot.next<=now);
  if(!due.length)return changed;
  const depots=new Map(game.depots.map(d=>[d.tile,d]));
  const named=new Set(roster.units.map(bot=>bot.tile));
  const built=new Map(Object.entries(game.buildings).map(([tile,b])=>[b.player,{tile:Number(tile),level:b.level}]));
  for(const bot of due){
    // A previous outpost in this tick may have taken a landmark or crossed the 90% fill threshold.
    const scores=game.territoryScores();
    const trailing=scores[1]<scores[2]?1:2;
    const assist=Math.abs(scores[1]-scores[2])>=Math.max(4,Math.ceil((scores[1]+scores[2])*.055));
    const settled=world.counts[1]+world.counts[2]>=world.land*.9;
    changed=true;
    bot.next=now+(assist?(bot.team===trailing?5000:7000):6000)*intervalScale;
    // Expand around the outpost along the edges of its own captured tiles.
    bot.front=bot.front.filter(tile=>grid.owner(tile)===bot.team);
    if(outpostEconomy(game,bot,built,now)||!bot.soldiers)continue;
    let best=-1, distance=Infinity;
    for(const origin of bot.front)for(const tile of grid.neighbors(origin)){
      if(protectedTiles.has(tile)||named.has(tile)||world.homes.includes(tile)||!grid.playable(tile))continue;
      const owner=grid.owner(tile);
      if(owner===bot.team || (owner && !(settled || assist&&trailing===bot.team)))continue;
      if(owner && game.people[game.buildings[tile]?.player])continue;
      const steps=game.distance(tile,bot.tile)+(owner?20:0)-(depots.get(tile)?.ready<=now?2:0);
      if(steps<distance){best=tile;distance=steps;}
    }
    if(best>=0&&world.click(bot.team,best)){
      bot.soldiers--;
      if(grid.owner(best)===bot.team){
        bot.front.push(best);
        bot.money++;
        const depot=depots.get(best);
        if(depot)game.award(bot,depot,now);
        game.recentCaptures[best]=now+25000;
        protectedTiles.add(best);
      }
    }
  }
  return changed;
}
