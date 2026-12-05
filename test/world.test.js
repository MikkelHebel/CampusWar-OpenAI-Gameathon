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
test('real campus seeds are equal and connected by playable land',()=>{
 const read=name=>readFileSync(new URL('../public/'+name,import.meta.url));
 const w=new World(JSON.parse(read('map.json')),read('terrain.bin'));
 assert.deepEqual(w.counts,[0,12,12]);const seen=new Set([w.homes[0]]);
 for(const t of seen)for(const n of w.grid.neighbors(t))if(w.grid.playable(n))seen.add(n);
 assert.ok(seen.has(w.homes[1]));
});
