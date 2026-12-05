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
