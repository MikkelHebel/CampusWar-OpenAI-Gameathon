import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { World } from '../src/world.js';
function setup(){return new World({width:7,height:3,homes:[7,13]},new Uint8Array(21).fill(128),1);}
test('one click claims shared-edge land, rapid presses expand, homes and water stay protected',()=>{
 const w=setup(); w.grid.terrain[14]=0;
 for(const t of [1,14,13,21,-1,0.5])assert.equal(w.click(1,t),false);
 for(const t of [8,9,10,11,12])assert.ok(w.click(1,t));
 assert.equal(w.click(1,13),false);assert.deepEqual(w.counts,[0,6,1]);
});
test('attacks accumulate, defenders cancel progress, losing the foothold clears an attack',()=>{
 const w=setup();for(const t of [8,9,10])w.click(1,t);for(const t of [12,11])w.click(2,t);
 w.click(1,11);w.click(1,11);w.click(2,11);assert.equal(w.progress[11],1);
 for(let i=0;i<3;i++)w.click(2,10);
 assert.equal(w.grid.owner(10),2);assert.equal(w.progress[11],0);
});
test('identical ordered clicks replay identically',()=>{
 const a=setup(),b=setup();for(const w of [a,b])for(const [team,t] of [[1,8],[2,12],[1,9],[2,11],[1,10],[1,11],[2,11],[1,11],[1,11],[1,11]])w.click(team,t);
 assert.equal(a.snapshot(),b.snapshot());assert.equal(a.grid.owner(11),1);
});
test('area clicks advance eight actual frontier tiles toward a target more than 32 cells away',()=>{
 const w=new World({width:80,height:1,homes:[0,79]},new Uint8Array(80).fill(128),1);
 assert.deepEqual(w.captureArea(1,61),[1,2,3,4,5,6,7,8]);
 assert.deepEqual(w.captureArea(1,61),[9,10,11,12,13,14,15,16]);
 assert.equal(w.grid.owner(61),0);
 assert.deepEqual(w.counts,[0,17,1]);
 assert.deepEqual([...w.dirty],Array.from({length:16},(_,i)=>i+1));
});
test('area clicks fill around the target and never cross an enemy home, coast or diagonal',()=>{
 const w=new World({width:13,height:7,homes:[39,51]},new Uint8Array(91).fill(128),1);
 const changed=w.captureArea(1,42);
 assert.deepEqual(changed.slice(0,3),[40,41,42]);
 assert.ok(changed.includes(29)&&changed.includes(55));
 assert.equal(changed.length,8);
 const terrain=new Uint8Array(32);
 terrain.fill(128,8,16);
 terrain[21]=128;
 const lane=new World({width:8,height:4,homes:[8,12]},terrain,1);
 for(const tile of [13,14,15,21,24,12])assert.deepEqual(lane.captureArea(1,tile),[]);
 assert.deepEqual(lane.captureArea(1,11),[9,10,11]);
 assert.equal(lane.grid.owner(12),2);
 assert.equal(lane.grid.owner(21),0);
 const corner=new Uint8Array(12);
 for(const tile of [0,3,5])corner[tile]=128;
 const diagonal=new World({width:4,height:3,homes:[0,3]},corner,1);
 assert.deepEqual(diagonal.captureArea(1,5),[]);
 assert.equal(diagonal.grid.owner(5),0);
});
test('a wave spreads to the sides while following a reachable target',()=>{
 const w=new World({width:16,height:9,homes:[64,79]},new Uint8Array(144).fill(128),1);
 const wave=w.planWave(1,75,8);
 assert.equal(wave[0],65);
 assert.equal(wave.length,8);
 assert.ok(wave.some(tile=>tile<64));
 assert.ok(wave.some(tile=>tile>=80));
 for(const tile of wave)assert.ok(w.click(1,tile));
});
test('real campus seeds are equal and connected by playable land',()=>{
 const read=name=>readFileSync(new URL('../public/'+name,import.meta.url));
 const w=new World(JSON.parse(read('map.json')),read('terrain.bin'));
 assert.deepEqual(w.counts,[0,12,12]);const seen=new Set([w.homes[0]]);
 for(const t of seen)for(const n of w.grid.neighbors(t))if(w.grid.playable(n))seen.add(n);
 assert.ok(seen.has(w.homes[1]));
});
