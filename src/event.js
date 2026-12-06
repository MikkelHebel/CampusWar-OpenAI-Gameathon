import { World, neutralClaimSize } from './world.js';
import { balancePlan, playBalance, recordBalancerActivity } from './balancer.js';
import { isBalancerActor } from './balancer-moves.js';

// December 5, 2026 at 22:00 America/Toronto (EST).
export const deadline = Date.parse('2026-12-06T03:00:00Z');
const kinds = ['Factory','Missile Silo','Auto Collect','Hospital','Gift'];
const depotDelay = 30000;
const tileCode = bytes => {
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
    if (this.event.protectedTiles?.has(tile)) return false;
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
    this.lastTick=saved?.lastTick??now;
    this.director=saved?.director??{assist:0,focus:[null,{},{}]};
    this.depots=saved?.depots??this.makeDepots();
    if(saved){
      this.world.counts=[...saved.counts];
      const raw=atob(saved.board);
      for(let t=0;t<raw.length;t++){
        const v=raw.charCodeAt(t);this.world.grid.setOwner(t,v&3);this.world.progress[t]=v>>2;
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
  makeDepots(){
    if(this.spec.depots)return this.spec.depots.map(tile=>({tile,ready:0}));
    const [east,west]=this.spec.homes;
    return [east+3,west+3,west+18,east-20,west+40,east-48,west+62,west+67+160*9]
      .map(t=>({tile:this.nearest(t),ready:0}));
  }
  distance(a,b){
    const w=this.spec.width;return Math.abs(a%w-b%w)+Math.abs(Math.floor(a/w)-Math.floor(b/w));
  }
  coveringHospital(tile, team) {
    let nearest = null;
    let bestDistance = Infinity;
    for (const [location, building] of Object.entries(this.buildings)) {
      if (building.kind !== 'Hospital' || this.people[building.player].team !== team ||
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
    const floor=Math.ceil(Math.max(s[1],s[2])*.90);
    return [0,Math.max(floor,s[1]),Math.max(floor,s[2])];
  }
  award(p,d,now){
    if(d.ready>now||this.world.grid.owner(d.tile)!==p.team)return false;
    const score=this.territoryScores(),behind=score[p.team]<score[3-p.team]*.90;
    const r=Math.random(),tier=r<.015?4:r<.065?3:r<.20?2:r<.50?1:0;
    p.crates.push(tier);p.money+=10*2**tier;d.ready=now+(behind?depotDelay/2:depotDelay);return true;
  }
  botPlan(now){return balancePlan(this,now,deadline-now);}
  tick(now){
    if(now>=deadline||now-this.lastTick<1000)return false;
    const seconds=Math.floor((now-this.lastTick)/1000);
    this.lastTick+=seconds*1000;
    // Credit the preceding interval to factories held before this bot turn.
    for(const [at,factory] of Object.entries(this.buildings)){
      if(factory.kind!=='Factory')continue;
      const producer=this.people[factory.player];
      if(this.world.grid.owner(+at)===producer.team)producer.soldiers+=factory.level*seconds;
    }
    for(const [at,b] of Object.entries(this.buildings)){
      const p=this.people[b.player];
      if(this.world.grid.owner(+at)!==p.team)continue;
      if(b.kind==='Auto Collect')for(const d of this.depots){
        if(this.distance(+at,d.tile)<=2+b.level)this.award(p,d,now);
      }
    }
    playBalance(this,now,deadline-now);
    return true;
  }
  online(now){
    const count=[0,0,0];for(const [id,p] of Object.entries(this.people))if(!isBalancerActor(id)&&now-p.seen<30000)count[p.team]++;
    return count;
  }
  reinforcementBudget(id){
    const player=this.people[id], grid=this.world.grid;
    if(!player.soldiers)return 0;
    let power=0; // Factories increase the base size of an expansion order.
    for(const [at,asset] of Object.entries(this.buildings)){
      if(asset.kind==='Factory'&&asset.player===id&&grid.owner(+at)===player.team){
        power=Math.max(power,asset.level);
      }
    }
    return Math.min(power,player.soldiers);
  }
  expansionLimit(id){
    return Math.min(this.people[id].soldiers,neutralClaimSize+this.reinforcementBudget(id));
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
        tile:this.world.packed(action.tile),
        neutralOrRivalLandmarks:this.spec.landmarks.filter(({tile})=>this.world.grid.owner(tile)!==player.team)
      };
      const message=this.act(id,name,action,now);
      if(message){error=message;return 'blocked';}
      if(action.type==='join')return player?null:'confirm';
      if(action.type==='build' && action.kind==='Factory')return 'build-factory';
      if(action.type==='recruit' || action.type==='gift')return 'confirm';
      if(!before)return action.type;
      if(before.neutralOrRivalLandmarks.some(({tile})=>this.world.grid.owner(tile)===player.team))return 'landmark';
      if(player.crates.length>before.crates)return 'crate';
      if(this.world.counts[player.team]>before.land)return 'capture';
      if(this.world.packed(action.tile)!==before.tile)return 'hit';
      return 'blocked';
    });
    return {error,cues};
  }
  act(id,name,a,now){
    const player=this.people[id];
    if(!player||isBalancerActor(id)||now>=deadline)return this.resolveAction(id,name,a,now);
    const world=this.world, dirty=world.dirty;
    const before=this.territoryScores();
    world.dirty=new Set();
    try {
      const result=this.resolveAction(id,name,a,now);
      if(!result && (world.dirty.size || !['click','join'].includes(a.type))){
        const after=this.territoryScores(),team=player.team,rival=3-team;
        recordBalancerActivity(player,now,world.dirty.values().next().value,
          after[team]-before[team]+before[rival]-after[rival],world.dirty);
      }
      return result;
    } finally {
      for(const tile of world.dirty)dirty.add(tile);
      world.dirty=dirty;
    }
  }
  resolveAction(id,name,a,now){
    if(now>=deadline)return 'Match finished';
    if(!a||typeof a!=='object')return 'Invalid action';
    let p=this.people[id];
    if(a.type==='join'){
      if(![1,2].includes(a.team))return 'Choose a campus';
      if(!p)this.people[id]={team:a.team,name,money:0,soldiers:2*neutralClaimSize,crates:[],seen:now};
      else if(p.team!==a.team)return 'Your campus is already set';
      return '';
    }
    if(!p)return 'Choose a campus first';
    p.seen=now;
    const t=a.tile,g=this.world.grid, b=this.buildings[t];
    if(a.type==='click'){
      if(!g.playable(t))return 'Choose land';
      const depot=this.depots.find(d=>d.tile===t);
      if(depot&&this.award(p,depot,now))return '';
      const owner=g.owner(t);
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
      p.money-=10;p.soldiers+=5;return '';
    }
    if(a.type==='gift'){
      const to=this.people[a.to];
      if(!to||isBalancerActor(a.to)||to===p||to.team!==p.team)return 'Choose a teammate';
      const station=Object.entries(this.buildings).filter(([at,h])=>h.player===id&&h.kind==='Gift'&&g.owner(+at)===p.team).sort((a,b)=>b[1].level-a[1].level)[0];
      if(!station)return 'Build a Gift station first';
      if(![a.money,a.soldiers].every(x=>Number.isSafeInteger(x)&&x>=0)||a.money+a.soldiers===0||a.money>p.money||a.soldiers>p.soldiers)return 'Check the gift amounts';
      if(a.money+a.soldiers>50*station[1].level)return 'Transfer limit is 50 resources per station level';
      p.money-=a.money;p.soldiers-=a.soldiers;to.money+=a.money;to.soldiers+=a.soldiers;return '';
    }
    if(a.type==='launch'){
      const silo=this.buildings[a.from];
      if(!silo||silo.player!==id||silo.kind!=='Missile Silo'||g.owner(+a.from)!==p.team||now<silo.ready)return 'Choose a ready silo';
      if(!g.playable(t)||g.owner(t)!==3-p.team||this.spec.homes.includes(t))return 'Choose opposing territory';
      const area=new Set([t]);let cleared=0;
      for(const tile of area){
        if(g.owner(tile)!==3-p.team||this.spec.homes.includes(tile))continue;
        g.setOwner(tile,0);this.world.counts[3-p.team]--;this.world.progress[tile]=0;this.world.dirty.add(tile);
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
    if(!p.crates.length)return 'Capture a ready crate first';
    if(a.type==='build'){
      if(!(this.spec.buildingKinds??kinds).includes(a.kind)||b)return 'Choose an empty tile and a building';
      const rarity=p.crates.shift();
      this.buildings[t]={kind:a.kind,level:2**rarity,rarity,player:id,ready:0};
    }else{
      if(!b||b.player!==id)return 'Choose one of your buildings';
      const rarity=p.crates.shift();
      b.level+=2**rarity;
      b.rarity=Math.max(b.rarity??0,rarity);
    }
    return '';
  }
  save(){
    return {board:tileCode(this.world.progress.map((_,t)=>this.world.packed(t))),counts:this.world.counts,
      depots:this.depots,buildings:this.buildings,people:this.people,lastTick:this.lastTick,director:this.director};
  }
}
