// Three seats per campus at opening. Later, fill up to three vacancies on
// the smaller side without counting automated players as human connections.
export function botCounts(players) {
  const target = Math.max(3, players[1], players[2]);
  return [0, Math.min(3,target-players[1]), Math.min(3,target-players[2])];
}

export function chooseBotTile(world, team, random, expandOnly = false, protectedTiles = new Set()) {
  const grid = world.grid;
  const goal = world.homes[2-team];
  let bestTile = -1, bestScore = -Infinity;
  for (let t=0; t<grid.state.length; t++) {
    if (!grid.playable(t) || world.homes.includes(t) || protectedTiles.has(t)) continue;
    const owner = grid.owner(t);
    if (expandOnly && owner) continue;
    if (owner === team ? !world.progress[t] : !world.hasNeighbor(t,team)) continue;
    const distance = Math.abs(t%grid.width-goal%grid.width) +
      Math.abs(Math.floor(t/grid.width)-Math.floor(goal/grid.width));
    const priority = owner === team ? 120 : owner ? 80 : 0;
    const score = priority - distance + random()*12;
    if (score>bestScore) { bestScore=score; bestTile=t; }
  }
  return bestTile;
}

export function botTurn(world, counts, random=Math.random) {
  const first = random()<.5 ? 2 : 1;
  for (let i=0; i<Math.max(counts[1],counts[2]); i++) {
    for (const team of [first,3-first]) {
      if (i>=counts[team]) continue;
      const tile=chooseBotTile(world,team,random);
      if (tile>=0) world.click(team,tile);
    }
  }
}
