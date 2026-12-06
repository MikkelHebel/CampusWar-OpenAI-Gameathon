import {groupMonuments,loadMonumentImages,drawMonuments,placeMapBadge} from './monuments.js';
import {drawBuilding} from './sunlit.js';
import {drawDepotStamp} from './depot-stamp.js';
const colors = ['','#f4c15d','#76bdff','#e0e3e3'];
const campusGlow = ['', '#ffe19b', '#b5e4ff'];
// Three pixels per tile retain a frontier and a contested center at overview scale.
const overviewScale=3;
const overviewColors=colors.map(color=>{
  if(!color)return null;
  const rgb=[1,3,5].map(offset=>parseInt(color.slice(offset,offset+2),16));
  const pixel=alpha=>new Uint32Array(Uint8Array.of(...rgb,alpha).buffer)[0];
  return {fill:pixel(189),edge:pixel(255)};
});
const glowEdges=campusGlow.map(color=>color?new Uint32Array(Uint8Array.of(
  parseInt(color.slice(1,3),16),parseInt(color.slice(3,5),16),parseInt(color.slice(5,7),16),255
).buffer)[0]:0);
const teamNames = ['','Waterloo','Berkeley'];
const countries = [['C A N A D A',78,11],['U N I T E D   S T A T E S',85,53],['M E X I C O',78,80]];
const seas = [['Pacific Ocean',17,63],['Gulf of Mexico',98,76],['Atlantic Ocean',146,52]];
const cityOffsets=[[22,-12],[22,10],[0,-20],[0,14],[32,-10],[-12,-22],[24,22],[-22,22]]
  .flatMap(([x,y])=>[[x,y],[-x,y]]);
for(const radius of [40,54,70,87]){
  for(let step=0;step<12;step++){
    const angle=step*Math.PI/6;
    cityOffsets.push([Math.round(radius*Math.cos(angle)),Math.round(radius*Math.sin(angle))]);
  }
}

export function mapFit(spec,width,height){
  const [left,top,right,bottom]=spec.fitBounds??[0,0,spec.width,spec.height];
  const padding=spec.fitBounds?Math.min(26,Math.min(width,height)*.05):0;
  const fitX=(width-2*padding)/(right-left);
  const fitY=(height-2*padding)/(bottom-top);
  const uniform=Math.min(fitX,fitY);
  // Keep the geographic bounds in view without flattening them on ultra-wide screens.
  const scaleX=spec.fitBounds&&width>height?Math.min(fitX,uniform*2.35):uniform;
  return {center:[(left+right)/2,(top+bottom)/2],scaleX,scaleY:uniform};
}

