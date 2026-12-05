// Source cells in the Sunlit Quad model sheet, in build-menu order.
export const modelNames=['Factory','Missile Silo','Auto Collect','Hospital','Gift'];
export function drawBuilding(ctx, image, kind, x, y, size, rarity=0, variants){
  const index=(variants??modelNames).indexOf(kind);
  if(index<0||!image?.naturalWidth)return false;
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(image,index*116,variants?Math.max(0,Math.min(4,rarity))*96:0,116,96,x-size/2,y-size*.70,size,size*96/116);
  return true;
}
