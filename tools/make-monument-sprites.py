"""Extract tile-scale map sprites from Sunlit Quad's voxel gallery renders."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

root = Path(__file__).resolve().parents[1]
gallery = root / "design-review" / "sunlit-art"
# The Blender gallery gives each model a flat sea backdrop and grass plinth.
background = [(112, 164, 180), (142, 174, 120), (113, 138, 95)]
for name in ["toronto", "golden-gate", "niagara", "campus-hall", "san-francisco"]:
    image = Image.open(gallery / f"{name}.webp").convert("RGB")
    pixels = np.asarray(image).astype(np.int16)
    distance = np.minimum.reduce(
        [np.max(np.abs(pixels - color), axis=2) for color in background]
    )
    alpha = Image.fromarray(np.uint8(np.clip((distance - 8) * 24, 0, 255)))
    # Remove thin compression artifacts along the old plinth boundaries.
    alpha = alpha.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))
    # The gallery crops occasionally expose the far edge of the display plane.
    # All silhouettes are centered horizontally, clear of this four-pixel rim.
    alpha.paste(0, (0, 0, image.width, 4))
    alpha.paste(0, (0, image.height - 4, image.width, image.height))
    image.putalpha(alpha)
    image = image.crop(alpha.getbbox())
    image.thumbnail((160, 128), Image.Resampling.LANCZOS)
    image.save(root / "public" / f"monument-{name}.webp", lossless=True)
