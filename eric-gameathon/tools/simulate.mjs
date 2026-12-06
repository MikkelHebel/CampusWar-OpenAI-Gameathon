import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values: options } = parseArgs({
  options: {
    repo: { type: 'string', default: '.' },
    map: { type: 'string', default: 'both' },
    seeds: { type: 'string', default: 'both' },
    baseline: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false }
  }
});
if (options.help) {
  console.log('node simulate.mjs [--repo PATH] [--map classic|sunlit|both] [--seeds standard|holdout|both] [--baseline]');
  process.exit(0);
}

const config = JSON.parse(readFileSync(new URL('./scenarios.json', import.meta.url), 'utf8'));
const repo = resolve(options.repo);
const maps = options.map === 'both' ? Object.keys(config.maps) : [options.map];
const seedSets = options.seeds === 'both' ? Object.keys(config.seedSets) : [options.seeds];
assert.ok(maps.every(map => Object.hasOwn(config.maps, map)), 'Use --map classic, sunlit, or both.');
assert.ok(seedSets.every(set => Object.hasOwn(config.seedSets, set)), 'Use --seeds standard, holdout, or both.');
const { EventGame, deadline } = await import(pathToFileURL(resolve(repo, 'src/event.js')));
const balancePlan = options.baseline ? null : (await import(pathToFileURL(resolve(repo, 'src/balancer.js')))).balancePlan;
assert.equal(typeof EventGame.prototype.botPlan, options.baseline ? 'undefined' : 'function',
  '--baseline expects the pre-director EventGame. Omit it when simulating the integrated branch.');
const { matchSeconds: seconds, warmupSeconds } = config;

