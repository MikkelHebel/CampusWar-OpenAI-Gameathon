import test from 'node:test';
import assert from 'node:assert/strict';
import {Atlas} from '../public/atlas.js';

test('overview taps use the visible depot above a landmark hit area',()=>{
 const atlas=Object.assign(Object.create(Atlas.prototype),{
  canvas:{getBoundingClientRect:()=>({left:10,top:20})},
  spec:{width:8,height:4},left:12,top:6,cellX:3,cellY:2,
  overviewDepots:[{tile:10,x:7.5,y:3,halfSize:4}],
  monumentHits:[{tile:20,box:[10,2,15,5]}]
 });
 assert.equal(atlas.at(32.5,29),10);
 assert.equal(atlas.at(35.5,29),20);
 assert.equal(atlas.at(23,27),0);
 atlas.cellX=atlas.cellY=10;
 assert.equal(atlas.at(32.5,29),1);
});

test('distinct taps in the same frame each issue one capture; dragging and canceled gestures issue none',()=>{
 const handlers=new Map(),captured=[];
 const atlas=Object.assign(Object.create(Atlas.prototype),{
  canvas:{addEventListener:(type,fn)=>handlers.set(type,fn),setPointerCapture(){},focus(){},
   getBoundingClientRect:()=>({left:0,top:0})},
  spec:{width:8,height:4},center:[4,2],left:0,top:0,cellX:10,cellY:10,draw(){},queueDraw(){},
  onClick:t=>captured.push(t)
 });
 atlas.bindControls();
 const event={pointerId:1,clientX:22,clientY:15,button:0};
 const send=(name,e=event)=>handlers.get(name)(e);
 for(let i=0;i<20;i++){send('pointerdown');send('pointerup');}
 assert.deepEqual(captured,new Array(20).fill(10));
 send('pointerdown');send('pointermove',{...event,clientX:33});send('pointerup');
 send('pointerdown');send('lostpointercapture');send('pointerup');
 assert.equal(captured.length,20);
});
