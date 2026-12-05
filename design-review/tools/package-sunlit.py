"""Package the Blender renders for the browser gallery."""
import sys
from pathlib import Path
from PIL import Image

source, output = map(Path, sys.argv[1:])
output.mkdir(parents=True, exist_ok=True)

for render in sorted(source.glob("*.png")):
    with Image.open(render) as image:
        quality = 93 if render.stem.startswith("terrain-") else 90
        image.save(output / (render.stem + ".webp"), "WEBP", quality=quality, method=5)

with Image.open(source / "terrain-15000.png") as terrain, Image.open(source / "asset-overlay.png") as assets:
    overview = Image.alpha_composite(terrain.convert("RGBA"), assets.convert("RGBA"))
    overview.thumbnail((1600, 935), Image.Resampling.LANCZOS)
    overview.convert("RGB").save(output / "overview.webp", "WEBP", quality=92, method=5)
