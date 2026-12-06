# Sunlit Quad

CampusWar’s daytime map is a floating relief model of North America. The board reads as one continent at fit zoom and as a set of regional scenes up close. Alaska and the Canadian Rockies use fir forests and snow peaks. The Pacific uses redwoods and coastal rock. The Southwest uses terraced sandstone and small cacti. The plains add crop rows and windmills. The east adds lakeside towns, while the Gulf and Central America use mangroves, stepped stone and brighter water.

Twelve landmark silhouettes are spaced along the coast and inland, including objectives in Alaska, Mexico and Panama. A small gold diamond above a neutral monument means it is open to claim. A red marker above a rival monument means it is contested. The marker disappears when any member of your team captures the monument's tile. The model stays visible. The monument guide shows live ownership and jumps to the tile for close inspection.

The 10,000-, 15,000-, and 20,000-tile boards use the same art space, landmark lineup and territory rules. Each edition has an exact count of connected, playable land cells. The coast is schematic. As board density increases, full-map view prioritizes the shape of the continent and landmark markers. Farther zoom levels reveal individual cells, terrain props and troop counts.

New York City, Toronto, San Francisco, Los Angeles and Vancouver use larger landmark-scale skylines and have priority in the fit-view labels. Seattle, Chicago, Montréal, New Orleans and Mexico City gain labels as the player zooms in. These city labels use pale text and a square dot, so they read differently from the ownership markers.

The Blender asset library includes the twelve monuments, ten skyline models and six reusable buildings. Townhouses, campus halls, rail depots, factories and observatories appear at settlement scale. Forts use the same model in the gallery and as a tile icon after construction. Models offset from a shoreline marker can extend into water, while their claim tiles sit on land.

## Rebuild the gallery assets

Run from the repository root with Node.js, Blender and Python with Pillow installed.

```sh
node design-review/tools/build-sunlit-map.mjs 10000 208 130 > design-review/sunlit-10000.js
node design-review/tools/build-sunlit-map.mjs 15000 256 160 > design-review/sunlit-15000.js
node design-review/tools/build-sunlit-map.mjs 20000 296 185 > design-review/sunlit-20000.js
node design-review/tools/export-sunlit-manifest.mjs > /tmp/campuswar-sunlit-manifest.json
blender -b --factory-startup --python-exit-code 3 --python design-review/tools/render-sunlit.py -- /tmp/campuswar-sunlit-manifest.json /tmp/campuswar-sunlit-renders "$PWD/design-review/CampusWar-Sunlit.blend" "$PWD/design-review/sunlit-projection.js"
python design-review/tools/package-sunlit.py /tmp/campuswar-sunlit-renders design-review/sunlit-art
```

## Geographic live map

The front page is the lobby for the 16,543-tile Sunlit Quad event. Players choose a campus there and enter a fullscreen map at `/?world=default`. The map has a separate saved board so the classic event keeps its territory and results.

The live coastline and lakes use Natural Earth 1:50m country and lake vectors. The Albers equal-area projection keeps the continent and its islands in proportion. The board has 15,000 mainland tiles and 1,543 tiles on Greenland. Sail from a coast your campus holds to a neutral coastal tile on Greenland, then expand inland. Smaller scenery islands and detached ice block sailing and territory claims.

Apple Park, NVIDIA, and Velocity each give the campus holding their tile 8 points.

The live board uses three buildable types, Factory, Hospital, and Missile Silo. Each has Common, Uncommon, Rare, Epic, and Legendary art. Upgrades retain the highest rarity used for that building.

To regenerate the live assets, use the country and lake GeoJSON files from [Natural Earth Vector v5.1.2](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson).

```sh
python design-review/tools/build-sunlit-geography.py /tmp/ne_50m_admin_0_countries.geojson /tmp/ne_50m_lakes.geojson > design-review/sunlit-geography.json
node design-review/tools/export-sunlit-manifest.mjs design-review/sunlit-geography.json > /tmp/sunlit-geographic.json
blender -b --factory-startup --python-exit-code 3 --python design-review/tools/render-sunlit.py -- /tmp/sunlit-geographic.json /tmp/sunlit-geographic "$PWD/design-review/CampusWar-Sunlit-Geographic.blend" /tmp/sunlit-geographic-projection.js
blender -b --factory-startup --python-exit-code 3 --python design-review/tools/render-sunlit-rarities.py -- /tmp/sunlit-rarities "$PWD/design-review/CampusWar-Building-Rarities.blend"
python tools/export-live-sunlit.py /tmp/sunlit-geographic.json /tmp/sunlit-geographic-projection.js /tmp/sunlit-geographic public/sunlit-data sunlit-quad-v3 /tmp/sunlit-rarities
```
