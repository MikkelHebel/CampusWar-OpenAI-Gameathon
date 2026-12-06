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
  const pointer=(type,point,pointerType='touch',pointerId=1)=>listeners.get(type)({
    pointerId,button:0,pointerType,...point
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

test('pinching zooms around the moving midpoint and does not submit a tile claim',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {atlas,claims,menus,screen,pointer}=setup();
  atlas.onMenu=(...args)=>menus.push(args);
  const anchor=screen(38.5,34.5);
  const finger=(dx,dy=0)=>({clientX:anchor.clientX+dx,clientY:anchor.clientY+dy});
  pointer('pointerdown',finger(-30));
  pointer('pointerdown',finger(30),'touch',2);
  pointer('pointermove',finger(-50,10));
  pointer('pointermove',finger(70,10),'touch',2);
  assert.equal(atlas.zoom,2);
  const moved=finger(10,10);
  assert.equal(atlas.at(moved.clientX,moved.clientY),3438);
  pointer('pointerup',finger(70,10),'touch',2);
  pointer('pointermove',finger(-60,15));
  t.mock.timers.tick(550);
  pointer('pointerup',finger(-60,15));
  assert.deepEqual(menus,[]);
  assert.deepEqual(claims,[]);

  pointer('pointerdown',moved);
  pointer('pointerup',moved);
  assert.deepEqual(claims,[3438]);
});

test('hover and keyboard selection move the cursor without repainting the map',()=>{
  const {atlas,screen,pointer,key}=setup();
  const reported=[];
  atlas.report=tile=>reported.push(tile);
  atlas.cursorMark={style:{}};
  atlas.cursorLeft=atlas.left;
  atlas.cursorTop=atlas.top;
  atlas.draw=atlas.queueDraw=()=>assert.fail('unexpected map redraw');
  const hover=screen(38.5,34.5);
  pointer('pointermove',hover,'mouse');
  pointer('pointermove',hover,'mouse');
  key('ArrowRight');
  assert.equal(atlas.cursorMark.style.transform,'translate('+(atlas.left+39*atlas.cellX)+'px,'+(atlas.top+34*atlas.cellY)+'px)');
  pointer('pointerleave',hover,'mouse');
  assert.equal(atlas.cursorMark.hidden,true);
  assert.deepEqual(reported,[3438,3439,-1]);
});

test('the overview reuses territory pixels across camera draws and clears released tiles on update',()=>{
  const width=3,height=3,stride=width*3,data=new Uint8ClampedArray(stride*height*3*4);
  let uploads=0,draws=0;
  const atlas=Object.assign(Object.create(Atlas.prototype),{
    spec:{width,height},state:new Uint8Array(9).fill(1),overviewDirty:true,
    overview:{width:stride},overviewCtx:{putImageData(){uploads++;}},overviewData:{data}
  });
  const g={save(){},restore(){},drawImage(){draws++;}};
  const rgba=(x,y)=>Array.from(data.subarray((y*stride+x)*4,(y*stride+x)*4+4));
  atlas.drawOverview(g,4,4);
  assert.deepEqual(rgba(3,3),[244,193,93,189]);
  assert.deepEqual(rgba(0,0),[244,193,93,255]);
  atlas.drawOverview(g,5,4);
  assert.equal(uploads,1);
  atlas.state[0]=0;
  atlas.state[4]=5;
  atlas.overviewDirty=true;
  atlas.drawOverview(g,5,4);
  assert.equal(uploads,2);
  assert.equal(draws,3);
  assert.deepEqual(rgba(1,1),[0,0,0,0]);
  assert.deepEqual(rgba(4,4),[118,189,255,255]);
  atlas.state[4]=1;
  atlas.botTerritory=new Uint8Array(9);
  atlas.botTerritory[4]=1;
  atlas.overviewDirty=true;
  atlas.drawOverview(g,5,4);
  assert.deepEqual(rgba(3,3),[224,227,227,255]);
  assert.deepEqual(rgba(4,4),[224,227,227,189]);
  atlas.team=1;
  atlas.overviewDirty=true;
  atlas.drawOverview(g,5,4);
  assert.deepEqual(rgba(0,8),[255,225,155,255]);
  assert.deepEqual(rgba(3,3),[224,227,227,255]);
});

test('claim transitions ease between frames and respect reduced motion',t=>{
  const {atlas}=setup();
  const tile=333;
  let now=0;
  t.mock.method(performance,'now',()=>now);
  Object.assign(atlas,{claims:new Map(),reducedMotion:{matches:false},relief:{naturalWidth:100,naturalHeight:80}});
  atlas.state[tile]=1;
  const widths=[];
  const ctx={save(){},restore(){},drawImage(){},beginPath(){},fill(){},ellipse(x,y,r){widths.push(2*r);}};
  atlas.animateClaim(tile,1);
  now=50;atlas.drawClaims(ctx,20,20);
  now=110;atlas.drawClaims(ctx,20,20);
  assert.ok(widths[0]>0 && widths[0]<widths[1] && widths[1]<20);
  now=300;atlas.drawClaims(ctx,20,20);
  assert.equal(atlas.claims.size,0);
  atlas.reducedMotion.matches=true;
  atlas.animateClaim(tile,1);
  assert.equal(atlas.claims.size,0);
});
