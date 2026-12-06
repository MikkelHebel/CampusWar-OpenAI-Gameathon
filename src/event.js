import { World, neutralClaimSize } from './world.js';
import { advanceOutposts, botCounts, botTurn, chooseBotTile, outpostBounty } from './bots.js';

// December 5, 2026 at 22:00 America/Toronto (EST).
export const deadline = Date.parse('2026-12-06T03:00:00Z');
export const buildingPrices = Object.freeze({Factory:20, Hospital:25, 'Missile Silo':35});
export const voyageCost = 4;
const kinds = ['Factory','Missile Silo','Auto Collect','Hospital','Gift'];
const depotDelay = 30000;
const depotsPerLandTile = 85 / 15_000;
const depotLayouts = new WeakMap();
const claimInterval = 400;
const startingSoldiers = 2 * neutralClaimSize;
const reserveInterval = 1500;
const botInterval = 4000;
const tileText = new TextDecoder();
const tileCode = (bytes, ascii) => {
  if(bytes.toBase64)return bytes.toBase64();
  if(ascii)return btoa(tileText.decode(bytes));
  let raw = '';
  for (let start=0;start<bytes.length;start+=8192) raw+=String.fromCharCode(...bytes.subarray(start,start+8192));
  return btoa(raw);
};

// Players, bots and factory reinforcements all apply their hits through World.click.
class EventWorld extends World {
  constructor(spec, bytes, event) {
    super(spec, bytes);
    this.event = event;
  }

  click(team, tile) {
    const owner = this.grid.owner(tile);
    if (owner && team === 3 - owner && this.grid.playable(tile) &&
        !this.homes.includes(tile) && this.hasNeighbor(tile, team)) {
      const hospital = this.event.coveringHospital(tile, owner);
      if (hospital) {
        // Six incoming hits cause five points of damage (+20% effective defense).
        hospital.defenseHits = ((hospital.defenseHits ?? 0) + 1) % 6;
        if (hospital.defenseHits === 0) return true;
      }
    }
    return super.click(team, tile);
  }
}

