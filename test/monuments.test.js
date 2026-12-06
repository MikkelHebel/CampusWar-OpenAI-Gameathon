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
  assert.deepEqual(tech.logos,['apple','nvidia']);
  assert.equal(tech.points,16);
  assert.equal(groups.reduce((a,p)=>a+p.points,0),spec.landmarks.reduce((a,p)=>a+p.points,0));
  for(const {art,logos} of groups){
    if(art)assert.ok(fs.existsSync(new URL('../public/monument-'+art+'.webp',import.meta.url)));
    for(const logo of logos)assert.ok(fs.existsSync(new URL('../public/company-'+logo+'.webp',import.meta.url)));
  }
});
test('landmark guide reads contested ownership from the shared state and jumps without a game action',()=>{
  assert.equal(monumentStatus(0),'Neutral');
  assert.equal(monumentStatus(1),'Waterloo');
  assert.equal(monumentStatus(2|(2<<2)),'Berkeley · contested');
  const atlas={spec,baseX:8,baseY:5,canvas:{focus(){}},draw(){this.drawn=true;}};
  const {tile}=spec.landmarks[0];
  jumpToMonument(atlas,tile);
  assert.deepEqual(atlas.center,[tile%spec.width+.5,Math.floor(tile/spec.width)+.5]);
  assert.equal(atlas.cursor,tile);assert.equal(atlas.zoom,8);assert.ok(atlas.drawn);
});

test('Sunlit overview keeps all landmark sprites visible and spaced at mobile width',()=>{
  const live=JSON.parse(fs.readFileSync(new URL('../public/sunlit-data/map.json',import.meta.url)));
  const terrain=fs.readFileSync(new URL('../public/sunlit-data/terrain.bin',import.meta.url));
  const monuments=groupMonuments(live.landmarks);
  const cw=390,ch=270,{center,scaleX,scaleY}=mapFit(live,cw,ch);
  const left=cw/2-center[0]*scaleX,top=ch/2-center[1]*scaleY;
  const viewport=[-left,-top,cw-left,ch-top];
  const paths=monuments.flatMap(({art,logos})=>art?['/sunlit-data/monument-'+art+'.webp']:
    logos.map(logo=>'/company-'+logo+'.webp'));
  const monumentImages=new Map(paths.map(path=>{
    assert.ok(fs.existsSync(new URL('../public'+path,import.meta.url)));
    return [path,{naturalWidth:path.endsWith('company-velocity.webp')?317:100,naturalHeight:100}];
  }));
  const entries=layoutMonuments({spec:live,cw,monuments,monumentImages},scaleX,scaleY,[],viewport);
  assert.equal(entries.length,monuments.length);
  assert.equal(entries.filter(entry=>entry.logoWidths.length===0).length,12);
  assert.equal(entries.flatMap(entry=>entry.logoWidths).length,3);
  const velocity=live.landmarks.find(landmark=>landmark.logo==='velocity');
  const velocityBadge=entries.find(entry=>entry.tile===velocity.tile);
  assert.ok(velocityBadge.width>=velocityBadge.height*2);
  assert.ok(entries.every(({height,width})=>height>=24&&width>=24));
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
  for(const [width,height] of [[390,720],[1440,860],[1920,900]]){
    const {center,scaleX,scaleY}=mapFit(live,width,height);
    const x=width/2-center[0]*scaleX,y=height/2-center[1]*scaleY;
    assert.ok(x+minimumX*scaleX>0&&x+maximumX*scaleX<width);
    assert.ok(y+minimumY*scaleY>0&&y+maximumY*scaleY<height);
    assert.ok((maximumX-minimumX)*scaleX>=width*.9-1e-9);
    if(width<height){
      assert.equal(scaleX,scaleY);
      assert.ok(scaleX>width/live.width*1.35);
    }else{
      assert.ok(scaleX>scaleY);
      assert.ok((maximumY-minimumY)*scaleY>height*.9);
    }
  }
  const standard=mapFit(spec,1440,860);
  assert.equal(standard.scaleX,standard.scaleY);
});

test('wide landscape landmark positions follow the terrain without stretching sprite silhouettes',()=>{
  const live=JSON.parse(fs.readFileSync(new URL('../public/sunlit-data/map.json',import.meta.url)));
  const cw=1440,ch=860,{center,scaleX,scaleY}=mapFit(live,cw,ch);
  const left=cw/2-center[0]*scaleX,top=ch/2-center[1]*scaleY;
  const monuments=groupMonuments(live.landmarks).filter(group=>group.art);
  const monumentImages=new Map(monuments.map(({art})=>['/sunlit-data/monument-'+art+'.webp',{naturalWidth:100,naturalHeight:62}]));
  const placements=layoutMonuments({spec:live,cw,monuments,monumentImages},scaleX,scaleY,[],
    [-left,-top,cw-left,ch-top]);
  assert.equal(placements.length,12);
  for(const {tile,x,y,width,height} of placements){
    const anchor=monuments.find(group=>group.tile===tile).anchor;
    assert.equal(x,anchor[0]*scaleX);
    assert.equal(y,anchor[1]*scaleY);
    assert.ok(Math.abs(width/height-100/62)<1e-9);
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
