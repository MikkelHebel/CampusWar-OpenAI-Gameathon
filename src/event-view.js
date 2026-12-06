import { botCounts } from './bots.js';
import { deadline } from './event.js';

export function outpostView(game){
  return game.botRoster?.units.filter(bot=>!bot.defeated).map(bot=>({
    name:bot.name,team:bot.team,tile:bot.tile,
    territory:bot.front.filter(tile=>game.world.grid.owner(tile)===bot.team)
  }))??[];
}

export function eventView(game, board, id, now, outposts=outpostView(game)) {
  const me = game.people[id];
  const players = game.online(now);
  const closed = now >= deadline;

  return {
    edition: game.spec.edition, closed, deadline, now, state: board,
    land: game.world.land, counts: game.world.counts, scores: game.scores(),
    players, ...(game.timedExpansion?{}:{bots:closed?[0,0,0]:botCounts(players)}),
    outposts,
    expanding: !closed && game.timedExpansion && Object.values(game.people).some(p=>!!p.claim),
    depots: game.depots,
    buildings: Object.entries(game.buildings).map(([tile, building]) => ({
      tile: Number(tile), kind: building.kind, level: building.level,
      rarity: building.rarity ?? 0, ready: building.ready, mine: building.player === id
    })),
    me: me ? {
      team: me.team, money: me.money, soldiers: game.soldiersFor(me), crates: me.crates, collections: me.collections ?? [],
      crateDraw: me.crateDraw ?? null, blueprints: me.blueprints ?? [],
      expansionLimit: game.expansionLimit(id),
      advancing: closed || !me.claim ? 0 : me.claim.tiles.length-me.claim.index,
      sailing: !closed && !!me.claim?.voyage,
      claimResult: me.claimResult
    } : null,
    teammates: me ? Object.entries(game.people)
      .filter(([key, player]) => key !== id && player.team === me.team)
      .map(([key, player]) => ({ id: key, name: player.name })) : []
  };
}