export class EventGame {
  constructor(spec, bytes, now, saved) {
    this.spec=spec;
    this.world=new EventWorld(spec,bytes,this);
    this.people=Object.assign(Object.create(null),saved?.people);
    this.buildings=saved?.buildings??{};
    this.timedExpansion=spec.claimMode==='timed';
    this.teamSoldiers=spec.startingTeamSoldiers
      ? saved?.teamSoldiers??[0,spec.startingTeamSoldiers,spec.startingTeamSoldiers]
      : null;
    this.teamReserveAt=saved?.teamReserveAt??[0,now,now];
    this.recentCaptures=saved?.recentCaptures??{};
    this.botOpening=saved?.botOpening??null;
    this.botRoster=saved?.botRoster??null;
    this.lastTick=saved?.lastTick??now;
    if(this.timedExpansion)for(const p of Object.values(this.people))p.lastReserve??=this.lastTick;
    this.depots=this.makeDepots(saved?.depots);
    if(saved){
      this.world.counts=[...saved.counts];
      const raw=atob(saved.board);
      const {grid,progress}=this.world;
      for(let t=0;t<raw.length;t++){
        const v=raw.charCodeAt(t);grid.state[t]=v&3;progress[t]=v>>2;
      }
    }
  }
  nearest(t){
    const g=this.world.grid;
    if(g.playable(t))return t;
    const seen=new Set([t]);for(const x of seen)for(const n of g.neighbors(x)){
      if(g.playable(n))return n;seen.add(n);
    }
  }
  makeDepots(saved) {
    const { grid, land } = this.world;
    let layout = depotLayouts.get(this.spec);
    if (!layout || layout.terrain !== grid.terrain || layout.land !== land) {
      layout = { terrain: grid.terrain, land, tiles: this.placeDepots() };
      depotLayouts.set(this.spec, layout);
    }
    const savedByTile = new Map(saved?.map(depot => [depot.tile, depot]));
    return layout.tiles.map(tile => {
      const depot = savedByTile.get(tile);
      const ready = depot?.ready ?? 0;
      return { tile, ready, started: depot?.started ?? Math.max(0, ready - depotDelay) };
    });
  }
  placeDepots() {
    const { grid, land } = this.world;
    const { depots, homes, landmarks } = this.spec;
    if (depots?.length === 0) return [];

    const reachable = new Set(homes);
    const landNeighbors = new Array(grid.terrain.length);
    for (const tile of reachable) {
      const neighbors = grid.neighbors(tile).filter(neighbor => grid.playable(neighbor));
      landNeighbors[tile] = neighbors;
      for (const neighbor of neighbors) reachable.add(neighbor);
    }
    const reserved = new Set([...homes, ...landmarks.map(landmark => landmark.tile)]);
    const candidates = [...reachable].filter(tile => !reserved.has(tile)).sort((a, b) => a - b);
    const count = Math.min(candidates.length, Math.max(1, Math.round(land * depotsPerLandTile)));

    // Older maps use offsets near their campuses for the initial depots.
    const [east, west] = homes;
    const classicOffsets = [
      east + 3, west + 3, west + 18, east - 20, west + 40, east - 48, west + 62, west + 67 + grid.width * 9
    ];
    const anchors = depots ?? classicOffsets.filter(tile => grid.valid(tile)).map(tile => this.nearest(tile));
    const tiles = [...new Set(anchors.filter(tile => reachable.has(tile) && !reserved.has(tile)))].slice(0, count);
    if (tiles.length === count) return tiles;

    // Add depots where the shortest land route to an existing one is longest.
    const distances = new Int32Array(grid.terrain.length).fill(grid.terrain.length);
    const addDistancesFrom = tile => {
      const queue = [tile];
      distances[tile] = 0;
      for (const current of queue) {
        const nextDistance = distances[current] + 1;
        for (const neighbor of landNeighbors[current]) {
          if (nextDistance >= distances[neighbor]) continue;
          distances[neighbor] = nextDistance;
          queue.push(neighbor);
        }
      }
    };
    for (const tile of tiles) addDistancesFrom(tile);
    while (tiles.length < count) {
      let farthest = candidates[0];
      for (const tile of candidates) {
        if (distances[tile] > distances[farthest]) farthest = tile;
      }
      tiles.push(farthest);
      addDistancesFrom(farthest);
    }
    return tiles;
  }
  distance(a,b){
    const w=this.spec.width;return Math.abs(a%w-b%w)+Math.abs(Math.floor(a/w)-Math.floor(b/w));
  }
  coveringHospital(tile, team) {
    let nearest = null;
    let bestDistance = Infinity;
    for (const [location, building] of Object.entries(this.buildings)) {
      if (building.kind !== 'Hospital') continue;
      const owner=this.actor(building.player);
      if (!owner || owner.defeated || owner.team !== team ||
          this.world.grid.owner(Number(location)) !== team) continue;
      const distance = this.distance(Number(location), tile);
      if (distance <= 2 + building.level && distance < bestDistance) {
        nearest = building;
        bestDistance = distance;
      }
    }
    return nearest;
  }
  territoryScores(){
    const scores=[...this.world.counts];
    for(const l of this.spec.landmarks){const owner=this.world.grid.owner(l.tile);if(owner)scores[owner]+=l.points??10;}
    return scores;
  }
  scores(){
    const s=this.territoryScores();
    if(this.timedExpansion)return s;
    const floor=Math.ceil(Math.max(s[1],s[2])*.90);
    return [0,Math.max(floor,s[1]),Math.max(floor,s[2])];
  }
  award(p,d,now){
    if(d.ready>now||this.world.grid.owner(d.tile)!==p.team)return false;
    const score=this.territoryScores(),behind=score[p.team]<score[3-p.team]*.90;
    const r=Math.random(),tier=r<.015?4:r<.065?3:r<.20?2:r<.50?1:0;
    p.crates.push(tier);p.money+=10*2**tier;
    const collections=p.collections??=[];
    collections.push({id:(collections.at(-1)?.id??0)+1,tile:d.tile});
    if(collections.length>6)collections.shift();
    d.started=now;
    d.ready=now+(behind?depotDelay/2:depotDelay);
    return true;
  }
  tick(now){
    if(now>=deadline)return false;
    const claimed=this.timedExpansion && this.advanceClaims(now);
    const bots=this.timedExpansion && this.advanceOpeningBots(now);
    const replenished=this.timedExpansion && this.replenishReserves(now);
    if(now-this.lastTick<1000)return claimed||bots||replenished;
    const seconds=Math.floor((now-this.lastTick)/1000);
    this.lastTick+=seconds*1000;
    // Credit the preceding interval to factories held before this bot turn.
    for(const [at,factory] of Object.entries(this.buildings)){
      if(factory.kind!=='Factory')continue;
      const producer=this.actor(factory.player);
      if(producer && !producer.defeated && this.world.grid.owner(+at)===producer.team){
        this.changeSoldiers(producer,factory.level*seconds);
      }
    }
    if(!this.timedExpansion)botTurn(this.world,botCounts(this.online(now)));
    for(const [at,b] of Object.entries(this.buildings)){
      const p=this.actor(b.player);
      if(!p||p.defeated||this.world.grid.owner(+at)!==p.team)continue;
      if(b.kind==='Auto Collect')for(const d of this.depots){
        if(this.distance(+at,d.tile)<=2+b.level)this.award(p,d,now);
      }
    }
    return true;
  }
  replenishReserves(now){
    let changed=false;
    const capacities=[0,this.reserveCapacity(1),this.reserveCapacity(2)];
    if(this.teamSoldiers){
      const active=this.online(now);
      for(const team of [1,2]){
        if(!active[team]||this.teamSoldiers[team]>=capacities[team])continue;
        const since=Math.max(this.teamReserveAt[team],now-30000);
        const intervals=Math.floor((now-since)/reserveInterval);
        if(!intervals)continue;
        this.teamSoldiers[team]=Math.min(capacities[team],this.teamSoldiers[team]+intervals);
        this.teamReserveAt[team]=since+intervals*reserveInterval;
        changed=true;
      }
      return changed;
    }
    for(const p of Object.values(this.people)){
      const capacity=capacities[p.team];
      if(now-p.seen>=30000 || p.soldiers>=capacity)continue;
      const since=Math.max(p.lastReserve,now-30000);
      const intervals=Math.floor((now-since)/reserveInterval);
      if(intervals<=0)continue;
      p.soldiers=Math.min(capacity,p.soldiers+intervals*Math.floor(capacity/startingSoldiers));
      p.lastReserve=since+intervals*reserveInterval;
      changed=true;
    }
    return changed;
  }
  online(now){
    const count=[0,0,0];for(const p of Object.values(this.people))if(now-p.seen<30000)count[p.team]++;
    return count;
  }
  actor(id){
    return this.people[id]??this.botRoster?.units.find(bot=>bot.id===id);
  }
  soldiersFor(p){
    return this.teamSoldiers&&!p.bot?this.teamSoldiers[p.team]:p.soldiers;
  }
  changeSoldiers(p,change,at){
    if(at!==undefined&&this.soldiersFor(p)>=this.reserveCapacity(p.team)){
      if(this.teamSoldiers&&!p.bot)this.teamReserveAt[p.team]=at;
      else p.lastReserve=at;
    }
    if(this.teamSoldiers&&!p.bot)this.teamSoldiers[p.team]+=change;
    else p.soldiers+=change;
  }
  reinforcementBudget(id){
    const player=this.people[id], grid=this.world.grid;
    const soldiers=this.soldiersFor(player);
    if(!soldiers)return 0;
    let power=0; // Factories increase the base size of an expansion order.
    for(const [at,asset] of Object.entries(this.buildings)){
      if(asset.kind==='Factory'&&asset.player===id&&grid.owner(+at)===player.team){
        power=Math.max(power,asset.level);
      }
    }
    return Math.min(power,soldiers);
  }
  expansionLimit(id){
    return Math.min(this.soldiersFor(this.people[id]),neutralClaimSize+this.reinforcementBudget(id));
  }
  reserveCapacity(team){
    return (this.spec.startingTeamSoldiers??startingSoldiers)+Math.floor(this.world.counts[team]/64);
  }
  orderClaim(id,tile,owner,now){
    const p=this.people[id];
    if(p.claim)return 'Your soldiers are already advancing.';
    if(!this.soldiersFor(p))return 'Out of soldiers. Wait for reserves or recruit at the command post.';
    const limit=Math.min(this.expansionLimit(id),24);
    const tiles=owner
      ? (this.world.homes.includes(tile) || !this.world.hasNeighbor(tile,p.team) ? [] : Array(Math.min(limit,4)).fill(tile))
      : this.world.planWave(p.team,tile,limit);
    if(!tiles.length)return 'Choose land reachable from your border.';
    p.claim={tiles,team:p.team,enemy:!!owner, next:now+claimInterval,index:0,cue:'blocked'};
    return '';
  }
  sail(p,tile,now){
    if(p.claim)return 'Your soldiers are already advancing.';
    if(this.soldiersFor(p)<voyageCost)return 'Sailing costs '+voyageCost+' soldiers.';
    const distance=this.world.waterDistance(p.team,tile);
    if(!distance)return 'Choose a neutral coastal tile reachable from a coast your campus holds.';
    this.changeSoldiers(p,-voyageCost,now);
    const travel=Math.min(9000,Math.max(2400,distance*28));
    p.claim={tiles:[tile],index:0,team:p.team,voyage:true,next:now+travel,cue:'blocked'};
    return '';
  }
  defeatOutpost(p,tile){
    const bot=this.botRoster?.units.find(unit=>unit.tile===tile&&!unit.defeated&&unit.team!==p.team);
    if(!bot)return;
    bot.defeated=true;
    p.money+=outpostBounty;
    return bot.name;
  }
  protectCapture(tile,now){
    if(this.spec.namedOutposts)this.recentCaptures[tile]=now+12000;
  }
  advanceClaims(now){
    const players=Object.values(this.people).filter(p=>p.claim?.next<=now);
    let changed=false;
    // Resolve due steps in scheduled order when several players share a front.
    while(players.length){
      players.sort((a,b)=>a.claim.next-b.claim.next);
      const p=players[0];
      if(p.claim.next>now)break;
      changed=true;
      const order=p.claim,tile=order.tiles[order.index++];
      const grid=this.world.grid, owner=grid.owner(tile);
      if(order.voyage){
        if(p.team===order.team && this.world.claimNeutral(p.team,tile)){
          p.money++;
          this.protectCapture(tile,order.next);
          const depot=this.depots.find(d=>d.tile===tile);
          order.cue=depot&&this.award(p,depot,order.next)?'crate':'capture';
          order.message='Beachhead established.';
        }else order.message='Landing blocked. Choose another coast.';
      }else if(p.team!==order.team || !this.soldiersFor(p) || (!order.enemy&&owner===3-p.team)){
        order.index=order.tiles.length;
      }else if(owner!==p.team){
        if(!this.world.click(p.team,tile))order.index=order.tiles.length;
        else{
          this.changeSoldiers(p,-1,order.next);
          const gained=grid.owner(tile)===p.team;
          if(gained){
            p.money++;
            this.protectCapture(tile,order.next);
            const bot=this.defeatOutpost(p,tile);
            if(bot)order.message=bot+' defeated · +'+outpostBounty+' credits';
          }
          const depot=gained&&this.depots.find(d=>d.tile===tile);
          const crate=depot&&this.award(p,depot,order.next);
          if(gained&&this.spec.landmarks.some(l=>l.tile===tile))order.cue='landmark';
          else if(crate&&order.cue!=='landmark')order.cue='crate';
          else if(gained&&['blocked','hit'].includes(order.cue))order.cue='capture';
          else if(order.cue==='blocked')order.cue='hit';
          if(order.enemy&&gained)order.index=order.tiles.length;
        }
      }else if(order.enemy)order.index=order.tiles.length;
      order.next+=claimInterval;
      if(order.index===order.tiles.length){
        p.claimResult={seq:(p.claimResult?.seq??0)+1,cue:order.cue,...(order.message?{message:order.message}:{})};
        delete p.claim;
        players.shift();
      }
    }
    return changed;
  }
  advanceOpeningBots(now){
    if(deadline-now<=15000)return false;
    if(this.spec.namedOutposts){
      this.botRoster??={nextSpawn:now,units:[]};
      const protectedTiles=new Set(Object.values(this.people).flatMap(p=>p.claim?.tiles.slice(p.claim.index)??[]));
      for(const [tile,expires] of Object.entries(this.recentCaptures)){
        if(expires>now)protectedTiles.add(Number(tile));
        else delete this.recentCaptures[tile];
      }
      return advanceOutposts(this,this.botRoster,now,protectedTiles,deadline-now<=60000?2:1);
    }
    if(!this.botOpening){
      if(!Object.keys(this.people).length)return false;
      this.botOpening={start:now,next:[0,now+3000,now+5000],reserves:[0,1,1]};
      return true;
    }
    const opening=now-this.botOpening.start<20000;
    const scores=this.territoryScores();
    const trailing=scores[1]<scores[2]?1:2;
    const gap=scores[3-trailing]-scores[trailing];
    const assisting=!opening && gap>=Math.max(4,Math.ceil((scores[1]+scores[2])*.055));
    const taper=deadline-now<=60000?2:1;
    if(this.botOpening.next.slice(1).every(next=>next>now))return false;
    const protectedTiles=new Set(Object.values(this.people).flatMap(p=>p.claim?.tiles.slice(p.claim.index)??[]));
    let changed=false;
    for(const team of [1,2]){
      if(now<this.botOpening.next[team])continue;
      const interval=assisting?(trailing===team?3000:5000):botInterval;
      this.botOpening.next[team]=now+interval*taper;
      const reserves=this.botOpening.reserves??=[0,1,1];
      reserves[team]=Math.min(4,reserves[team]+1);
      const tile=chooseBotTile(this.world,team,Math.random,opening,protectedTiles);
      if(tile>=0 && reserves[team] && this.world.click(team,tile))reserves[team]--;
      changed=true;
    }
    return changed;
  }
  reinforce(id,origin,now){
    const player=this.people[id], grid=this.world.grid;
    let remaining=this.reinforcementBudget(id);
    const spend=tile=>{
      if(!this.world.click(player.team,tile))return false;
      remaining--;
      player.soldiers--;
      const depot=this.depots.find(d=>d.tile===tile);
      if(depot)this.award(player,depot,now);
      return true;
    };
    // Concentrate on the clicked enemy first. Expand only from land captured
    // by this press, so reinforcements cannot skip a coast or an enemy tile.
    while(remaining>0&&grid.owner(origin)!==player.team){
      if(!spend(origin))return;
    }
    const captured=[origin];
    for(const from of captured){
      if(!remaining)break;
      for(const neighbor of grid.neighbors(from)){
        if(!remaining)break;
        if(grid.playable(neighbor)&&!grid.owner(neighbor)&&spend(neighbor))captured.push(neighbor);
      }
    }
  }
  // Each entry describes the actual result of that player's order. Other
  // players' turns and the bot tick run outside this batch.
  applyActions(id,name,actions,now){
    let error='';
    const cues=actions.map(action=>{
      const player=this.people[id];
      const before=action?.type==='click' && player && this.world.grid.playable(action.tile) && {
        land:this.world.counts[player.team],
        crates:player.crates.length,
        claim:player.claim,
        tile:this.world.packed(action.tile),
        neutralOrRivalLandmarks:this.spec.landmarks.filter(({tile})=>this.world.grid.owner(tile)!==player.team)
      };
      const message=this.act(id,name,action,now);
      if(message){error=message;return 'blocked';}
      if(action.type==='join')return player?null:'confirm';
      if(action.type==='build' && action.kind==='Factory')return 'build-factory';
      if(action.type==='recruit' || action.type==='gift')return 'confirm';
      if(action.type==='sail')return 'confirm';
      if(!before)return action.type;
      if(this.timedExpansion && player.claim && player.claim!==before.claim)return null;
      if(before.neutralOrRivalLandmarks.some(({tile})=>this.world.grid.owner(tile)===player.team))return 'landmark';
      if(player.crates.length>before.crates)return 'crate';
      if(this.world.counts[player.team]>before.land)return 'capture';
      if(this.world.packed(action.tile)!==before.tile)return 'hit';
      return 'blocked';
    });
    return {error,cues};
  }
  act(id,name,a,now){
    if(now>=deadline)return 'Match finished';
    if(!a||typeof a!=='object')return 'Invalid action';
    let p=this.actor(id);
    if(a.type==='join'){
      if(![1,2].includes(a.team))return 'Choose a campus';
      if(!p){
        this.people[id]={team:a.team,name,money:0,soldiers:this.teamSoldiers?0:startingSoldiers,crates:[],seen:now,lastReserve:now};
        if(this.timedExpansion&&!this.botOpening&&!this.botRoster)this.advanceOpeningBots(now);
      }
      else if(p.team!==a.team)return 'Your campus is already set';
      return '';
    }
    if(!p || p.defeated)return 'Choose a campus first';
    p.seen=now;
    const t=a.tile,g=this.world.grid, b=this.buildings[t];
    if(this.timedExpansion&&a.type==='sail')return this.sail(p,t,now);
    if(a.type==='click'){
      if(!g.playable(t))return 'Choose land';
      const depot=this.depots.find(d=>d.tile===t);
      if(depot&&this.award(p,depot,now))return '';
      const owner=g.owner(t);
      if(this.timedExpansion&&owner!==p.team)return this.orderClaim(id,t,owner,now);
      if(owner!==p.team && !p.soldiers)return 'Out of soldiers. Recruit at the Command post.';
      if(!owner){
        const limit=this.expansionLimit(id);
        const captured=this.world.captureArea(p.team,t,limit);
        p.soldiers-=captured.length;
        for(const readyDepot of this.depots){
          if(captured.includes(readyDepot.tile))this.award(p,readyDepot,now);
        }
        return '';
      }
      if(!this.world.click(p.team,t))return '';
      if(owner!==p.team){
        p.soldiers--;
        if(p.soldiers)this.reinforce(id,t,now);
      }
      if(depot)this.award(p,depot,now);
      return '';
    }
    if(a.type==='recruit'){
      if(p.money<10)return 'Recruiting needs 10 credits';
      p.money-=10;this.changeSoldiers(p,5);return '';
    }
    if(a.type==='open-crate'){
      if(p.crateDraw)return 'Choose a blueprint from your open crate.';
      const index=p.crates.indexOf(a.tier);
      if(index<0)return 'Choose a tier from your crate bank.';
      const available=[...(this.spec.buildingKinds??kinds)];
      const offers=[];
      while(offers.length<3&&available.length){
        offers.push(...available.splice(Math.floor(Math.random()*available.length),1));
      }
      p.crates.splice(index,1);
      p.crateDraw={id:crypto.randomUUID(),tier:a.tier,offers};
      return '';
    }
    if(a.type==='choose-blueprint'){
      const draw=p.crateDraw;
      if(!draw||draw.id!==a.draw||!draw.offers.includes(a.kind))return 'Choose a blueprint from your open crate.';
      (p.blueprints??=[]).push({id:draw.id,kind:a.kind,tier:draw.tier});
      p.crateDraw=null;
      return '';
    }
    if(a.type==='gift'){
      const to=this.people[a.to];
      if(!to||to===p||to.team!==p.team)return 'Choose a teammate';
      const station=Object.entries(this.buildings).filter(([at,h])=>h.player===id&&h.kind==='Gift'&&g.owner(+at)===p.team).sort((a,b)=>b[1].level-a[1].level)[0];
      if(!station)return 'Build a Gift station first';
      if(![a.money,a.soldiers].every(x=>Number.isSafeInteger(x)&&x>=0)||a.money+a.soldiers===0||a.money>p.money||a.soldiers>this.soldiersFor(p))return 'Check the gift amounts';
      if(a.money+a.soldiers>50*station[1].level)return 'Transfer limit is 50 resources per station level';
      p.money-=a.money;this.changeSoldiers(p,-a.soldiers);
      to.money+=a.money;this.changeSoldiers(to,a.soldiers);return '';
    }
    if(a.type==='launch'){
      const silo=this.buildings[a.from];
      if(!silo||silo.player!==id||silo.kind!=='Missile Silo'||g.owner(+a.from)!==p.team||now<silo.ready)return 'Choose a ready silo';
      if(!g.playable(t)||g.owner(t)!==3-p.team||this.spec.homes.includes(t))return 'Choose opposing territory';
      const area=new Set([t]);let cleared=0;
      for(const tile of area){
        if(g.owner(tile)!==3-p.team||this.spec.homes.includes(tile))continue;
        g.setOwner(tile,0);this.world.counts[3-p.team]--;this.world.progress[tile]=0;this.world.dirty.add(tile);
        this.defeatOutpost(p,tile);
        for(const n of g.neighbors(tile)){
          area.add(n);
          if(this.world.progress[n]&&!this.world.hasNeighbor(n,3-g.owner(n))){
            this.world.progress[n]=0;this.world.dirty.add(n);
          }
        }
        if(++cleared>=1+silo.level*2)break;
      }
      silo.ready=now+30000;return '';
    }
    if(!['build','upgrade'].includes(a.type)||!g.playable(t))return 'Choose playable land';
    const blueprintIndex=Object.hasOwn(a,'blueprint') ? p.blueprints?.findIndex(item=>item.id===a.blueprint)??-1 : -1;
    if(Object.hasOwn(a,'blueprint')&&blueprintIndex<0)return 'Keep a blueprint from an open crate first.';
    const blueprint=p.blueprints?.[blueprintIndex];
    if(a.type==='build'){
      if(g.owner(t)!==p.team)return 'Build on a tile your campus controls.';
      const kind=blueprint?.kind??a.kind;
      if(!(this.spec.buildingKinds??kinds).includes(kind)||b)return 'Choose an empty tile and a building';
      let rarity=blueprint?.tier??0;
      if(!blueprint&&this.timedExpansion){
        const price=buildingPrices[kind];
        if(!price)return 'Choose an available building';
        if(p.money<price)return a.kind+' costs '+price+' credits';
        p.money-=price;
      }else if(!blueprint){
        if(!p.crates.length)return 'Capture a ready crate first';
        rarity=p.crates.shift();
      }
      this.buildings[t]={kind,level:2**rarity,rarity,player:id,ready:0};
    }else{
      if(!b||b.player!==id)return 'Choose one of your buildings';
      if(blueprint&&b.kind!==blueprint.kind)return 'Choose a '+blueprint.kind+' you own.';
      if(!blueprint&&this.timedExpansion)return 'Keep a matching blueprint from an open crate first.';
      if(!blueprint&&!p.crates.length)return 'Capture a ready crate first';
      const rarity=blueprint?.tier??p.crates.shift();
      b.level+=2**rarity;
      b.rarity=Math.max(b.rarity??0,rarity);
    }
    if(blueprint)p.blueprints.splice(blueprintIndex,1);
    return '';
  }
  save(){
    const {grid,progress}=this.world;
    const bytes=new Uint8Array(progress.length);
    let bits=0;
    for(let tile=0;tile<bytes.length;tile++){
      bytes[tile]=(grid.state[tile]&0xfff)|(progress[tile]<<2);
      bits|=bytes[tile];
    }
    return {board:tileCode(bytes,bits<128),counts:this.world.counts,
      depots:this.depots,buildings:this.buildings,people:this.people,lastTick:this.lastTick,botOpening:this.botOpening,botRoster:this.botRoster,
      teamSoldiers:this.teamSoldiers,teamReserveAt:this.teamReserveAt,recentCaptures:this.recentCaptures};
  }
}
