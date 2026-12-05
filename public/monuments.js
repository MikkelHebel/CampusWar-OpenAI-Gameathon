const models={
  'CN Tower':'toronto',
  'Golden Gate Bridge':'golden-gate',
  'Niagara Falls':'niagara',
  'Apple Park':'san-francisco',
  'NVIDIA':'san-francisco',
  'Velocity · Waterloo startups':'campus-hall'
};
const campus=['Neutral','Waterloo','Berkeley'];
const markerColors=['#ffeaa2','#edbb5f','#82c6ff'];

export function groupMonuments(landmarks){
  const groups=new Map();
  for(const {tile,name,model,marker,points=10} of landmarks){
    if(!groups.has(tile))groups.set(tile,{tile,marker,names:[],points:0,art:model??models[name]??'campus-hall'});
    const group=groups.get(tile);
    group.names.push(name);
    group.points+=points;
  }
  return [...groups.values()];
}

export function monumentStatus(value){
  return campus[value&3]+(value>>2?' · contested':'');
}

export function jumpToMonument(atlas,tile){
  const w=atlas.spec.width;
  atlas.center=[tile%w+.5,Math.floor(tile/w)+.5];
  atlas.zoom=Math.max(atlas.zoom||1,Math.min(12,40/atlas.base));
  atlas.cursor=tile;
  atlas.draw();
  atlas.canvas.focus({preventScroll:true});
}

export function loadMonumentImages(groups,redraw,edition){
  const images=new Map();
  for(const {art} of groups){
    if(images.has(art))continue;
    const image=new Image();
    image.onload=redraw;
    image.src=edition?'/sunlit-data/monument-'+art+'.webp':'/monument-'+art+'.webp';
    images.set(art,image);
  }
  return images;
}

export function drawMonuments(atlas,g,s){
  const w=atlas.spec.width;
  const occupied=[];
  for(const {tile,art,marker} of atlas.monuments){
    const x=(marker?.[0]??tile%w+.5)*s,y=(marker?.[1]??Math.floor(tile/w)+.5)*s;
    const size=Math.max(20,Math.min(52,s*.92));
    const image=atlas.monumentImages.get(art);
    // At continental scale adjacent towns share a skyline; at closer zoom
    // their silhouettes separate. Every objective retains its own tile pin.
    if(!atlas.spec.bakedModels&&image?.naturalWidth&&!occupied.some(p=>Math.abs(p.x-x)<size*.75&&Math.abs(p.y-y)<size*.65)){
      const h=size*image.naturalHeight/image.naturalWidth;
      g.drawImage(image,x-size/2,y+3,size,Math.min(h,size));
      occupied.push({x,y});
    }
    const value=atlas.state[tile];
    const owner=value&3;
    if(atlas.spec.edition&&owner&&owner===atlas.team)continue;
    g.beginPath();g.moveTo(x,y-3.5);g.lineTo(x+3.5,y);g.lineTo(x,y+3.5);g.lineTo(x-3.5,y);g.closePath();
    g.fillStyle=atlas.spec.edition&&atlas.team&&owner?'#ef8066':value>>2?'#ef8066':markerColors[owner];g.fill();
    g.lineWidth=1;g.strokeStyle='#30413b';g.stroke();
  }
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
    const image=document.createElement('img');
    image.src=atlas.spec.edition?'/sunlit-data/monument-'+group.art+'.webp':'/monument-'+group.art+'.webp';image.alt='';image.width=32;image.height=28;image.style.objectFit='contain';
    const name=document.createElement('span');name.textContent=group.names.join(' / ');
    const owner=document.createElement('small');owner.className='monument-owner';
    button.append(image,name,owner);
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
