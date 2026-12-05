"""Adapt Sunlit Quad's rendered regional terrain and buildings to the live grid.

Run from any directory with Python, Pillow and NumPy. No changes to tile IDs.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
art = root / 'design-review/sunlit-art'
out = root / 'public'
unit = 14
grid = np.frombuffer((out/'terrain.bin').read_bytes(), np.uint8).reshape(94,160)
land = Image.fromarray(np.where((grid & 128 != 0) & (grid & 31 != 31),255,0).astype('uint8')).resize((160*unit,94*unit),Image.Resampling.NEAREST)
terrain = Image.open(art/'terrain-15000.webp').convert('RGB')
w,h = land.size

def swatch(box):
    patch = terrain.crop(tuple(v*4 for v in box))
    # Crossfade overlapping rows to prevent horizontal seams in the relief.
    x,y=patch.size
    overlap=y//4
    tail=patch.crop((0,y-overlap,x,y))
    head=patch.crop((0,0,x,overlap))
    ramp=Image.fromarray(np.tile(np.linspace(0,255,overlap,dtype='uint8')[:,None],(1,x)))
    patch=patch.crop((0,0,x,y-overlap))
    patch.paste(Image.composite(head,tail,ramp),(0,0))
    x,y=patch.size
    # Alternate the horizontal direction at the seam. Keep trees upright.
    strip=Image.new('RGB',(x*2,y));strip.paste(patch);strip.paste(patch.transpose(Image.Transpose.FLIP_LEFT_RIGHT),(x,0))
    result=Image.new('RGB',(w,h))
    for row in range(0,h,y):
        for col in range(0,w,2*x):
            result.paste(strip,(col,row))
    return result

ocean=swatch((0,210,80,256))
grass=swatch((312,181,399,244))
ridges=swatch((208,145,285,219))
elevation=np.asarray(grid & 31,dtype=float)
blend=np.clip((elevation-4)/15,0,1)
mountains=Image.fromarray((blend*255).astype('uint8')).resize((w,h),Image.Resampling.BILINEAR)
surface=Image.composite(ridges,grass,mountains)
board=ocean.copy()
for offset,color in [(7,'#74acaf'),(5,'#69583c'),(3,'#92764b'),(1,'#b89c64')]:
    board.paste(Image.new('RGB',(w,h),color),(0,offset),land)
board.paste(surface,(0,0),land)
board.save(out/'sunlit-board.webp',quality=86,method=6)

# The gallery renders sit on display plinths. Remove the flat studio backdrop,
# leaving each model on its original grass foundation.
sheet=Image.new('RGBA',(5*116,96))
for i,name in enumerate(['factory','fort','rail-depot','campus-hall','townhouse']):
    src=Image.open(art/(name+'.webp')).convert('RGB')
    arr=np.asarray(src,dtype='int16')
    bg=arr[0,0]
    mask=np.max(np.abs(arr-bg),axis=2)>18
    sprite=src.convert('RGBA')
    sprite.putalpha(Image.fromarray((mask*255).astype('uint8')))
    sprite=sprite.crop(sprite.getbbox())
    sprite.thumbnail((106,83),Image.Resampling.LANCZOS)
    sheet.alpha_composite(sprite,(i*116+(116-sprite.width)//2,90-sprite.height))
sheet.save(out/'sunlit-buildings.webp',lossless=True)
