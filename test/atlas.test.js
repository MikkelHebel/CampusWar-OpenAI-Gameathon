import assert from 'node:assert/strict';
import test from 'node:test';
import {Atlas,mapFit} from '../public/atlas.js';

function setup(){
  const spec={width:100,height:80,fitBounds:[16,10,84,70],homes:[3025,5060]};
  const cw=1440,ch=860,rect={left:23,top:47};
  const {center,scaleX:baseX,scaleY:baseY}=mapFit(spec,cw,ch);
  const listeners=new Map(),claims=[],menus=[];
  const canvas={
    addEventListener:(type,handler)=>listeners.set(type,handler),
    getBoundingClientRect:()=>rect,
    setPointerCapture(){},
    focus(){}
  };
  const atlas=Object.assign(Object.create(Atlas.prototype),{
    canvas,spec,cw,ch,center,baseX,baseY,zoom:1,cursor:-1,
    onClick:tile=>claims.push(tile),
    terrain:new Uint8Array(spec.width*spec.height).fill(128),
    state:new Uint8Array(spec.width*spec.height),
    draw(){
      this.cellX=this.baseX*this.zoom;
      this.cellY=this.baseY*this.zoom;
      this.left=this.cw/2-this.center[0]*this.cellX;
      this.top=this.ch/2-this.center[1]*this.cellY;
    },
    queueDraw(){}
  });
  atlas.draw();
  atlas.bindControls();
  const screen=(x,y)=>({
    clientX:rect.left+atlas.left+x*atlas.cellX,
    clientY:rect.top+atlas.top+y*atlas.cellY
  });
  const pointer=(type,point,pointerType='touch')=>listeners.get(type)({
    pointerId:1,button:0,pointerType,...point
  });
  const key=key=>listeners.get('keydown')({key,preventDefault(){}});
  return {atlas,claims,menus,rect,screen,pointer,key};
}

test('wider Atlas keeps pointer and keyboard targets aligned through zoom, pan, and fit',()=>{
  const {atlas,claims,rect,screen,pointer,key}=setup();
  assert.ok(atlas.cellX>atlas.cellY);
  const target=screen(38.5,34.5);
  assert.equal(atlas.at(target.clientX,target.clientY),3438);
  atlas.scale(2,target.clientX-rect.left,target.clientY-rect.top);
  assert.equal(atlas.at(target.clientX,target.clientY),3438);

  pointer('pointerdown',target,'mouse');
  pointer('pointerup',target,'mouse');
  key('ArrowRight');
  key('ArrowDown');
  key('Enter');
  assert.deepEqual(claims,[3438,3539]);

  const prior=[...atlas.center], dx=32,dy=-21;
  const next={clientX:target.clientX+dx,clientY:target.clientY+dy};
  pointer('pointerdown',target,'mouse');
  pointer('pointermove',next,'mouse');
  pointer('pointerup',next,'mouse');
  assert.deepEqual(atlas.center,[prior[0]-dx/atlas.cellX,prior[1]-dy/atlas.cellY]);
  assert.equal(atlas.at(next.clientX,next.clientY),3438);
  assert.deepEqual(claims,[3438,3539]);

  atlas.focus(1);
  assert.equal(atlas.cursor,atlas.spec.homes[0]);
  assert.equal(atlas.at(rect.left+atlas.cw/2,rect.top+atlas.ch/2),atlas.spec.homes[0]);
  atlas.fit();
  assert.equal(atlas.zoom,1);
  assert.equal(atlas.at(target.clientX,target.clientY),3438);
});

test('a stationary Sunlit touch opens the context menu once and consumes tile claims',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {atlas,claims,menus,screen,pointer}=setup();
  atlas.onMenu=(...args)=>menus.push(args);
  const point=screen(38.5,34.5);
  pointer('pointerdown',point);
  t.mock.timers.tick(550);
  t.mock.timers.tick(550);
  pointer('pointerup',point);
  assert.deepEqual(menus,[[3438,point.clientX,point.clientY]]);
  assert.deepEqual(claims,[]);

  const outside=screen(38.5,-1);
  pointer('pointerdown',outside);
  t.mock.timers.tick(550);
  pointer('pointerup',outside);
  assert.deepEqual(menus.at(-1),[-1,outside.clientX,outside.clientY]);
  assert.deepEqual(claims,[]);
});

test('short touches still claim and dragging, cancellations and legacy touches never open a menu',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {atlas,claims,menus,screen,pointer}=setup();
  atlas.onMenu=(...args)=>menus.push(args);
  const point=screen(38.5,34.5);
  pointer('pointerdown',point);
  t.mock.timers.tick(200);
  pointer('pointerup',point);
  t.mock.timers.tick(550);
  assert.deepEqual(claims,[3438]);
  for(const type of ['pointercancel','lostpointercapture']){
    pointer('pointerdown',point);
    pointer(type,point);
    t.mock.timers.tick(550);
    pointer('pointerup',point);
  }
  pointer('pointerdown',point);
  const dragged={clientX:point.clientX+10,clientY:point.clientY};
  pointer('pointermove',dragged);
  t.mock.timers.tick(550);
  pointer('pointerup',dragged);
  assert.deepEqual(menus,[]);
  assert.deepEqual(claims,[3438]);

  atlas.onMenu=null;
  atlas.fit();
  pointer('pointerdown',point);
  t.mock.timers.tick(550);
  pointer('pointerup',point);
  assert.deepEqual(menus,[]);
  assert.deepEqual(claims,[3438,3438]);
});
