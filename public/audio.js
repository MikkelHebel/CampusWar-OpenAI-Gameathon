import { setupEffects } from './effects.js';
import { setupMusic } from './music.js';

let musicButton, effectsButton, selectScene;

// The lobby swaps the body in place for fullscreen play. Move the same controls
// so the audio context, current track, and click listener survive that swap.
export function mountAudio(container) {
  if (!musicButton) {
    musicButton = document.createElement('button');
    musicButton.type = 'button';
    musicButton.className = 'sfx-toggle';
    musicButton.textContent = 'Music off';
    musicButton.setAttribute('aria-label', 'Music');
    musicButton.setAttribute('aria-pressed', 'false');
    selectScene = setupMusic(musicButton);

    effectsButton = document.createElement('button');
    effectsButton.type = 'button';
    effectsButton.className = 'sfx-toggle';
    effectsButton.setAttribute('aria-label', 'Sound effects');
    setupEffects(effectsButton);
  }
  container.append(musicButton, effectsButton);
  return selectScene;
}
