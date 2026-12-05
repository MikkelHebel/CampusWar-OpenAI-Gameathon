import { World } from './world.js';
import { botCounts, botTurn } from './bots.js';

// December 5, 2026 at 22:00 America/Toronto (EST).
export const deadline = Date.parse('2026-12-06T03:00:00Z');
const kinds = ['Factory','Missile Silo','Auto Collect','Hospital','Gift'];
const depotDelay = 30000;
const tileCode = a => btoa(String.fromCharCode(...a));

export class EventGame {
  constructor(spec, bytes, now, saved) {
    this.spec=spec;
    this.world=new World(spec,bytes);
    this.people=Object.assign(Object.create(null),saved?.people);
    this.buildings=saved?.buildings??{};
    this.lastTick=saved?.lastTick??now;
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
    const [east,west]=this.spec.homes;
    return [east+3,west+3,west+18,east-20,west+40,east-48,west+62,west+67+160*9]
      .map(t=>({tile:this.nearest(t),ready:0}));
  }
  distance(a,b){
    const w=this.spec.width;return Math.abs(a%w-b%w)+Math.abs(Math.floor(a/w)-Math.floor(b/w));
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
  tick(now){
    if(now>=deadline||now-this.lastTick<1000)return false;
    this.lastTick=now;const humans=this.online(now);
    botTurn(this.world,botCounts(humans));
    for(const [at,b] of Object.entries(this.buildings)){
      const p=this.people[b.player];
      if(this.world.grid.owner(+at)!==p.team)continue;
      if(b.kind==='Factory')p.soldiers+=b.level;
      if(b.kind==='Auto Collect')for(const d of this.depots){
        if(this.distance(+at,d.tile)<=2+b.level)this.award(p,d,now);
      }
    }
    return true;
  }
  online(now){
    const count=[0,0,0];for(const p of Object.values(this.people))if(now-p.seen<30000)count[p.team]++;
    return count;
  }
  act(id,name,a,now){
    if(now>=deadline)return 'Match finished';
    if(!a||typeof a!=='object')return 'Invalid action';
    let p=this.people[id];
    if(a.type==='join'){
      if(![1,2].includes(a.team))return 'Choose a campus';
      if(!p)this.people[id]={team:a.team,name,money:0,soldiers:0,crates:[],seen:now};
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
      if(owner&&owner!==p.team&&this.world.hasNeighbor(t,p.team)&&Object.entries(this.buildings).some(([at,h])=>h.kind==='Hospital'&&this.people[h.player].team===owner&&g.owner(+at)===owner&&this.distance(+at,t)<=2+h.level)){
        // One extra absorbed hit for every five ordinary attack points.
        p.hospitalHits=((p.hospitalHits??0)+1)%6;
        if(!p.hospitalHits)return '';
      }
      if(!this.world.click(p.team,t))return '';
      if(p.soldiers>0&&owner!==p.team){
        const target=g.owner(t)===p.team?g.neighbors(t).find(n=>g.playable(n)&&!g.owner(n)):t;
        if(target!==undefined&&this.world.click(p.team,target))p.soldiers--;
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
      if(!to||to===p||to.team!==p.team)return 'Choose a teammate';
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
        g.setOwner(tile,0);this.world.counts[3-p.team]--;this.world.progress[tile]=0;
        for(const n of g.neighbors(tile)){
          area.add(n);
          if(this.world.progress[n]&&!this.world.hasNeighbor(n,3-g.owner(n)))this.world.progress[n]=0;
        }
        if(++cleared>=1+silo.level*2)break;
      }
      silo.ready=now+30000;return '';
    }
    if(!['build','upgrade'].includes(a.type)||!g.playable(t))return 'Choose playable land';
    if(!p.crates.length)return 'Capture a ready crate first';
    if(a.type==='build'){
      if(!kinds.includes(a.kind)||b)return 'Choose an empty tile and a building';
      this.buildings[t]={kind:a.kind,level:2**p.crates.shift(),player:id,ready:0};
    }else{
      if(!b||b.player!==id)return 'Choose one of your buildings';
      b.level+=2**p.crates.shift();
    }
    return '';
  }
  save(){
    return {board:tileCode(this.world.progress.map((_,t)=>this.world.packed(t))),counts:this.world.counts,
      depots:this.depots,buildings:this.buildings,people:this.people,lastTick:this.lastTick};
  }
}
