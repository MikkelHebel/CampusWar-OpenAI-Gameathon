import { isBalancerActor, makeBalancerFront, playBalancerMove } from './balancer-moves.js';

const activityWindow = 5_000;
const frontWindow = 7_000;
const protectWindow = 2_500;
const tempoDecay = 2_500;
const taperAt = 60_000;
const stopAt = 15_000;
const campaignFill = .90;
const humanCaptureWindow = 12_000;
const botRecaptureWindow = 25_000;

export function recordBalancerActivity(player, now, tile, swing = 0, changed = []) {
  const activity = player.activity ??= { recent: [] };
  activity.lastAction = now;
  const tiles = activity.tiles ??= {};
  for (const [key, until] of Object.entries(tiles)) if (until <= now) delete tiles[key];
  for (const tile of changed) tiles[tile] = now + humanCaptureWindow;
  if (!Number.isInteger(tile)) return;
  const decay = Math.exp(-(now - (activity.lastFront ?? now)) / tempoDecay);
  activity.tempo = Math.min(48, 1 + (activity.tempo ?? 0) * decay);
  activity.swing = Math.min(130, swing + (activity.swing ?? 0) * decay);
  activity.lastFront = now;
  activity.recent = [{ tile, at: now, swing }, ...activity.recent.filter(entry => entry.tile !== tile)].slice(0, 4);
}

function humanActivity(people, now) {
  const campuses = [null, null, null];
  for (const team of [1, 2]) campuses[team] = { online: 0, active: 0, tempo: 0, swing: 0, front: null, protected: new Set(), captured: new Set() };
  for (const [id, player] of Object.entries(people)) {
    if (isBalancerActor(id) || now - player.seen >= 30_000) continue;
    const campus = campuses[player.team];
    campus.online++;
    const activity = player.activity;
    if (!activity) continue;
    if (now - activity.lastAction < activityWindow) campus.active++;
    if (now - activity.lastFront < frontWindow) {
      const decay = Math.exp(-(now - activity.lastFront) / tempoDecay) / (tempoDecay / 1000);
      campus.tempo += activity.tempo * decay;
      campus.swing += (activity.swing ?? 0) * decay;
    }
    for (const [tile, until] of Object.entries(activity.tiles ?? {})) {
      if (until > now) campus.protected.add(Number(tile));
    }
    for (const entry of activity.recent) {
      const elapsed = now - entry.at;
      if (elapsed < frontWindow && (!campus.front || entry.at > campus.front.at)) campus.front = entry;
      if (elapsed < protectWindow) campus.protected.add(entry.tile);
      if (entry.swing > 0 && elapsed < humanCaptureWindow) campus.captured.add(entry.tile);
    }
  }
  return campuses;
}

function matchGap(scores) {
  const trailing = scores[1] <= scores[2] ? 1 : 2;
  const total = scores[1] + scores[2];
  return {
    trailing,
    total,
    points: scores[3 - trailing] - scores[trailing]
  };
}

function assistThreshold(gap, continuing) {
  const ratio = continuing ? 0.029 : 0.055;
  return Math.max(continuing ? 1 : 2, Math.ceil(gap.total * ratio));
}

function ambientMoves(humans, duel) {
  if (!humans.online) return 3;
  if (duel && humans.active) return 0;
  return Math.max(0, 2 - humans.online + Number(!humans.active));
}

export function balancePlan(game, now, remaining) {
  const moves = [0, 0, 0];
  const counts = [0, 0, 0];
  if (remaining <= stopAt) return { moves, counts, assist: 0 };
  const humans = humanActivity(game.people, now);
  const duel = humans[1].online === 1 && humans[2].online === 1;
  const gap = matchGap(game.territoryScores());
  const watching = !humans[1].online && !humans[2].online;
  const { counts: territory, land } = game.world;
  const settled = territory[1] + territory[2] >= land * campaignFill;
  const assist = gap.points > assistThreshold(gap, game.director.assist === gap.trailing) ? gap.trailing : 0;
  if (assist) {
    const ally = humans[assist], rival = humans[3 - assist];
    const deficit = gap.points - assistThreshold(gap, true);
    const pace = Math.max(0, rival.swing - ally.swing);
    const tempo = Math.max(0, rival.tempo - ally.tempo);
    moves[assist] = Math.min(watching ? 3 : 25,
      Math.ceil(1 + Math.sqrt(deficit) * .70 + pace * .85 + tempo * .48));
  } else {
    for (const team of [1, 2]) moves[team] = watching ? (settled ? 2 : 1) : ambientMoves(humans[team], duel);
    if (settled && !watching && !duel) {
      for (const team of [1, 2]) {
        if (!humans[team].online) moves[team] = Math.min(moves[team], 1);
      }
    }
  }
  const scale = Math.min(1, (remaining - stopAt) / (taperAt - stopAt));
  for (const team of [1, 2]) {
    moves[team] = Math.floor(moves[team] * scale);
    counts[team] = Number(moves[team] > 0);
  }
  return { moves, counts, assist, humans, duel, watching, settled };
}

export function playBalance(game, now, remaining, random = Math.random) {
  const plan = balancePlan(game, now, remaining);
  const { assist, moves } = plan;
  game.director.assist = assist;
  if (!moves[1] && !moves[2]) return;

  const first = random() < .5 ? 1 : 2;
  const fronts = [null, null, null];
  const protectedTiles = new Set([...plan.humans[1].protected, ...plan.humans[2].protected]);
  const campaign = plan.settled && !assist && !plan.duel;
  if (campaign) {
    for (const team of [1, 2]) {
      for (const tile of plan.humans[team].captured) protectedTiles.add(tile);
    }
  }
  for (let move = 0; move < Math.max(moves[1], moves[2]); move++) {
    for (const team of [first, 3 - first]) {
      if (move >= moves[team]) continue;
      const focus = game.director.focus[team];
      const opponent = game.director.focus[3 - team];
      // A holding objective uses one move. An assault can use the second.
      if (campaign && plan.watching && move > 0 && focus.campaign && !focus.campaign.assault) continue;
      const scores = game.territoryScores();
      const gap = matchGap(scores);
      const stopGap = assistThreshold(gap, true);
      if (assist && (gap.trailing !== team || gap.points <= stopGap)) return;
      if (!assist && team !== gap.trailing && gap.points > assistThreshold(gap, false)) {
        moves[team] = move;
        continue;
      }
      const ambientLimit = Math.floor(gap.total * .085 - (scores[team] - scores[3 - team]));
      const maxSwing = assist ? gap.points - stopGap : Math.max(0, ambientLimit);
      const allyTile = plan.humans[team].front?.tile;
      const rivalTile = plan.humans[3 - team].front?.tile;
      const front = fronts[team] ??= makeBalancerFront(game, team, now);
      const action = playBalancerMove(game, team, now, focus, {
        front, maxSwing, allyTile, rivalTile, protectedTiles, random, watching: plan.watching,
        duel: plan.duel, campaign, recentCaptures: opponent.recentCaptures, allowEconomy: move === 0
      });
      if (!action) moves[team] = move;
      if (action?.type !== 'click') continue;
      if (action.capturedEnemy) {
        fronts[3 - team] = null;
        if (campaign) {
          // Send the opposing bot somewhere else after an immediate capture.
          const recent = (focus.recentCaptures ??= {});
          for (const [tile, until] of Object.entries(recent)) {
            if (until <= now) delete recent[tile];
          }
          recent[action.tile] = now + botRecaptureWindow;
        }
      } else if (fronts[3 - team]?.connected.has(action.tile)) fronts[3 - team].tiles.add(action.tile);
    }
  }
}