export class Atlas {
  constructor(canvas,spec,terrain,relief,onClick) {
    Object.assign(this,{canvas,spec,terrain,relief,onClick});
    this.monuments=groupMonuments(spec.landmarks);
    this.monumentImages=loadMonumentImages(this.monuments,()=>this.queueDraw(),spec.edition);
    this.ctx=canvas.getContext('2d');
    this.state=new Uint8Array(terrain.length);
    this.claims=new Map();
    this.reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
    this.team=0;
    this.zoom=1;
    this.center=mapFit(spec,canvas.clientWidth,canvas.clientHeight).center;
    this.cursor=-1;
    this.cursorMark=document.createElement('span');
    this.cursorMark.setAttribute('aria-hidden','true');
    this.cursorMark.style.cssText='position:absolute;left:0;top:0;pointer-events:none;box-sizing:border-box;border:1.5px solid #faf8e4';
    this.cursorMark.hidden=true;
    canvas.after(this.cursorMark);
    this.bindControls();
    this.resizeObserver=new ResizeObserver(()=>this.draw(false));
    this.resizeObserver.observe(canvas);
    this.draw();
  }
  land(tile) { return (this.terrain[tile]&128)!==0 && (this.terrain[tile]&31)!==31; }
  neighbors(t) {
    const {width:w,height:h}=this.spec, x=t%w;
    return [x>0?t-1:-1,x<w-1?t+1:-1,t>=w?t-w:-1,t<w*(h-1)?t+w:-1].filter(n=>n>=0);
  }
  at(clientX,clientY) {
    const r=this.canvas.getBoundingClientRect();
    const lx=clientX-r.left-this.left,ly=clientY-r.top-this.top;
    // Prefer the overlay drawn on top, then the landmark, then the grid.
    if(Math.min(this.cellX,this.cellY)<8){
      const depot=this.overviewDepots?.findLast(({x,y,halfSize})=>
        Math.abs(lx-x)<=halfSize&&Math.abs(ly-y)<=halfSize);
      if(depot)return depot.tile;
    }
    if(this.zoom===1||Math.min(this.cellX,this.cellY)<8){
      const landmark=this.monumentHits?.findLast(({box:[l,t,r,b]})=>lx>=l&&lx<r&&ly>=t&&ly<b);
      if(landmark)return landmark.tile;
    }
    const x=Math.floor(lx/this.cellX), y=Math.floor(ly/this.cellY);
    return x<0||y<0||x>=this.spec.width||y>=this.spec.height?-1:y*this.spec.width+x;
  }
  report(tile) {
    const el=document.querySelector('#tileReadout');
    if (tile<0) {el.textContent=this.spec.width+' × '+this.spec.height+' grid';return;}
    const v=this.state[tile];
    const objects=[...(this.objects??[]),...this.spec.landmarks].filter(o=>o.tile===tile);
    if(objects.length){
      const now=this.depotClock?.()??0;
      el.textContent=objects.map(object=>{
        if(object.outpost)return object.name+' · '+teamNames[object.team]+' outpost';
        if(!object.depot)return object.name+(object.points?' +'+object.points+' pts':'');
        const seconds=Math.ceil((object.ready-now)/1000);
        return seconds>0?'Crate refills in '+seconds+'s':'Ready crate';
      }).join(' / ');
      return;
    }
    const kind=this.spec.homes.includes(tile)?'Campus base':this.land(tile)?(teamNames[v&3]||'Neutral land'):
      this.terrain[tile]&128?'Unplayable land':'Water';
    el.textContent=kind+' · '+(tile%this.spec.width)+', '+Math.floor(tile/this.spec.width)+(v>>2?' · '+(v>>2)+'/3':'');
  }
  fit(){this.zoom=1;this.center=mapFit(this.spec,this.cw,this.ch).center;this.draw(false);}
  focus(team) {
    if (!team) return;
    const w=this.spec.width, other=this.spec.homes[2-team], ox=other%w, oy=Math.floor(other/w);
    let best=this.spec.homes[team-1],score=Infinity;
    this.state.forEach((val,t)=>{
      if ((val&3)!==team) return;
      const ns=this.neighbors(t);
      if (!ns.some(n=>this.land(n)&&(this.state[n]&3)!==team)) return;
      const dist=(t%w-ox)**2+(Math.floor(t/w)-oy)**2;
      const priority=val>>2||ns.some(n=>(this.state[n]&3)===3-team)?dist-1e6:dist;
      if (priority<score){score=priority;best=t;}
    });
    this.zoom=Math.min(10,Math.max(2.6,19/Math.min(this.baseX,this.baseY)));
    this.center=[best%w+.5,Math.floor(best/w)+.5];
    this.cursor=best;this.draw(false);
  }
  scale(factor,px=this.cw/2,py=this.ch/2,x=px,y=py) {
    const next=Math.min(12,Math.max(1,this.zoom*factor));
    if(next===1){this.fit();return;}
    const before=[(px-this.left)/this.cellX,(py-this.top)/this.cellY];
    this.zoom=next;
    this.center=[before[0]-(x-this.cw/2)/(this.baseX*next),before[1]-(y-this.ch/2)/(this.baseY*next)];
    this.draw(false);
  }
  setCursor(tile){
    if(this.cursor===tile)return;
    this.cursor=tile;
    this.drawCursor();
  }
  drawCursor(){
    if(!this.cursorMark)return;
    this.cursorMark.hidden=this.cursor<0;
    if(this.cursor>=0){
      const x=this.cursorLeft+(this.cursor%this.spec.width)*this.cellX;
      const y=this.cursorTop+Math.floor(this.cursor/this.spec.width)*this.cellY;
      this.cursorMark.style.transform='translate('+x+'px,'+y+'px)';
    }
    this.report(this.cursor);
  }
  drawOverview(g,sx,sy){
    const {width:w,height:h}=this.spec;
    if(!this.overview){
      const layer=this.overview=document.createElement('canvas');
      layer.width=w*overviewScale;layer.height=h*overviewScale;
      this.overviewCtx=layer.getContext('2d');
      this.overviewData=this.overviewCtx.createImageData(layer.width,layer.height);
      this.overviewDirty=true;
    }
    if(this.overviewDirty){
      const pixels=new Uint32Array(this.overviewData.data.buffer);
      pixels.fill(0);
      const stride=this.overview.width,board=this.state,bots=this.botTerritory;
      for(let tile=0;tile<board.length;tile++){
        const value=board[tile],owner=value&3;
        if(!owner)continue;
        const x=tile%w,y=Math.floor(tile/w);
        const first=y*overviewScale*stride+x*overviewScale;
        const bot=bots?.[tile];
        const palette=overviewColors[bot?3:owner];
        const {fill}=palette;
        const edge=!bot&&owner===this.team?glowEdges[owner]:palette.edge;
        const top=y===0||(board[tile-w]&3)!==owner||bots?.[tile-w]!==bot;
        const bottom=y===h-1||(board[tile+w]&3)!==owner||bots?.[tile+w]!==bot;
        const left=x===0||(board[tile-1]&3)!==owner||bots?.[tile-1]!==bot;
        const right=x===w-1||(board[tile+1]&3)!==owner||bots?.[tile+1]!==bot;
        for(let row=0;row<overviewScale;row++){
          const start=first+row*stride;
          const frontier=(row===0&&top)||(row===overviewScale-1&&bottom);
          pixels[start]=frontier||left?edge:fill;
          pixels[start+1]=frontier?edge:fill;
          pixels[start+2]=frontier||right?edge:fill;
        }
        if(value>>2)pixels[first+stride+1]=overviewColors[3-owner].edge;
      }
      this.overviewCtx.putImageData(this.overviewData,0,0);
      this.overviewDirty=false;
    }
    g.save();g.imageSmoothingEnabled=false;g.drawImage(this.overview,0,0,w*sx,h*sy);g.restore();
  }
  animateClaim(tile,team,oldOwner=0){
    if(this.reducedMotion.matches)return;
    const now=performance.now();
    this.claims.set(tile,{team,oldOwner,start:now+Math.min(this.claims.size,8)*14});
  }
  drawClaims(g,sx,sy){
    if(!this.claims?.size)return;
    const now=performance.now(),w=this.spec.width;
    g.save();
    for(const [tile,{team,oldOwner,start}] of this.claims){
      const progress=Math.max(0,(now-start)/220);
      if(progress>=1 || (this.state[tile]&3)!==team || this.reducedMotion.matches){
        this.claims.delete(tile);continue;
      }
      const x=(tile%w)*sx,y=Math.floor(tile/w)*sy;
      const size=1-(1-progress)**3;
      const sourceW=this.relief.naturalWidth/w,sourceH=this.relief.naturalHeight/this.spec.height;
      g.globalAlpha=(1-progress)**2;
      g.drawImage(this.relief,(tile%w)*sourceW,Math.floor(tile/w)*sourceH,sourceW,sourceH,x,y,sx,sy);
      if(oldOwner){g.fillStyle=colors[oldOwner]+'bd';g.fillRect(x,y,sx,sy);}
      g.fillStyle=colors[this.botTerritory?.[tile]?3:team];
      g.globalAlpha=.65*(1-progress);
      g.beginPath();
      g.ellipse(x+sx/2,y+sy/2,sx*size/2,sy*size/2,0,0,Math.PI*2);
      g.fill();
    }
    g.restore();
    if(this.claims.size)this.queueDraw(false);
  }
  queueDraw(boardChanged=true){
    if(boardChanged)this.overviewDirty=true;
    if(this.scheduled)return;
    this.scheduled=true;
    requestAnimationFrame(()=>{this.scheduled=false;this.draw(false);});
  }
  draw(boardChanged=true){
    if(boardChanged)this.overviewDirty=true;
    const c=this.canvas,g=this.ctx,{width:w,height:h}=this.spec;
    const cw=this.cw=c.clientWidth,ch=this.ch=c.clientHeight;
    if(!cw||!ch)return;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    if(c.width!==Math.round(cw*dpr)||c.height!==Math.round(ch*dpr)){c.width=Math.round(cw*dpr);c.height=Math.round(ch*dpr);}
    const camera=mapFit(this.spec,cw,ch);
    this.baseX=camera.scaleX;
    this.baseY=camera.scaleY;
    const sx=this.cellX=this.baseX*this.zoom, sy=this.cellY=this.baseY*this.zoom;
    const detail=Math.min(sx,sy);
    this.center=this.zoom===1?camera.center:this.center.map((v,i)=>{
      const size=i?h:w,half=i?ch/(2*sy):cw/(2*sx);
      return half>=size/2?size/2:Math.max(half,Math.min(size-half,v));
    });
    const left=this.left=cw/2-this.center[0]*sx,top=this.top=ch/2-this.center[1]*sy;
    g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle='#34788a';g.fillRect(0,0,cw,ch);
    g.save();g.translate(left,top);g.drawImage(this.relief,0,0,w*sx,h*sy);
    const gridStep=detail>=12?1:8;
    g.strokeStyle=detail>=12?'#1423233b':'#c9d9bb20';g.lineWidth=.65;g.beginPath();
    for(let x=0;x<=w;x+=gridStep){g.moveTo(x*sx,0);g.lineTo(x*sx,h*sy);}
    for(let y=0;y<=h;y+=gridStep){g.moveTo(0,y*sy);g.lineTo(w*sx,y*sy);}g.stroke();
    const xmin=Math.max(0,Math.floor(-left/sx)), xmax=Math.min(w,Math.ceil((cw-left)/sx));
    const ymin=Math.max(0,Math.floor(-top/sy)), ymax=Math.min(h,Math.ceil((ch-top)/sy));
    if(detail<8)this.drawOverview(g,sx,sy);
    else for(let y=ymin;y<ymax;y++)for(let x=xmin;x<xmax;x++){
      const tile=y*w+x,v=this.state[tile],owner=v&3;
      if(!owner)continue;
      const bot=this.botTerritory?.[tile],color=colors[bot?3:owner];
      g.fillStyle=color+'bd';g.fillRect(x*sx,y*sy,sx+.2,sy+.2);
      g.strokeStyle=color;g.lineWidth=1.6;g.beginPath();
      const edge=(a,b,c,d)=>{g.moveTo((x+a)*sx,(y+b)*sy);g.lineTo((x+c)*sx,(y+d)*sy);};
      if(x===0||(this.state[tile-1]&3)!==owner||this.botTerritory?.[tile-1]!==bot)edge(0,0,0,1);
      if(x===w-1||(this.state[tile+1]&3)!==owner||this.botTerritory?.[tile+1]!==bot)edge(1,0,1,1);
      if(y===0||(this.state[tile-w]&3)!==owner||this.botTerritory?.[tile-w]!==bot)edge(0,0,1,0);
      if(y===h-1||(this.state[tile+w]&3)!==owner||this.botTerritory?.[tile+w]!==bot)edge(0,1,1,1);
      if(!bot&&owner===this.team){
        g.save();
        g.strokeStyle=campusGlow[owner];
        g.lineWidth=2;
        g.shadowColor=campusGlow[owner];
        g.shadowBlur=4;
        g.stroke();
        g.restore();
      }else g.stroke();
      const steps=v>>2;
      if(steps){g.strokeStyle=colors[3-owner];g.lineWidth=Math.max(2,detail*.12);g.beginPath();g.arc((x+.5)*sx,(y+.5)*sy,detail*.30,-Math.PI/2,(-.5+steps*2/3)*Math.PI);g.stroke();}
    }
    this.drawClaims(g,sx,sy);
    g.textAlign='center';
    if(this.zoom<2&&!this.spec.edition){
      g.font='bold '+Math.max(9,Math.min(18,detail*2.25))+'px Georgia,serif';g.fillStyle='#31443cbd';
      for(const [name,x,y] of countries)g.fillText(name,x*sx,y*sy);
      g.font='italic '+Math.max(10,Math.min(16,detail*2))+'px Georgia,serif';g.fillStyle='#adc7c4af';
      for(const [name,x,y] of seas)g.fillText(name,x*sx,y*sy);
    }
    const viewport=[-left+3,-top+3,cw-left-3,ch-top-3],occupied=[];
    this.spec.homes.forEach((t,i)=>{
      const x=(t%w+.5)*sx,y=(Math.floor(t/w)+.5)*sy;
      g.strokeStyle=colors[i+1];g.fillStyle='#1c302e';g.lineWidth=2;g.beginPath();g.arc(x,y,5,0,2*Math.PI);g.fill();g.stroke();
      const name=teamNames[i+1];g.font='600 13px system-ui';const tw=g.measureText(name).width+18;
      const labelX=x-tw/2,labelY=y-34;
      g.fillStyle='#19272bea';g.beginPath();g.roundRect(labelX,labelY,tw,23,4);g.fill();
      g.fillStyle=colors[i+1];g.fillText(name,x,labelY+16);
      occupied.push([labelX,labelY,labelX+tw,labelY+23]);
    });
    const overviewDepots=[];
    const depotNow=this.depotClock?.()??0;
    this.refillingInView=false;
    for(const o of this.objects??[]){
      const x=(o.tile%w+.5)*sx,y=(Math.floor(o.tile/w)+.5)*sy;
      // The largest model extends less than 40 CSS pixels beyond its anchor.
      if(x+left < -40 || x+left > cw+40 || y+top < -40 || y+top > ch+40)continue;
      if(o.outpost){
        g.fillStyle=colors[3];
        g.strokeStyle='#273331';g.lineWidth=2;
        g.beginPath();g.arc(x,y,5,0,Math.PI*2);g.fill();g.stroke();
        if(detail>=6){
          g.font='bold 11px system-ui';g.textAlign='center';
          g.strokeStyle='#273331';g.lineWidth=3;
          g.strokeText(o.name,x,y-9);g.fillText(o.name,x,y-9);
        }
        continue;
      }
      if(o.kind&&drawBuilding(g,this.models,o.kind,x,y,Math.min(52,Math.max(13,detail*1.8)),o.rarity,this.spec.buildingKinds))continue;
      if(o.depot){
        const size=Math.min(22,Math.max(9,detail*.7));
        const offset=o.shared?size*.55:0;
        const marker={tile:o.tile,x:x+offset,y:y+offset,halfSize:size/2,size,depot:o};
        if(detail<8)overviewDepots.push(marker);
        else drawDepotStamp(g,marker.x,marker.y,size,o,depotNow);
        if(o.ready>depotNow)this.refillingInView=true;
        continue;
      }
      g.fillStyle='#233236';g.fillRect(x-5,y-6,11,12);g.fillStyle='#ffe8a6';g.textAlign='center';g.font='bold 11px monospace';g.fillText(o.label,x,y+4);
    }
    this.drawRegionLabels(g,sx,sy,occupied,viewport);
    drawMonuments(this,g,sx,sy,occupied,viewport);
    this.drawCities(g,sx,sy,occupied,viewport);
    // Keep the overview sprites above labels wherever their hit areas take precedence.
    for(const marker of overviewDepots)drawDepotStamp(g,marker.x,marker.y,marker.size,marker.depot,depotNow);
    this.overviewDepots=overviewDepots;
    g.restore();
    const zoomReadout=document.querySelector('#scale');
    if(zoomReadout)zoomReadout.textContent=this.zoom.toFixed(1)+'×';
    this.cursorLeft=c.offsetLeft+left;this.cursorTop=c.offsetTop+top;
    this.cursorMark.style.width=sx+'px';this.cursorMark.style.height=sy+'px';
    this.drawCursor();
  }
  drawRegionLabels(g,sx,sy,occupied,viewport){
    const [left,top,right,bottom]=viewport;
    g.textAlign='center';g.textBaseline='middle';
    g.font='700 '+(this.cw<500?11:14)+'px system-ui';
    for(const {name,anchor:[col,row]} of this.spec.labels??[]){
      const x=col*sx,y=row*sy;
      if(x<left||x>right||y<top||y>bottom)continue;
      const width=g.measureText(name).width+10;
      const box=placeMapBadge([x-width/2,y-8],width,16,occupied,viewport,[[0,0],[0,-12],[0,12]]);
      const center=box[0]+width/2, middle=box[1]+8;
      g.fillStyle='#f2f4deea';g.strokeStyle='#f2f4deea';g.lineWidth=4;
      g.strokeText(name,center,middle);
      g.fillStyle='#314a50';g.fillText(name,center,middle);
      occupied.push(box);
    }
    g.textBaseline='alphabetic';
  }
  drawCities(g,sx,sy,occupied,viewport){
    const cities=this.spec.cities;
    if(!cities)return;
    const major=new Set(['new-york','toronto','san-francisco','los-angeles','vancouver']);
    const [left,top,right,bottom]=viewport;
    g.font='bold '+(this.cw<500?10:12)+'px system-ui';g.textAlign='left';g.textBaseline='middle';
    for(const city of [...cities].sort((a,b)=>Number(major.has(b.id))-Number(major.has(a.id)))){
      if(this.zoom<2&&!major.has(city.id))continue;
      const x=city.position[0]*this.spec.width/64*sx,y=city.position[1]*this.spec.height/40*sy;
      if(x<left||x>right||y<top||y>bottom)continue;
      const textWidth=g.measureText(city.name).width;
      const box=placeMapBadge([x-textWidth/2-2,y-7],textWidth+4,14,occupied,viewport,cityOffsets);
      if(occupied.some(([l,t,r,b])=>box[0]<r&&box[2]>l&&box[1]<b&&box[3]>t))continue;
      occupied.push(box);
      g.fillStyle='#fff0d1';g.fillRect(x-2,y-2,4,4);
      const labelX=box[0]+2,labelY=box[1]+7;
      if(Math.hypot(labelX+textWidth/2-x,labelY-y)>22){
        g.beginPath();g.moveTo(x,y);g.lineTo(labelX+textWidth/2,labelY);
        g.strokeStyle='#e0cda6';g.lineWidth=.85;g.stroke();
      }
      g.strokeStyle='#213e40';g.lineWidth=3;g.strokeText(city.name,labelX,labelY);
      g.fillText(city.name,labelX,labelY);
    }
    g.textAlign='center';g.textBaseline='alphabetic';
  }
  bindControls(){
    const c=this.canvas;
    const touches=new Map();
    let press=null,pinch=null;
    const pinchGeometry=ids=>{
      const [[ax,ay],[bx,by]]=ids.map(id=>touches.get(id));
      const r=c.getBoundingClientRect();
      return {ids,x:(ax+bx)/2-r.left,y:(ay+by)/2-r.top,gap:Math.max(1,Math.hypot(ax-bx,ay-by))};
    };
    const cancelPress=e=>{
      if(touches.delete(e.pointerId)&&pinch?.ids.includes(e.pointerId)){
        pinch=touches.size>=2?pinchGeometry([...touches.keys()].slice(0,2)):null;
      }
      if(press?.id!==e.pointerId)return;
      clearTimeout(press.timer);
      press=null;
    };
    c.addEventListener('pointerdown',e=>{
      const touch=e.pointerType==='touch';
      if(e.button!==0||(press&&!touches.size)||(!touch&&touches.size))return;
      c.setPointerCapture(e.pointerId);c.focus({preventScroll:true});
      if(touch){
        touches.set(e.pointerId,[e.clientX,e.clientY]);
        if(touches.size>1){
          if(!pinch){
            clearTimeout(press?.timer);
            press=null;
            this.setCursor(-1);
            pinch=pinchGeometry([...touches.keys()].slice(0,2));
          }
          return;
        }
      }
      const gesture=press={id:e.pointerId,x:e.clientX,y:e.clientY,center:[...this.center],drag:false};
      if(touch&&this.onMenu){
        gesture.timer=setTimeout(()=>{
          if(press!==gesture||gesture.drag||!this.onMenu)return;
          gesture.menuOpened=true;
          this.setCursor(this.at(gesture.x,gesture.y));
          this.onMenu(this.cursor,gesture.x,gesture.y);
        },550);
      }
    });
    c.addEventListener('pointermove',e=>{
      if(touches.has(e.pointerId)){
        touches.set(e.pointerId,[e.clientX,e.clientY]);
        if(pinch?.ids.includes(e.pointerId)){
          const next=pinchGeometry(pinch.ids);
          this.scale(next.gap/pinch.gap,pinch.x,pinch.y,next.x,next.y);
          pinch=next;
          return;
        }
        if(press?.id!==e.pointerId)return;
      }
      if(press&&press.id===e.pointerId){
        if(press.menuOpened)return;
        const dx=e.clientX-press.x,dy=e.clientY-press.y;
        if(!press.drag&&Math.hypot(dx,dy)>4){press.drag=true;clearTimeout(press.timer);}
        if(press.drag){
          this.setCursor(-1);
          if(this.zoom>1){this.center=[press.center[0]-dx/this.cellX,press.center[1]-dy/this.cellY];this.draw(false);}
          return;
        }
      }
      this.setCursor(this.at(e.clientX,e.clientY));
    });
    c.addEventListener('pointerup',e=>{
      const click=press?.id===e.pointerId&&!press.drag&&!press.menuOpened;
      cancelPress(e);
      if(click){this.setCursor(this.at(e.clientX,e.clientY));if(this.cursor>=0)this.onClick(this.cursor);}
    });
    c.addEventListener('pointercancel',cancelPress);
    c.addEventListener('lostpointercapture',cancelPress);
    c.addEventListener('pointerleave',()=>{if(!press)this.setCursor(-1);});
    c.addEventListener('wheel',e=>{e.preventDefault();const r=c.getBoundingClientRect();this.scale(Math.exp(-Math.sign(e.deltaY)*.18),e.clientX-r.left,e.clientY-r.top);},{passive:false});
    c.addEventListener('keydown',e=>{
      const d={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(e.key==='Enter'&&this.cursor>=0&&!e.repeat){e.preventDefault();this.onClick(this.cursor);}
      if(!d)return;e.preventDefault();
      const w=this.spec.width,t=this.cursor<0?this.spec.homes[(this.team||1)-1]:this.cursor;
      const x=Math.max(0,Math.min(w-1,t%w+d[0])),y=Math.max(0,Math.min(this.spec.height-1,Math.floor(t/w)+d[1]));
      this.setCursor(y*w+x);
      if(x*this.cellX+this.left<0||(x+1)*this.cellX+this.left>this.cw||y*this.cellY+this.top<0||(y+1)*this.cellY+this.top>this.ch){
        this.center=[x+.5,y+.5];this.draw(false);
      }
    });
  }
}
