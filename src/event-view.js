import { botCounts } from './bots.js';
import { deadline } from './event.js';

export function eventView(game, board, id, now) {
  const me = game.people[id];
  const players = game.online(now);
  const closed = now >= deadline;

  return {
    edition: game.spec.edition, closed, deadline, now, state: board,
    land: game.world.land, counts: game.world.counts, scores: game.scores(),
    players, bots: closed ? [0, 0, 0] : game.timedExpansion
      ? [0, Number(now>=game.botOpening?.start+3000), Number(now>=game.botOpening?.start+5000)]
      : botCounts(players),
    expanding: !closed && game.timedExpansion && Object.values(game.people).some(p=>!!p.claim),
    depots: game.depots,
    buildings: Object.entries(game.buildings).map(([tile, building]) => ({
      tile: Number(tile), kind: building.kind, level: building.level,
      rarity: building.rarity ?? 0, ready: building.ready, mine: building.player === id
    })),
    me: me ? {
      team: me.team, money: me.money, soldiers: me.soldiers, crates: me.crates,
      expansionLimit: game.expansionLimit(id),
      advancing: closed || !me.claim ? 0 : me.claim.tiles.length-me.claim.index,
      claimResult: me.claimResult
    } : null,
    teammates: me ? Object.entries(game.people)
      .filter(([key, player]) => key !== id && player.team === me.team)
      .map(([key, player]) => ({ id: key, name: player.name })) : []
  };
}
