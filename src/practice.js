import { EventGame } from './event.js';
import { eventView } from './event-view.js';

export class GuestPractice {
  constructor(spec, terrain) {
    // Elapsed page time keeps the event rules usable after the hosted match ends.
    this.game = new EventGame(spec, terrain, performance.now());
  }

  update(actions = []) {
    const now = Math.floor(performance.now());
    const game = this.game;
    if (game.people.guest) game.people.guest.seen = now;
    game.tick(now);
    let error = '';
    for (const action of actions) {
      const message = game.act('guest', 'Guest', action, now);
      if (message) error = message;
    }
    const frame = eventView(game, this.started ? undefined : game.save().board, 'guest', now);
    if (this.started) frame.tiles = Array.from(game.world.dirty, tile => [tile, game.world.packed(tile)]);
    this.started = true;
    game.world.dirty.clear();
    return {...frame, practice: true, authenticated: false, error};
  }
}
