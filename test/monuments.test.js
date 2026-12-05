import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {mapFit} from '../public/atlas.js';
import {groupMonuments, jumpToMonument, layoutMonuments, monumentMarker, monumentStatus} from '../public/monuments.js';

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

test('Sunlit overview keeps all landmark sprites visible and spaced at mobile width',()=>{
  const live=JSON.parse(fs.readFileSync(new URL('../public/sunlit-data/map.json',import.meta.url)));
  const terrain=fs.readFileSync(new URL('../public/sunlit-data/terrain.bin',import.meta.url));
  const monuments=groupMonuments(live.landmarks);
  const cw=390,ch=270,{center,scale:cell}=mapFit(live,cw,ch);
  const left=cw/2-center[0]*cell,top=ch/2-center[1]*cell;
  const viewport=[-left,-top,cw-left,ch-top];
  const monumentImages=new Map(monuments.map(({art})=>{
    assert.ok(fs.existsSync(new URL('../public/sunlit-data/monument-'+art+'.webp',import.meta.url)));
    return [art,{naturalWidth:100,naturalHeight:100}];
  }));
  const entries=layoutMonuments({spec:live,cw,monuments,monumentImages},cell,[],viewport);
  assert.equal(entries.length,12);
  assert.ok(entries.every(({height,width})=>height>=26&&width>=26));
  for(const [i,{box:[l,t,r,b]}] of entries.entries()){
    assert.ok(l>=viewport[0]&&t>=viewport[1]&&r<=viewport[2]&&b<=viewport[3]);
    for(const {box:[cl,ct,cr,cb]} of entries.slice(i+1)){
      assert.ok(r<=cl||l>=cr||b<=ct||t>=cb);
    }
  }
  const greenland=live.labels.find(label=>label.name==='Greenland');
  assert.ok(greenland?.anchor.every(Number.isFinite));
  const [col,row]=greenland.anchor.map(Math.floor);
  assert.ok(col>0&&col<live.width&&row>0&&row<live.height);
  assert.equal(terrain[row*live.width+col]&128,0);
});

test('Sunlit fit preserves all tiles and geographic boundaries at portrait and landscape sizes',()=>{
  const live=JSON.parse(fs.readFileSync(new URL('../public/sunlit-data/map.json',import.meta.url)));
  const terrain=fs.readFileSync(new URL('../public/sunlit-data/terrain.bin',import.meta.url));
  const [minimumX,minimumY,maximumX,maximumY]=live.fitBounds;
  for(let tile=0;tile<terrain.length;tile++){
    if((terrain[tile]&128)===0)continue;
    const x=tile%live.width,y=Math.floor(tile/live.width);
    assert.ok(x>=minimumX&&x+1<=maximumX&&y>=minimumY&&y+1<=maximumY);
  }
  for(const [width,height] of [[390,720],[1440,860]]){
    const {center,scale}=mapFit(live,width,height);
    const x=width/2-center[0]*scale,y=height/2-center[1]*scale;
    assert.ok(x+minimumX*scale>0&&x+maximumX*scale<width);
    assert.ok(y+minimumY*scale>0&&y+maximumY*scale<height);
    if(width<height)assert.ok(scale>width/live.width*1.35);
  }
});

test('Sunlit monument markers distinguish neutral and rival tiles and clear on team ownership',()=>{
  assert.equal(monumentMarker(0,1),'neutral');
  assert.equal(monumentMarker(1,1),null);
  assert.equal(monumentMarker(1|(2<<2),1),null);
  assert.equal(monumentMarker(2,1),'rival');
  assert.equal(monumentMarker(1,2),'rival');
  assert.equal(monumentMarker(2,0),'rival');
});
