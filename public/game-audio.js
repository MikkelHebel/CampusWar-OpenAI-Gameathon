// A peer update or replayed acknowledgement must never replay a local move.
export function matchEffects(play) {
  const confirmed = new WeakSet();
  return async (cues, actions, unlocked) => {
    if (!Array.isArray(cues) || cues.length !== actions.length) return;
    const effects = [];
    for (const [index, action] of actions.entries()) {
      if (confirmed.has(action)) continue;
      confirmed.add(action);
      if (cues[index]) effects.push(cues[index]);
    }
    if (!effects.length) return;
    await unlocked;
    play(effects);
  };
}
