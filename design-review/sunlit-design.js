"use strict";

// All editions share this 64 by 40 art space. Coordinates are schematic.
window.sunlitDesign = {
  sizes: [10000, 15000, 20000],
  sourceSpace: { width: 64, height: 40 },
  regions: [
    { name: "Alaska and Pacific Northwest", landmarks: ["denali", "space-needle"] },
    { name: "Western North America", landmarks: ["banff", "golden-gate", "grand-canyon"] },
    { name: "Central North America", landmarks: ["rushmore", "gateway-arch"] },
    { name: "Great Lakes and Atlantic", landmarks: ["niagara", "frontenac", "liberty"] },
    { name: "Gulf and Central America", landmarks: ["chichen-itza", "panama-canal"] }
  ],
  buildings: [
    { id: "townhouse", name: "Townhouse", category: "Housing", model: "A row house with a warm roof, chimneys and a front stoop." },
    { id: "campus-hall", name: "Campus Hall", category: "Civic", model: "A low academic hall with a central entrance and symmetrical wings." },
    { id: "rail-depot", name: "Rail Depot", category: "Transport", model: "A covered platform with a track running beside it." },
    { id: "factory", name: "Factory", category: "Industry", model: "A brick workshop, loading bay and tall chimney." },
    { id: "observatory", name: "Observatory", category: "Research", model: "A stepped dome and slit fit for a hilltop outpost." },
    { id: "fort", name: "Fort", category: "Defense", model: "A compact bastion with corner towers. This model marks built forts on the map." }
  ],
  cities: [
    { id: "vancouver", name: "Vancouver", position: [14.95,14.6], label: [-12,-13], model: "Harbor glass towers backed by dark firs." },
    { id: "seattle", name: "Seattle", position: [14.7,17.0], label: [10,-12], model: "Waterfront warehouses and a compact glass skyline." },
    { id: "san-francisco", name: "San Francisco", position: [15.75,21.3], label: [-12,-16], model: "White hillside blocks and a pyramidal tower." },
    { id: "los-angeles", name: "Los Angeles", position: [16.7,25.7], label: [-11,12], model: "Wide sunlit neighborhoods with palm trees and a tall downtown core." },
    { id: "chicago", name: "Chicago", position: [40.7,19.8], label: [-12,-14], model: "Brick high-rises and twin antennas on the lakeshore." },
    { id: "toronto", name: "Toronto", position: [44.4,17.7], label: [12,-14], model: "A slim observation tower rising over a glass waterfront." },
    { id: "new-york", name: "New York City", position: [47.05,21.4], label: [12,-13], model: "A dense harbor skyline with stepped crowns and spires." },
    { id: "montreal", name: "Montréal", position: [47.6,15.0], label: [-12,-14], model: "An old stone district with tall roofs and newer towers." },
    { id: "new-orleans", name: "New Orleans", position: [35.8,27.2], label: [9,13], model: "Low waterfront blocks, green roofs and docks." },
    { id: "mexico-city", name: "Mexico City", position: [27.6,33.4], label: [-11,13], model: "A terracotta district gathered around a central plaza." }
  ],
  landmarks: [
    { id: "denali", name: "Denali", place: "Alaska", position: [12,7], model: "A three-ridge snowcapped summit." },
    { id: "space-needle", name: "Space Needle", place: "Seattle, Washington", position: [13.2,16.7], model: "A narrow tower with a flying-saucer observation deck." },
    { id: "banff", name: "Banff Mountain Lodge", place: "Canadian Rockies, Alberta", position: [20.3,12.3], model: "A steep-roofed stone lodge framed by alpine firs." },
    { id: "golden-gate", name: "Golden Gate Bridge", place: "San Francisco Bay, California", position: [14.5,21.7], model: "Red suspension towers and draped cables over Pacific water." },
    { id: "grand-canyon", name: "Grand Canyon", place: "Arizona", position: [21.2,24.8], model: "Terraced sandstone walls around a blue river channel." },
    { id: "rushmore", name: "Mount Rushmore", place: "Black Hills, South Dakota", position: [28.5,19.1], model: "Four carved profiles set into a granite ridge." },
    { id: "gateway-arch", name: "Gateway Arch", place: "St. Louis, Missouri", position: [36.8,23.9], model: "A tapered steel arch with a landscaped approach." },
    { id: "niagara", name: "Niagara Falls", place: "Ontario–New York border", position: [45.4,19.3], model: "A horseshoe water curtain with white foam at its base." },
    { id: "frontenac", name: "Château Frontenac", place: "Québec City, Québec", position: [49.4,15.2], model: "Copper-roofed turrets on a red-brick citadel." },
    { id: "liberty", name: "Statue of Liberty", place: "New York Harbor", position: [48.5,22.2], model: "A green silhouette with a raised torch and stone pedestal." },
    { id: "chichen-itza", name: "Chichén Itzá", place: "Yucatán, Mexico", position: [36.9,32.5], model: "A stepped limestone pyramid with a central stair." },
    { id: "panama-canal", name: "Panama Canal", place: "Panama", position: [42.9,37.5], model: "Blue lock chambers with white gates and a small ship." }
  ]
};
