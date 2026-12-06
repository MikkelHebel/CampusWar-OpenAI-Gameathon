const models={
  'CN Tower':'toronto',
  'Golden Gate Bridge':'golden-gate',
  'Niagara Falls':'niagara'
};
const campus=['Neutral','Waterloo','Berkeley'];
const markerColors=['#ffeaa2','#edbb5f','#82c6ff'];
const companyLogo=logo=>'/company-'+logo+'.webp';
const monumentImage=(art,edition)=>(edition?'/sunlit-data/':'/')+'monument-'+art+'.webp';

function landmarkImages(group,edition){
  return group.logos.length?group.logos.map(companyLogo):[monumentImage(group.art,edition)];
}

export function groupMonuments(landmarks){
  const groups=new Map();
  for(const {tile,name,model,logo,marker,anchor,points=10} of landmarks){
    if(!groups.has(tile))groups.set(tile,{tile,marker,anchor,names:[],points:0,logos:[]});
    const group=groups.get(tile);
    if(logo)group.logos.push(logo);
    else group.art??=model??models[name]??'campus-hall';
    group.names.push(name);
    group.points+=points;
  }
  return [...groups.values()];
}

export function monumentStatus(value){
  return campus[value&3]+(value>>2?' · contested':'');
}

export function monumentMarker(value,team) {
  const owner=value&3;
  return owner===0?'neutral':owner===team?null:'rival';
}

export function jumpToMonument(atlas,tile){
  const w=atlas.spec.width;
  atlas.center=[tile%w+.5,Math.floor(tile/w)+.5];
  atlas.zoom=Math.max(atlas.zoom||1,Math.min(12,40/Math.min(atlas.baseX,atlas.baseY)));
  atlas.cursor=tile;
  atlas.draw();
  atlas.canvas.focus({preventScroll:true});
}

export function loadMonumentImages(groups,redraw,edition){
  const images=new Map();
  for(const group of groups){
    for(const path of landmarkImages(group,edition)){
      if(images.has(path))continue;
      const image=new Image();
      image.onload=redraw;
      image.src=path;
      images.set(path,image);
    }
  }
  return images;
}

const spriteOffsets=[[0,0],[0,-12],[0,12],[-14,0],[14,0]];
for(const radius of [23,34,47,63,85]){
  for(let step=0;step<12;step++){
    const angle=step*Math.PI/6;
    spriteOffsets.push([Math.round(radius*Math.cos(angle)),Math.round(radius*Math.sin(angle))]);
  }
}

export function placeMapBadge(preferred,width,height,occupied,viewport,offsets=spriteOffsets){
  let best=null, bestScore=Infinity;
  const [left,top,right,bottom]=viewport;
  for(const [dx,dy] of offsets){
    const x=Math.max(left,Math.min(right-width,preferred[0]+dx));
    const y=Math.max(top,Math.min(bottom-height,preferred[1]+dy));
    const box=[x,y,x+width,y+height];
    const overlap=occupied.reduce((total,[l,t,r,b])=>total+
      Math.max(0,Math.min(box[2]+2,r)-Math.max(x-2,l))*
      Math.max(0,Math.min(box[3]+2,b)-Math.max(y-2,t)),0);
    if(!overlap)return box;
    const score=overlap*10+Math.hypot(x-preferred[0],y-preferred[1]);
    if(score<bestScore){best=box;bestScore=score;}
  }
  return best;
}

export function layoutMonuments(atlas,sx,sy,occupied,viewport,groups=atlas.monuments){
  const [left,top,right,bottom]=viewport;
  const w=atlas.spec.width;
  const mobile=atlas.cw<500;
  const s=Math.min(sx,sy);
  const size=Math.max(mobile?26:34,Math.min(66,27+s*2.1));
  const logoSize=Math.max(mobile?24:29,Math.min(40,24+s));
  const placements=[];
  for(const group of groups){
    const {tile,anchor,marker,logos}=group;
    const [col,row]=anchor??marker??[tile%w+.5,Math.floor(tile/w)+.5];
    const x=col*sx,y=row*sy;
    if(x<left||x>right||y<top||y>bottom)continue;
    const images=landmarkImages(group,atlas.spec.edition).map(path=>atlas.monumentImages.get(path));
    const [image]=images;
    const ratio=image?.naturalWidth?image.naturalWidth/image.naturalHeight:1;
    const logoWidths=logos.length?images.map(logo=>{
      const aspect=logo?.naturalWidth?logo.naturalWidth/logo.naturalHeight:1;
      return Math.max(logoSize,Math.min(logoSize*3,8+(logoSize-8)*aspect));
    }):[];
    const width=logos.length?logoWidths.reduce((total,slot)=>total+slot,0):size*Math.min(1,ratio);
    const height=logos.length?logoSize:size*Math.min(1,1/ratio);
    const pinRoom=13;
    const box=placeMapBadge([x-width/2-2,y-height-pinRoom],width+4,height+pinRoom+4,occupied,viewport);
    occupied.push(box);
    placements.push({tile,x,y,box,images,width,height,pinRoom,logoWidths});
  }
  return placements;
}

function drawMarker(g,x,y,status){
  const rival=status==='rival',radius=rival?6:5.5;
  g.beginPath();
  g.moveTo(x,y-radius);
  g.lineTo(x+radius,y);
  g.lineTo(x,y+radius);
  g.lineTo(x-radius,y);
  g.closePath();
  g.fillStyle=rival?'#e56c54':'#ffe196';
  g.fill();
  g.lineWidth=1.6;
  g.strokeStyle='#293633';
  g.stroke();
  if(rival){
    g.beginPath();
    g.moveTo(x-2,y);
    g.lineTo(x+2,y);
    g.strokeStyle='#fff7dd';
    g.stroke();
  }
}