function randomFor(seed) {
  return () => {
    seed=(seed+0x6D2B79F5)|0;
    let n=Math.imul(seed^seed>>>15,1|seed);
    n=n+Math.imul(n^n>>>7,61|n)^n;
    return ((n^n>>>14)>>>0)/4294967296;
  };
}
function simulateMap(map) {
  const mapPath = resolve(repo, config.maps[map]);
  const spec = JSON.parse(readFileSync(resolve(mapPath, 'map.json'), 'utf8'));
  const terrain = new Uint8Array(readFileSync(resolve(mapPath, 'terrain.bin')));
  assert.equal(terrain.length, spec.width * spec.height, 'terrain matches manifest dimensions');

  const playable = Array.from(terrain.keys()).filter(t=>(terrain[t]&128) && (terrain[t]&31)!==31);
  const city = new Set(spec.landmarks.map(l=>l.tile));
  const idFor = (team,index) => 'human-' + team + '-' + index;
  const distance = (a,b) => Math.abs(a%spec.width-b%spec.width)+Math.abs(Math.floor(a/spec.width)-Math.floor(b/spec.width));
  function startDuel(game, now) {
    const [a,b]=spec.homes;
    const grid=game.world.grid;
    const previous=new Map([[a, a]]);
    const queue=[a];
    for(let p=0; p<queue.length&&!previous.has(b); p++){
      for(const n of grid.neighbors(queue[p])){
        if (!grid.playable(n)||previous.has(n)) continue;
        previous.set(n,queue[p]);queue.push(n);
      }
    }
    assert.ok(previous.has(b));
    const path=[b];
    while(path.at(-1)!==a)path.push(previous.get(path.at(-1)));
    path.reverse();
    const mid=Math.floor(path.length/2);
    for(let i=1;i<Math.max(mid,path.length-mid);i++){
      for(const [team,t] of [[1,i<mid?path[i]:null],[2,path.length-1-i>=mid?path[path.length-1-i]:null]]){
        if(t==null)continue;
        if(grid.owner(t)===team)continue;
        const id=idFor(team,0);
        assert.equal(game.act(id,id,{type:'click',tile:t},now-70000+i*500),'');
        assert.equal(grid.owner(t),team,'duel setup must advance using legal player commands');
      }
    }
    return [path[mid-1],path[mid]];
  }
  function simulate(scenario, seed) {
    const originalRandom = Math.random;
    try {
      Math.random = randomFor(seed);
      return runScenario(scenario, seed);
    } finally {
      Math.random = originalRandom;
    }
  }

  function runScenario(scenario, seed) {
    const start = deadline-(seconds+1)*1000;
    let game=new EventGame(spec,terrain,start);
    for(const team of [1,2]) for(let p=0;p<scenario.humans[team-1];p++){
      const id=idFor(team,p);
      assert.equal(game.act(id,id,{type:'join',team},start-75000),'');
    }
    const duel=scenario.duel?startDuel(game,start):null;
    let inTick=false, botAction=false, time=start;
    const rawShares=[],actionMix={},activeSeconds=[0,0,0];
    const pending=[],reactionDelays=[],humanDelays=[];
    let humanClaims=0, humanPresses=0, contestedAttempts=0, botDirectClicks=0, botLegalClicks=0, botSideEffects=0, botRingAttempts=0, incidentalRing=0, lateBotClicks=0, lateBotActs=0;
    const taperChecks=[];
    const botTeams=[0,0,0];
    function instrument(){
      const world=game.world;
      const realClick=world.click;
      const realAct=game.act;
      world.click=function(team,t){
        const before=this.grid.owner(t), priorHits=this.progress[t];
        const legal=realClick.call(this,team,t);
        if(!legal) return false;
        if(before!==this.grid.owner(t)&&!inTick)humanClaims++;
        if(inTick){
          botLegalClicks++;
          if(deadline-time<=15000) lateBotClicks++;
          activeSeconds[team]=time;
          if(distance(t,spec.homes[2-team])<=5){
            if(botAction)incidentalRing++;
            else botRingAttempts++;
          }
        }
        if(scenario.duel){
          if(inTick||team!==before||priorHits){
            const idx=pending.findIndex(e=>e.team!==team && time-e.time<=3000 && distance(t,e.tile)<=1);
            if(idx>=0) {
              const [{time:when}]=pending.splice(idx,1);
              (inTick?reactionDelays:humanDelays).push(time-when);
            }
          }
          if(!inTick&&before&&team!==before&&distance(t,duel[0])<=2) {
            pending.push({team,tile:t,time});
            contestedAttempts++;
          }
        }
        return true;
      };
      game.act=function(id,name,action,now,...args){
        const automated=id.startsWith('@balancer/');
        const actor=this.people[id];
        const before=actor?{crates:actor.crates.slice(),soldiers:actor.soldiers,money:actor.money}:null;
        const balanceBefore=botAction;
        botAction=automated;
        if(automated && deadline-now<=15000) lateBotActs++;
        if(automated && action.type==='click'){
          botDirectClicks++;
          if(distance(action.tile,spec.homes[2-actor.team])<=5)botRingAttempts++;
        }
        try{
          const result=realAct.call(this,id,name,action,now,...args);
          if(automated && !result){
            actionMix[action.type]=(actionMix[action.type]??0)+1;
            if(action.type==='build'||action.type==='upgrade'){
              assert.ok(before.crates.length>0);
              assert.equal(actor.crates.length,before.crates.length-1);
              assert.equal(this.buildings[action.tile].player,id);
              botSideEffects++;
            }
            if(action.type==='recruit'){
              assert.equal(actor.money,before.money-10);
              assert.equal(actor.soldiers,before.soldiers+5);
              botSideEffects++;
            }
            if(action.type==='join'&&!before){
              const created=this.people[id];
              assert.equal(created.crates.length,0);assert.equal(created.money,0);assert.equal(created.soldiers,0);
            }
            if(action.type==='click'&&before){
              assert.ok(actor.money>=before.money);
              assert.ok(actor.soldiers<=before.soldiers);
            }
          }
          return result;
        } finally {botAction=balanceBefore;}
      };
    }
    instrument();
    const frontiers=[null,new Set(),new Set()];
    function consider(t){
      const grid=game.world.grid;
      if(!grid.playable(t)||spec.homes.includes(t))return;
      const owner=grid.owner(t);
      for(const team of [1,2]){
        const valid=owner===team?game.world.progress[t]>0:grid.neighbors(t).some(n=>grid.owner(n)===team);
        if(valid)frontiers[team].add(t);else frontiers[team].delete(t);
      }
    }
    for(const t of playable)consider(t);
    function updateFrontier(){
      for(const tile of game.world.dirty){
        consider(tile);
        for(const n of game.world.grid.neighbors(tile))consider(n);
      }
      game.world.dirty.clear();
    }
    function human(actionSeed, id, team, now){
      const r=randomFor(actionSeed);
      const person=game.people[id], grid=game.world.grid;
      const depot=game.depots.find(d=>grid.owner(d.tile)===team&&d.ready<=now);
      let a=null;
      if(duel&&r()<.77){
        const target=r()<.65?duel[team===1?1:0]:duel[team===1?0:1];
        if(frontiers[team].has(target))a={type:'click',tile:target};
      }
      if(!a && person.crates.length && r()<.25){
        const owned=Object.entries(game.buildings).find(([,b])=>b.player===id);
        if(owned)a={type:'upgrade',tile:+owned[0]};
        else{
          const tile=playable.find(t=>grid.owner(t)===team&&!game.buildings[t]);
          if(tile!==undefined)a={type:'build',tile,kind:'Factory'};
        }
      }
      if(!a && person.money>=10 && r()<.09) a={type:'recruit'};
      if(!a && depot && r()<.15) a={type:'click',tile:depot.tile};
      if(!a){
        const options=[...frontiers[team]];
        let tile=-1,best=-Infinity;
        for(let i=0;i<Math.min(14,options.length);i++){
          const t=options[Math.floor(r()*options.length)], owner=grid.owner(t);
          const fit=(owner?3:5)+r()*6+(city.has(t)?6:0)+(game.depots.some(d=>d.tile===t&&d.ready<=now)?6:0);
          if(fit>best){best=fit;tile=t;}
        }
        if(tile>=0)a={type:'click',tile};
      }
      if(a){assert.equal(game.act(id,id,a,now),'');humanPresses++; updateFrontier();}
    }
    for(let second=1;second<=seconds;second++){
      time=start+1000*second;
      const r=randomFor(seed*9983+second*953);
      const rate=second >= (scenario.switchAt ?? Infinity) ? scenario.laterRates : scenario.rates;
      const scheduled=[];
      for(const team of [1,2]){
        for(let p=0;p<scenario.humans[team-1];p++){
          const id=idFor(team,p);
          // This mirrors the Site's ten-second presence heartbeat (also for idle clients).
          if(time-game.people[id].seen>=10000)game.people[id].seen=time;
          const count=Math.floor(rate[team-1]+r());
          for(let n=0;n<count;n++)scheduled.push({id,team,offset:Math.floor(r()*900)});
        }
      }
      scheduled.sort((a,b)=>a.offset-b.offset);
      Math.random=randomFor(seed*113+second*199);
      const remaining=deadline-time;
      if(balancePlan && [60000,30000,15000,10000].includes(remaining)){
        const actual=game.botPlan(time);
        const full=balancePlan(game,time,60000);
        if(remaining===30000) assert.deepEqual(actual.moves,[0,Math.floor(full.moves[1]/3),Math.floor(full.moves[2]/3)],'30s taper is one-third of full allowance');
        if(remaining<=15000) assert.deepEqual(actual.moves,[0,0,0],'director stops within final 15 seconds');
        taperChecks.push({remainingMs:remaining,moves:actual.moves,counts:actual.counts});
      }
      inTick=true;
      game.tick(time);
      assert.equal(game.tick(time),false,'duplicate tick');
      inTick=false;
      updateFrontier();
      for(const t of [1,2])if(activeSeconds[t]===time)botTeams[t]++;
      for(let i=0;i<scheduled.length;i++){
        const a=scheduled[i];
        time=start+second*1000+a.offset;
        const actionSeed=seed*1201+second*4297+i*3631;
        Math.random=randomFor(actionSeed+79);
        human(actionSeed,a.id,a.team,time);
      }
      assert.deepEqual(game.online(time).slice(1),scenario.humans,'online count must include only joined real clients');
      while(pending.length&&time-pending[0].time>3000)pending.shift();
      if(second>warmupSeconds){
        const [_,left,right]=game.territoryScores();
        rawShares.push(left/(left+right));
      }
      if(second%30===0){
        const snap=JSON.parse(JSON.stringify(game.save()));
        const counts=game.territoryScores();
        game=new EventGame(spec,terrain,time,snap);
        assert.deepEqual(game.territoryScores(),counts,'reload raw scores');
        assert.deepEqual(game.online(time).slice(1),scenario.humans,'roster preserved on reload');
        instrument();
      }
    }
    assert.equal(game.tick(deadline),false,'deadline freeze');
    assert.equal(game.act(idFor(1,0), idFor(1,0), { type: 'join', team: 1 }, deadline),
      'Match finished', 'reject player commands at the deadline');
    if (balancePlan) {
      assert.equal(lateBotClicks,0,'no director clicks in final 15 seconds');
      assert.equal(lateBotActs,0,'no director acts in final 15 seconds');
      assert.equal(botRingAttempts + incidentalRing,0,'no director clicks within five tiles of the rival home');
    }
    const within = rawShares.filter(value=>value>=.45&&value<=.55).length/rawShares.length;
    const error=rawShares.reduce((sum,v)=>sum+Math.abs(v-.5),0)/rawShares.length;
    return {seed, within, error, wShare:rawShares.at(-1), humanPresses,humanClaims,botLegalClicks,botDirectClicks,botRingAttempts,incidentalRing,
      directorActions:actionMix,botSideEffects,activeTicks:botTeams.slice(1),taperChecks,lateBotClicks,lateBotActs,
      duel:{attacks:contestedAttempts,automatedReplies:reactionDelays.length,automatedReplyMedianMs:median(reactionDelays),humanReplies:humanDelays.length}};
  }
  function median(a){return a.length?[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]:null;}

  const groups = seedSets.map(seedSet => {
    const seeds = config.seedSets[seedSet];
    const results = config.scenarios.map(scenario => {
      const runs = seeds.map(seed => simulate(scenario, seed));
      const sum = key => runs.reduce((total, run) => total + run[key], 0);
      const mean = key => sum(key) / runs.length;
      const aggregate = {
        scenario: scenario.name,
        inBand: mean('within'),
        meanAbsoluteError: mean('error'),
        finalWaterlooShare: mean('wShare'),
        humanCommands: sum('humanPresses'),
        automatedWorldClicks: sum('botLegalClicks'),
        directorClickCommands: sum('botDirectClicks'),
        runs
      };
      console.error(map, seedSet, scenario.name, `${(aggregate.inBand * 100).toFixed(1)}% in band`);
      return aggregate;
    });
    return { seedSet, seeds, results };
  });
  return { map, cells: terrain.length, groups };
}

console.log(JSON.stringify({
  implementation: options.baseline ? 'baseline' : 'director',
  seconds,
  warmupSeconds,
  maps: maps.map(simulateMap)
}, null, 2));
