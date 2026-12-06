"""Build the 15,000-tile Sunlit map from Natural Earth 1:50m GeoJSON."""
import heapq
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

WIDTH, HEIGHT = 64, 40
COUNT = 15_000
SAMPLE = 40

# Longitude and latitude of the modeled sites. Cities are anchored to their centers.
POSITIONS = {
    "denali": (-151.01, 63.07), "space-needle": (-122.35, 47.62),
    "banff": (-115.57, 51.18), "golden-gate": (-122.48, 37.82),
    "grand-canyon": (-112.14, 36.10), "rushmore": (-103.46, 43.88),
    "gateway-arch": (-90.18, 38.62), "niagara": (-79.07, 43.08),
    "frontenac": (-71.21, 46.81), "liberty": (-74.04, 40.69),
    "chichen-itza": (-88.57, 20.68), "panama-canal": (-79.57, 9.08),
    "vancouver": (-123.12, 49.28), "seattle": (-122.33, 47.61),
    "san-francisco": (-122.42, 37.77), "los-angeles": (-118.24, 34.05),
    "chicago": (-87.63, 41.88), "toronto": (-79.38, 43.65),
    "new-york": (-74.01, 40.72), "montreal": (-73.57, 45.50),
    "new-orleans": (-90.07, 29.95), "mexico-city": (-99.13, 19.43),
}

# Company and incubator sites use the same point values as the classic board.
TECH_LOCATIONS = [
    ("apple", "Apple Park", (-122.0090, 37.3349)),
    ("nvidia", "NVIDIA", (-121.9670, 37.3708)),
    ("velocity", "Velocity · Waterloo startups", (-80.4980, 43.4518)),
]

# Albers equal-area conic, using North American standard parallels.
N = (math.sin(math.radians(29.5)) + math.sin(math.radians(45.5))) / 2
C = math.cos(math.radians(29.5)) ** 2 + 2 * N * math.sin(math.radians(29.5))
RHO_0 = math.sqrt(C - 2 * N * math.sin(math.radians(40))) / N


def project(lon, lat):
    relative_lon = (lon + 96 + 180) % 360 - 180
    theta = N * math.radians(relative_lon)
    rho = math.sqrt(C - 2 * N * math.sin(math.radians(lat))) / N
    return rho * math.sin(theta), RHO_0 - rho * math.cos(theta)


def features(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))["features"]


def polygons(feature):
    geometry = feature["geometry"]
    if not geometry:
        return []
    if geometry["type"] == "Polygon":
        return [geometry["coordinates"]]
    return geometry["coordinates"]


def continent(path, greenland_only=False):
    result = []
    for feature in features(path):
        properties = feature["properties"]
        if properties["CONTINENT"] != "North America" or (properties["ADM0_A3"] == "GRL") != greenland_only:
            continue
        for rings in polygons(feature):
            ring = rings[0]
            if not any(7 <= lat <= 85 and -180 <= lon <= -10 for lon, lat in ring):
                continue
            if max(lat for _, lat in ring) < 30 and min(lon for lon, _ in ring) < -145:
                continue  # Hawaii and detached Pacific territories.
            result.append([[project(lon, lat) for lon, lat in ring] for ring in rings])
    return result


def transform_for(land):
    x_values, y_values = zip(*(point for rings in land for point in rings[0]))
    west, east = min(x_values), max(x_values)
    south, north = min(y_values), max(y_values)
    scale = min((WIDTH - 3) / (east - west), (HEIGHT - 3) / (north - south))
    return lambda x, y: (WIDTH / 2 + (x - (west + east) / 2) * scale,
                         HEIGHT / 2 - (y - (south + north) / 2) * scale)


def raster(land, lakes_path, to_art):
    image = Image.new("L", (WIDTH * SAMPLE, HEIGHT * SAMPLE))
    paint = ImageDraw.Draw(image)

    def points(ring):
        return [(x * SAMPLE, y * SAMPLE) for x, y in (to_art(*point) for point in ring)]

    for outer, *holes in land:
        paint.polygon(points(outer), fill=255)
        for hole in holes:
            paint.polygon(points(hole), fill=0)
    for feature in features(lakes_path):
        for outer, *holes in polygons(feature):
            if not any(8 < lat < 85 and -180 < lon < -10 for lon, lat in outer):
                continue
            paint.polygon(points([project(*point) for point in outer]), fill=0)
            for hole in holes:
                paint.polygon(points([project(*point) for point in hole]), fill=255)
    return image


def neighbors(cell, width, height):
    x = cell % width
    if x:
        yield cell - 1
    if x < width - 1:
        yield cell + 1
    if cell >= width:
        yield cell - width
    if cell < width * (height - 1):
        yield cell + width


