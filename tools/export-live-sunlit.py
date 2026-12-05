"""Align the Blender texture and the live engine's tile IDs."""
import json
import sys
from pathlib import Path
from shutil import copyfile
from PIL import Image

manifest, projection, art, destination, edition_id = sys.argv[1:]
data = json.loads(Path(manifest).read_text())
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
spec = {
    "edition": edition_id, "width": width, "height": height,
    "homes": [tile_near(*position) for position in starts],
    "depots": list(dict.fromkeys(tile_near(*position) for position in depots)),
    "landmarks": [{"name": points[key]["name"], "tile": tile, "points": 10, "model": key}
                  for key, tile in claims.items()],
    "cities": data["cities"],
    "bakedModels": True,
}
out = Path(destination)
out.mkdir(parents=True, exist_ok=True)
(out / "map.json").write_text(json.dumps(spec, ensure_ascii=False, separators=(",", ":")) + "\n")
(out / "terrain.bin").write_bytes(bytes(128 if i in land else 0 for i in range(width*height)))

with Image.open(Path(art) / "terrain-15000.webp") as terrain, Image.open(Path(art) / "asset-overlay.webp") as overlay:
    board = Image.alpha_composite(terrain.convert("RGBA"), overlay.convert("RGBA")).convert("RGB")
    x, y = geometry["origin"]
    bounds = (x, y, geometry["right"][0], geometry["bottom"][1])
    board = board.resize((width*9, height*9), Image.Resampling.LANCZOS, box=bounds)
    board.save(out / "sunlit-board.webp", quality=88, method=5)

for key in claims:
    copyfile(Path(art) / (key + ".webp"), out / ("monument-" + key + ".webp"))
