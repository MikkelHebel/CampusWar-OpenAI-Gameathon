"""Rebuild the playable crop and relief artwork from a pinned OpenFront checkout.
Usage: python3 tools/crop_map.py /path/to/OpenFrontIO (Pillow and NumPy)
"""
from pathlib import Path
import hashlib, json, sys
import numpy as np
from PIL import Image, ImageFilter

root = Path(__file__).resolve().parents[1]
upstream = Path(sys.argv[1]) / 'resources/maps/northamerica'
source = (upstream / 'map.bin').read_bytes()
digest = hashlib.sha256(source).hexdigest()
if digest != 'a1956361c27c580feae54dfceae0a6a6001bc95b2fbfa4b2f90a8dc69ccea3da':
    raise SystemExit('Unexpected map.bin. Use the revision in licenses/MAP.md.')
size = json.loads((upstream / 'manifest.json').read_text())['map']
full = np.frombuffer(source, np.uint8).reshape(size['height'], size['width'])
# Nine source pixels per game tile on each axis. Keep a continuous crop.
x0, y0, step, w, h = 572, 458, 9, 160, 94
crop = full[y0:y0+step*h, x0:x0+step*w]
cells = crop.reshape(h, step, w, step)
land = (cells & 128) != 0
solid = land & ((cells & 31) != 31)
playable = solid.sum(axis=(1,3)) > step*step//2
height = ((cells & 31) * solid).sum(axis=(1,3)) / np.maximum(1, solid.sum(axis=(1,3)))
tiles = np.where(playable, 128 + height.round().clip(0,30),
                 np.where(land.sum(axis=(1,3)) > step*step//2, 159, 0)).astype(np.uint8)
out = root / 'public'
(out/'terrain.bin').write_bytes(tiles.tobytes())
def tile(x,y):
    return ((y-y0)//step)*w + (x-x0)//step
homes = [tile(1644,748), tile(872,862)]
for t in homes:
    if not playable.flat[t]:
        raise ValueError(f'Home {t} is not on land')
# Markers use the nearest claimable tile at this continental scale.
sites = [('CN Tower', 5240, 12), ('Golden Gate Bridge', 7073, 12), ('Niagara Falls', 5401, 12)]
companies = [('apple', 'Apple Park', 7234), ('nvidia', 'NVIDIA', 7234),
             ('velocity', 'Velocity · Waterloo startups', 5239)]
landmarks = [dict(name=name, tile=t, points=points) for name, t, points in sites]
landmarks += [dict(name=name, tile=t, points=8, logo=logo) for logo, name, t in companies]
spec = dict(width=w, height=h, homes=homes, landmarks=landmarks)
(out/'map.json').write_text(json.dumps(spec,indent=2)+'\n')

# A cartographic relief layer retains the detail of the full-resolution crop.
# The grid, capture hit tests and shoreline all follow the same reduced land mask.
elev = (crop & 31).astype(float)
is_land = (crop & 128) != 0
smooth = np.asarray(Image.fromarray((elev*8).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))).astype(float)/8
gy,gx = np.gradient(smooth)
shade = np.clip(-gx*5-gy*8,-32,28)
levels = [0,5,10,17,24,31]
palette = [(132,153,118),(145,158,123),(163,163,128),(182,170,140),(200,190,161),(218,213,189)]
palette = np.array(palette)
rgb = np.stack([np.interp(smooth,levels,palette[:,i]) for i in range(3)],axis=-1)
# Undersea relief and fine depth contours.
water = np.stack([20+smooth*.44, 49+smooth*.70, 61+smooth*.78],axis=-1)
water += ((np.floor(smooth)%5==0)*1.8)[:,:,None]
rgb = np.where(is_land[:,:,None],rgb+shade[:,:,None],water)
Image.fromarray(np.clip(rgb,0,255).astype(np.uint8)).save(out/'relief.webp',quality=89,method=6)