function drawCompanyLogos(g,images,logoWidths,left,top,width,height){
  g.beginPath();
  g.roundRect(left,top,width,height,6);
  g.fillStyle='#fffdf5';
  g.fill();
  g.strokeStyle='#293633';
  g.lineWidth=1;
  g.stroke();
  g.imageSmoothingEnabled=true;
  for(const [index,image] of images.entries()){
    const slot=logoWidths[index];
    if(image?.naturalWidth){
      const scale=Math.min((slot-8)/image.naturalWidth,(height-8)/image.naturalHeight);
      const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
      g.drawImage(image,left+(slot-w)/2,top+(height-h)/2,w,h);
    }
    left+=slot;
  }
}

function drawLandmarkOverlays(atlas,g,sx,sy,occupied,viewport,groups){
  const placements=layoutMonuments(atlas,sx,sy,occupied,viewport,groups);
  for(const {tile,x,y,box,images,width,height,pinRoom,logoWidths} of placements){
    const [left,top]=box;
    const center=left+2+width/2, bottom=top+pinRoom+height;
    if(Math.hypot(center-x,bottom-y)>7){
      g.beginPath();
      g.moveTo(x,y);
      g.lineTo(center,bottom);
      g.strokeStyle='#294941';
      g.lineWidth=2.7;
      g.stroke();
      g.strokeStyle='#fdebc4';
      g.lineWidth=1.05;
      g.stroke();
      g.fillStyle='#ffeac1';
      g.fillRect(x-1,y-1,2,2);
    }
    const [image]=images;
    if(logoWidths.length){
      drawCompanyLogos(g,images,logoWidths,left+2,top+pinRoom,width,height);
    }else if(image?.naturalWidth){
      g.imageSmoothingEnabled=true;
      g.shadowColor='#162f30cb';
      g.shadowBlur=2.6;
      g.shadowOffsetY=1;
      g.drawImage(image,left+2,top+pinRoom,width,height);
      g.shadowColor='transparent';
      g.shadowBlur=0;
      g.shadowOffsetY=0;
    }
    const status=monumentMarker(atlas.state[tile],atlas.team);
    if(status)drawMarker(g,center,top+6,status);
    atlas.monumentHits.push({tile,box});
  }
}

export function drawMonuments(atlas,g,sx,sy,occupied=[],viewport){
  atlas.monumentHits=[];
  if(atlas.spec.edition)return drawLandmarkOverlays(atlas,g,sx,sy,occupied,viewport);
  const w=atlas.spec.width;
  const skylines=[];
  for(const {tile,art,marker,logos} of atlas.monuments){
    if(logos.length)continue;
    const x=(marker?.[0]??tile%w+.5)*sx,y=(marker?.[1]??Math.floor(tile/w)+.5)*sy;
    const size=Math.max(20,Math.min(52,Math.min(sx,sy)*.92));
    const image=atlas.monumentImages.get(monumentImage(art));
    // At continental scale adjacent towns share a skyline; at closer zoom
    // their silhouettes separate. Every objective retains its own tile pin.
    if(image?.naturalWidth&&!skylines.some(p=>Math.abs(p.x-x)<size*.75&&Math.abs(p.y-y)<size*.65)){
      const h=size*image.naturalHeight/image.naturalWidth;
      g.drawImage(image,x-size/2,y+3,size,Math.min(h,size));
      skylines.push({x,y});
      occupied.push([x-size/2,y+3,x+size/2,y+3+Math.min(h,size)]);
    }
    const value=atlas.state[tile];
    const owner=value&3;
    g.beginPath();g.moveTo(x,y-3.5);g.lineTo(x+3.5,y);g.lineTo(x,y+3.5);g.lineTo(x-3.5,y);g.closePath();
    g.fillStyle=value>>2?'#ef8066':markerColors[owner];g.fill();
    g.lineWidth=1;g.strokeStyle='#30413b';g.stroke();
  }
  drawLandmarkOverlays(atlas,g,sx,sy,occupied,viewport,atlas.monuments.filter(group=>group.logos.length));
}

export function setupMonumentGuide(atlas,container){
  const panel=document.createElement('details');
  panel.className='side-panel monument-guide';
  const summary=document.createElement('summary');
  summary.textContent='Landmark guide';
  const list=document.createElement('div');
  list.className='monument-list';
  panel.append(summary,list);
  const rows=atlas.monuments.map(group=>{
    const button=document.createElement('button');
    button.type='button';button.className='monument-row';
    const artwork=document.createElement('span');
    if(group.logos.length)artwork.className='company-logos';
    for(const path of landmarkImages(group,atlas.spec.edition)){
      const image=document.createElement('img');
      image.src=path;image.alt='';image.width=32;image.height=28;image.style.objectFit='contain';
      artwork.append(image);
    }
    const name=document.createElement('span');name.textContent=group.names.join(' / ');
    const owner=document.createElement('small');owner.className='monument-owner';
    button.append(artwork,name,owner);
    button.addEventListener('click',()=>jumpToMonument(atlas,group.tile));
    list.append(button);
    return {group,owner,button};
  });
  container.append(panel);
  return state=>{
    for(const {group,owner,button} of rows){
      const status=monumentStatus(state[group.tile]);
      const text=status+' · +'+group.points+' pts';
      if(owner.textContent===text)continue;
      owner.textContent=text;button.dataset.owner=campus[state[group.tile]&3].toLowerCase();
      button.setAttribute('aria-label','Show '+group.names.join(' and ')+' on the map, '+text);
    }
  };
}
