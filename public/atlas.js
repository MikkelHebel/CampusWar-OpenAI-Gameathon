import {groupMonuments,loadMonumentImages,drawMonuments,placeMapBadge} from './monuments.js';
import {drawBuilding} from './sunlit.js';
const colors = ['','#f4c15d','#76bdff'];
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
  return {center:[(left+right)/2,(top+bottom)/2],
    scale:Math.min((width-2*padding)/(right-left),(height-2*padding)/(bottom-top))};
}

export class Atlas {
  constructor(canvas,spec,terrain,relief,onClick) {
    Object.assign(this,{canvas,spec,terrain,relief,onClick});
    this.monuments=groupMonuments(spec.landmarks);
    this.monumentImages=loadMonumentImages(this.monuments,()=>this.queueDraw(),spec.edition);
    this.ctx=canvas.getContext('2d');
    this.state=new Uint8Array(terrain.length);
    this.team=0;
    this.zoom=1;
    this.center=mapFit(spec,canvas.clientWidth,canvas.clientHeight).center;
    this.cursor=-1;
    this.bindControls();
    this.resizeObserver=new ResizeObserver(()=>this.draw());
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
    // At overview scales the landmark sprites offer a usable touch target.
    // At tactical scales the exact tile beneath the pointer wins instead.
    if(this.cell<8){
      const landmark=this.monumentHits?.findLast(({box:[l,t,r,b]})=>lx>=l&&lx<r&&ly>=t&&ly<b);
      if(landmark)return landmark.tile;
    }
    const x=Math.floor(lx/this.cell), y=Math.floor(ly/this.cell);
    return x<0||y<0||x>=this.spec.width||y>=this.spec.height?-1:y*this.spec.width+x;
  }
  report(tile) {
    const el=document.querySelector('#tileReadout');
    if (tile<0) {el.textContent=this.spec.width+' × '+this.spec.height+' grid';return;}
    const v=this.state[tile];
    const objects=[...(this.objects??[]),...this.spec.landmarks].filter(o=>o.tile===tile);
    if(objects.length){el.textContent=objects.map(o=>o.name+(o.points?' +'+o.points+' pts':'')).join(' / ');return;}
    const kind=this.spec.homes.includes(tile)?'Campus base':!this.land(tile)?'Impassable':(teamNames[v&3]||'Neutral land');
    el.textContent=kind+' · '+(tile%this.spec.width)+', '+Math.floor(tile/this.spec.width)+(v>>2?' · '+(v>>2)+'/3':'');
  }
  fit(){this.zoom=1;this.center=mapFit(this.spec,this.cw,this.ch).center;this.draw();}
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
    this.zoom=Math.min(10,Math.max(2.6,19/this.base));
    this.center=[best%w+.5,Math.floor(best/w)+.5];
    this.cursor=best;this.draw();
  }
  scale(factor,px=this.cw/2,py=this.ch/2) {
    const next=Math.min(12,Math.max(1,this.zoom*factor));
    if(next===1){this.fit();return;}
    const before=[(px-this.left)/this.cell,(py-this.top)/this.cell];
    this.zoom=next;
    this.center=[before[0]-(px-this.cw/2)/(this.base*next),before[1]-(py-this.ch/2)/(this.base*next)];
    this.draw();
  }
  queueDraw(){if(!this.scheduled){this.scheduled=true;requestAnimationFrame(()=>{this.scheduled=false;this.draw();});}}
  draw(){
    const c=this.canvas,g=this.ctx,{width:w,height:h}=this.spec;
    const cw=this.cw=c.clientWidth,ch=this.ch=c.clientHeight;
    if(!cw||!ch)return;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    if(c.width!==Math.round(cw*dpr)||c.height!==Math.round(ch*dpr)){c.width=Math.round(cw*dpr);c.height=Math.round(ch*dpr);}
    const camera=mapFit(this.spec,cw,ch);
    this.base=camera.scale;
    const s=this.cell=this.base*this.zoom;
    this.center=this.zoom===1?camera.center:this.center.map((v,i)=>{const size=i?h:w,half=(i?ch:cw)/(2*s);return half>=size/2?size/2:Math.max(half,Math.min(size-half,v));});
    const left=this.left=cw/2-this.center[0]*s,top=this.top=ch/2-this.center[1]*s;
    g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle='#34788a';g.fillRect(0,0,cw,ch);
    g.save();g.translate(left,top);g.drawImage(this.relief,0,0,w*s,h*s);
    const gridStep=s>=12?1:8;
    g.strokeStyle=s>=12?'#1423233b':'#c9d9bb20';g.lineWidth=.65;g.beginPath();
    for(let x=0;x<=w;x+=gridStep){g.moveTo(x*s,0);g.lineTo(x*s,h*s);}
    for(let y=0;y<=h;y+=gridStep){g.moveTo(0,y*s);g.lineTo(w*s,y*s);}g.stroke();
    const xmin=Math.max(0,Math.floor(-left/s)), xmax=Math.min(w,Math.ceil((cw-left)/s));
    const ymin=Math.max(0,Math.floor(-top/s)), ymax=Math.min(h,Math.ceil((ch-top)/s));
    for(let y=ymin;y<ymax;y++)for(let x=xmin;x<xmax;x++){
      const tile=y*w+x,v=this.state[tile],owner=v&3;
      if(!owner)continue;
      g.fillStyle=colors[owner]+'bd';g.fillRect(x*s,y*s,s+.2,s+.2);
      g.strokeStyle=colors[owner];g.lineWidth=1.6;g.beginPath();
      const edge=(a,b,c,d)=>{g.moveTo((x+a)*s,(y+b)*s);g.lineTo((x+c)*s,(y+d)*s);};
      if(x===0||(this.state[tile-1]&3)!==owner)edge(0,0,0,1);
      if(x===w-1||(this.state[tile+1]&3)!==owner)edge(1,0,1,1);
      if(y===0||(this.state[tile-w]&3)!==owner)edge(0,0,1,0);
      if(y===h-1||(this.state[tile+w]&3)!==owner)edge(0,1,1,1);
      g.stroke();
      const steps=v>>2;
      if(steps){g.strokeStyle=colors[3-owner];g.lineWidth=Math.max(2,s*.12);g.beginPath();g.arc((x+.5)*s,(y+.5)*s,s*.30,-Math.PI/2,(-.5+steps*2/3)*Math.PI);g.stroke();}
    }
    g.textAlign='center';
    if(this.zoom<2&&!this.spec.edition){
      g.font='bold '+Math.max(9,Math.min(18,s*2.25))+'px Georgia,serif';g.fillStyle='#31443cbd';
      for(const [name,x,y] of countries)g.fillText(name,x*s,y*s);
      g.font='italic '+Math.max(10,Math.min(16,s*2))+'px Georgia,serif';g.fillStyle='#adc7c4af';
      for(const [name,x,y] of seas)g.fillText(name,x*s,y*s);
    }
    const viewport=[-left+3,-top+3,cw-left-3,ch-top-3],occupied=[];
    this.spec.homes.forEach((t,i)=>{
      const x=(t%w+.5)*s,y=(Math.floor(t/w)+.5)*s;
      g.strokeStyle=colors[i+1];g.fillStyle='#1c302e';g.lineWidth=2;g.beginPath();g.arc(x,y,5,0,2*Math.PI);g.fill();g.stroke();
      const name=teamNames[i+1];g.font='600 13px system-ui';const tw=g.measureText(name).width+18;
      const labelX=x-tw/2,labelY=y-34;
      g.fillStyle='#19272bea';g.beginPath();g.roundRect(labelX,labelY,tw,23,4);g.fill();
      g.fillStyle=colors[i+1];g.fillText(name,x,labelY+16);
      occupied.push([labelX,labelY,labelX+tw,labelY+23]);
    });
    for(const o of this.objects??[]){
      const x=(o.tile%w+.5)*s,y=(Math.floor(o.tile/w)+.5)*s;
      if(o.kind&&drawBuilding(g,this.models,o.kind,x,y,Math.min(52,Math.max(13,s*1.8)),o.rarity,this.spec.buildingKinds))continue;
      if(o.depot){
        const k=Math.min(8,Math.max(4,s*.32));g.fillStyle=o.ready?'#bd8d4c':'#717b71';g.strokeStyle='#343b34';g.lineWidth=1;
        g.fillRect(x-k,y-k,k*2,k*2);g.strokeRect(x-k,y-k,k*2,k*2);
        g.fillStyle=o.ready?'#fbe1a0':'#abb9b2';g.fillRect(x-k*.26,y-k,k*.52,k*2);g.fillRect(x-k,y-k*.28,k*2,k*.4);
        continue;
      }
      g.fillStyle='#233236';g.fillRect(x-5,y-6,11,12);g.fillStyle='#ffe8a6';g.textAlign='center';g.font='bold 11px monospace';g.fillText(o.label,x,y+4);
    }
    this.drawRegionLabels(g,s,occupied,viewport);
    drawMonuments(this,g,s,occupied,viewport);
    this.drawCities(g,s,occupied,viewport);
    if(this.cursor>=0){g.strokeStyle='#faf8e4';g.lineWidth=1.5;g.strokeRect((this.cursor%w)*s+.5,Math.floor(this.cursor/w)*s+.5,s-1,s-1);}
    g.restore();document.querySelector('#scale').textContent=this.zoom.toFixed(1)+'×';
    this.report(this.cursor);
  }
  drawRegionLabels(g,s,occupied,viewport){
    const [left,top,right,bottom]=viewport;
    g.textAlign='center';g.textBaseline='middle';
    g.font='700 '+(this.cw<500?11:14)+'px system-ui';
    for(const {name,anchor:[col,row]} of this.spec.labels??[]){
      const x=col*s,y=row*s;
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
  drawCities(g,s,occupied,viewport){
    const cities=this.spec.cities;
    if(!cities)return;
    const major=new Set(['new-york','toronto','san-francisco','los-angeles','vancouver']);
    const [left,top,right,bottom]=viewport;
    g.font='bold '+(this.cw<500?10:12)+'px system-ui';g.textAlign='left';g.textBaseline='middle';
    for(const city of [...cities].sort((a,b)=>Number(major.has(b.id))-Number(major.has(a.id)))){
      if(this.zoom<2&&!major.has(city.id))continue;
      const x=city.position[0]*this.spec.width/64*s,y=city.position[1]*this.spec.height/40*s;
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
    let press=null;
    c.addEventListener('pointerdown',e=>{
      if(press||e.button!==0)return;
      c.setPointerCapture(e.pointerId);c.focus({preventScroll:true});
      press={id:e.pointerId,x:e.clientX,y:e.clientY,center:[...this.center],drag:false};
    });
    c.addEventListener('pointermove',e=>{
      if(press&&press.id===e.pointerId){
        const dx=e.clientX-press.x,dy=e.clientY-press.y;
        if(Math.hypot(dx,dy)>4)press.drag=true;
        if(press.drag){this.center=[press.center[0]-dx/this.cell,press.center[1]-dy/this.cell];this.cursor=-1;this.draw();return;}
      }
      this.cursor=this.at(e.clientX,e.clientY);this.queueDraw();
    });
    c.addEventListener('pointerup',e=>{
      if(!press||press.id!==e.pointerId)return;
      if(!press.drag){this.cursor=this.at(e.clientX,e.clientY);if(this.cursor>=0)this.onClick(this.cursor);}
      press=null;this.queueDraw();
    });
    c.addEventListener('lostpointercapture',()=>{press=null;});
    c.addEventListener('pointerleave',()=>{if(!press){this.cursor=-1;this.queueDraw();}});
    c.addEventListener('wheel',e=>{e.preventDefault();const r=c.getBoundingClientRect();this.scale(Math.exp(-Math.sign(e.deltaY)*.18),e.clientX-r.left,e.clientY-r.top);},{passive:false});
    c.addEventListener('keydown',e=>{
      const d={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(e.key==='Enter'&&this.cursor>=0&&!e.repeat){e.preventDefault();this.onClick(this.cursor);}
      if(!d)return;e.preventDefault();
      const w=this.spec.width,t=this.cursor<0?this.spec.homes[(this.team||1)-1]:this.cursor;
      const x=Math.max(0,Math.min(w-1,t%w+d[0])),y=Math.max(0,Math.min(this.spec.height-1,Math.floor(t/w)+d[1]));
      this.cursor=y*w+x;if(x*this.cell+this.left<0||(x+1)*this.cell+this.left>this.cw||y*this.cell+this.top<0||(y+1)*this.cell+this.top>this.ch)this.center=[x+.5,y+.5];this.draw();
    });
  }
}
