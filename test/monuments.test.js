import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {groupMonuments, jumpToMonument, monumentStatus} from '../public/monuments.js';

const spec=JSON.parse(fs.readFileSync(new URL('../public/map.json',import.meta.url)));
test('co-located landmarks share one marker and keep all their individual victory points',()=>{
  const groups=groupMonuments(spec.landmarks);
  assert.equal(groups.length,new Set(spec.landmarks.map(p=>p.tile)).size);
  const tech=groups.find(p=>p.names.includes('Apple Park'));
  assert.deepEqual(tech.names,['Apple Park','NVIDIA']);
  assert.equal(tech.points,16);
  assert.equal(groups.reduce((a,p)=>a+p.points,0),spec.landmarks.reduce((a,p)=>a+p.points,0));
  for(const p of groups)assert.ok(fs.existsSync(new URL('../public/monument-'+p.art+'.webp',import.meta.url)));
});
test('landmark guide reads contested ownership from the shared state and jumps without a game action',()=>{
  assert.equal(monumentStatus(0),'Neutral');
  assert.equal(monumentStatus(1),'Waterloo');
  assert.equal(monumentStatus(2|(2<<2)),'Berkeley · contested');
  const atlas={spec,base:5,canvas:{focus(){}},draw(){this.drawn=true;}};
  const {tile}=spec.landmarks[0];
  jumpToMonument(atlas,tile);
  assert.deepEqual(atlas.center,[tile%spec.width+.5,Math.floor(tile/spec.width)+.5]);
  assert.equal(atlas.cursor,tile);assert.ok(atlas.zoom>1);assert.ok(atlas.drawn);
});
