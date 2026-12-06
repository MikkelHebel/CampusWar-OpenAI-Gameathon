"""Align the Blender texture and the live engine's tile IDs."""
import json
import sys
from pathlib import Path
from PIL import Image

manifest, projection, art, destination, edition_id, *extras = sys.argv[1:]
rarities = Path(extras[0]) if extras else None
data = json.loads(Path(manifest).read_text(encoding="utf-8"))
geometry = json.loads(Path(projection).read_text().split("=", 1)[1].strip().rstrip(";"))
edition = data["editions"]["15000"]
width, height = edition["width"], edition["height"]
land = {row * width + col for row, bands in enumerate(edition["rows"])
        for left, right in zip(bands[::2], bands[1::2]) for col in range(left, right)}
assert len(land) == 15_000
claims = edition["claims"]
points = {place["id"]: place for place in data["landmarks"] + data["cities"]}

def tile_near(x, y):
    return min(land, key=lambda t: ((t % width + .5) * 64 / width - x) ** 2 +
               ((t // width + .5) * 40 / height - y) ** 2)

starts = data.get("homes", [[43.8, 18.9], [15.45, 21.55]])
depots = data.get("depots", [[43.5,19.3],[16,22],[19,24],[28,20],[34,23],[40,22],[47,20],[36,33]])
origin_x, origin_y = geometry["origin"]
end_x, end_y = geometry["right"][0], geometry["bottom"][1]

def coordinates(point):
    x, y = point
    return [round((x-origin_x)*width/(end_x-origin_x), 3), round((y-origin_y)*height/(end_y-origin_y), 3)]

ice = [(col+.5,row+.5) for row,bands in enumerate(edition["ice"])
       for left,right in zip(bands[::2],bands[1::2]) for col in range(left,right)]
ice_center = [round(sum(values)/len(ice),2) for values in zip(*ice)]
shore = [(left,row,right,row+1) for layer in ["rows","islands","ice"]
         for row,bands in enumerate(edition[layer]) for left,right in zip(bands[::2],bands[1::2])]
fit_bounds = [max(0,min(edge[0] for edge in shore)-4), max(0,min(edge[1] for edge in shore)-4),
              min(width,max(edge[2] for edge in shore)+4), min(height,max(edge[3] for edge in shore)+7)]

spec = {
    "edition": edition_id, "claimMode": "timed", "namedOutposts": True, "width": width, "height": height,
    "homes": [tile_near(*position) for position in starts],
    "depots": list(dict.fromkeys(tile_near(*position) for position in depots)),
    "landmarks": [{"name": points[key]["name"], "tile": tile, "points": 10, "model": key,
                   "anchor": coordinates(geometry["anchors"][key])}
                  for key, tile in claims.items()] + data.get("companies", []),
    "cities": data["cities"],
    "labels": [{"name": "Greenland", "anchor": ice_center}],
    "fitBounds": fit_bounds,
}
if rarities:
    spec["buildingKinds"] = ["Factory", "Hospital", "Missile Silo"]
out = Path(destination)
out.mkdir(parents=True, exist_ok=True)
(out / "map.json").write_text(json.dumps(spec, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
(out / "terrain.bin").write_bytes(bytes(128 if i in land else 0 for i in range(width*height)))

def render_path(key):
    return next(file for file in [Path(art)/(key+".png"), Path(art)/(key+".webp")] if file.exists())

with Image.open(render_path("terrain-15000")) as terrain, Image.open(render_path("city-overlay")) as overlay:
    board = Image.alpha_composite(terrain.convert("RGBA"), overlay.convert("RGBA")).convert("RGB")
    x, y = geometry["origin"]
    bounds = (x, y, geometry["right"][0], geometry["bottom"][1])
    board = board.resize((width*9, height*9), Image.Resampling.LANCZOS, box=bounds)
    board.save(out / "sunlit-board.webp", quality=88, method=5)

for key in claims:
    with Image.open(render_path("map-" + key)) as rendered:
        sprite = rendered.convert("RGBA")
        sprite = sprite.crop(sprite.getbbox())
        sprite.thumbnail((176, 176), Image.Resampling.LANCZOS)
        sprite.save(out / ("monument-" + key + ".webp"), lossless=True)


if rarities:
    sheet = Image.new("RGBA", (116 * 3, 96 * 5))
    for tier in range(5):
        for kind in range(3):
            with Image.open(rarities / f"rarity-{tier}-{kind}.png") as rendered:
                frame = rendered.convert("RGBA")
                frame.thumbnail((116, 96), Image.Resampling.LANCZOS)
                sheet.alpha_composite(frame, (kind * 116, tier * 96))
    sheet.save(out / "building-rarities.webp", lossless=True)