def connected(mask, width, height):
    tiles = set(np.flatnonzero(mask).tolist())
    largest = []
    while tiles:
        component = [tiles.pop()]
        for cell in component:
            for neighbor in neighbors(cell, width, height):
                if neighbor in tiles:
                    tiles.remove(neighbor)
                    component.append(neighbor)
        if len(component) > len(largest):
            largest = component
    return largest


def sample(image, width, height):
    coverage = np.asarray(image.resize((width, height), Image.Resampling.BOX)).ravel()
    return coverage, connected(coverage >= 128, width, height)


def choose_grid(image):
    _, baseline = sample(image, 256, 160)
    estimate = round(256 * math.sqrt(COUNT / len(baseline)))
    best = None
    for width in range(estimate - 4, estimate + 10):
        for height in range(round(width * HEIGHT / WIDTH) - 1, round(width * HEIGHT / WIDTH) + 2):
            coverage, land = sample(image, width, height)
            if len(land) >= COUNT and (best is None or len(land) < len(best[3])):
                best = width, height, coverage, land
    if best is None:
        raise ValueError("No raster near the estimated size has enough connected land.")
    return best


def trim(land, coverage, width, height):
    # Trim partial shore cells last in a priority flood. The selected land remains connected.
    mainland = set(land)
    seed = next(cell for cell in land if coverage[cell] == 255)
    visited = {seed}
    pending = [(-255, seed)]
    selected = set()
    while len(selected) < COUNT:
        _, cell = heapq.heappop(pending)
        selected.add(cell)
        for neighbor in neighbors(cell, width, height):
            if neighbor in mainland and neighbor not in visited:
                visited.add(neighbor)
                heapq.heappush(pending, (-int(coverage[neighbor]), neighbor))
    return selected


def bands(cells, width, height):
    rows = []
    for row in range(height):
        values = []
        previous = False
        for column in range(width + 1):
            inside = column < width and row * width + column in cells
            if previous != inside:
                values.append(column)
            previous = inside
        rows.append(values)
    return rows


def build(countries, lakes):
    land = continent(countries)
    greenland = continent(countries, greenland_only=True)
    to_art = transform_for(land + greenland)
    mask = raster(land, lakes, to_art)
    width, height, coverage, mainland = choose_grid(mask)
    playable = trim(mainland, coverage, width, height)
    islands = set(np.flatnonzero(coverage >= 128).tolist()).difference(mainland)
    ice, _ = sample(raster(greenland, lakes, to_art), width, height)
    ice_cells = set(np.flatnonzero(ice >= 128).tolist())
    # Keep the narrow strait readable even when sub-tile water gets sampled away.
    continental_cells = set(mainland) | islands
    ice_cells = {cell for cell in ice_cells if all(
        (cell // width + dy) * width + cell % width + dx not in continental_cells
        for dx in range(-3, 4) for dy in range(-3, 4)
    )}
    islands.difference_update(ice_cells)
    locations = {key: [round(value, 4) for value in to_art(*project(*coordinates))]
                 for key, coordinates in POSITIONS.items()}

    def claim(point, excluded):
        x, y = point
        return min(playable - excluded, key=lambda tile: (
            ((tile % width + .5) * WIDTH / width - x) ** 2 +
            ((tile // width + .5) * HEIGHT / height - y) ** 2, tile))

    claims = {}
    for key in list(POSITIONS)[:12]:
        claims[key] = claim(locations[key], set(claims.values()))
    homes = [to_art(*project(*location)) for location in [(-80.54,43.47),(-122.26,37.87)]]
    depots = [to_art(*project(*location)) for location in
              [(-80.06,43.25),(-121.91,37.34),(-123.12,49.28),(-87.63,41.88),(-99.13,19.43),
               (-104.99,39.74),(-73.57,45.50),(-118.24,34.05),(-90.07,29.95)]]
    reserved = set(claims.values()) | {claim(position, set()) for position in homes + depots}
    companies = [
        {"logo": logo, "name": name, "points": 8,
         "tile": claim(to_art(*project(*coordinates)), reserved)}
        for logo, name, coordinates in TECH_LOCATIONS
    ]
    return {"positions": locations, "homes": homes, "depots": depots, "companies": companies,
            "edition": {"width": width, "height": height,
            "rows": bands(playable, width, height), "islands": bands(islands, width, height),
            "ice": bands(ice_cells, width, height),
            "claims": claims}}


if __name__ == "__main__":
    print(json.dumps(build(*sys.argv[1:]), separators=(",", ":")))
