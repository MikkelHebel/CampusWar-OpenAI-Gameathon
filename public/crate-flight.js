import {drawDepotStamp} from './depot-stamp.js';

export function flyCrateToSupply(atlas, tile, supply) {
  if (document.hidden || supply.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const map = atlas.canvas.getBoundingClientRect();
  const target = supply.getBoundingClientRect();
  if (!target.width || !target.height || !atlas.cellX || !atlas.cellY) return;
  const { width } = atlas.spec;
  const x = atlas.left + (tile % width + .5) * atlas.cellX;
  const y = atlas.top + (Math.floor(tile / width) + .5) * atlas.cellY;
  if (x < 0 || y < 0 || x > map.width || y > map.height) return;

  const startX = map.left + x;
  const startY = map.top + y;
  const dx = target.left + target.width / 2 - startX;
  const dy = target.top + target.height / 2 - startY;
  const lift = Math.min(66, startY * .35, (startY + dy) * .65);
  const icon = document.createElement('canvas');
  icon.className = 'supply-flight';
  icon.width = icon.height = 64;
  icon.setAttribute('aria-hidden', 'true');
  const ctx = icon.getContext('2d');
  if (!ctx) return;
  drawDepotStamp(ctx,32,32,58,{started:0,ready:0},0);
  Object.assign(icon.style, {
    position: 'fixed', left: startX - 16 + 'px', top: startY - 16 + 'px',
    width: '32px', height: '32px', pointerEvents: 'none', zIndex: '8',
    filter: 'drop-shadow(0 3px 3px #172d2899)'
  });
  document.body.append(icon);

  const pose = (progress, rise, scale, rotation) =>
    `translate(${dx * progress}px, ${dy * progress - rise}px) scale(${scale}) rotate(${rotation}deg)`;
  const flight = icon.animate([
    { transform: pose(0, 0, .35, -12), offset: 0 },
    { transform: pose(.20, lift * .8, .95, -18), offset: .23 },
    { transform: pose(.48, lift, 1.42, 9), offset: .48 },
    { transform: pose(.83, lift * .42, .8, -6), offset: .77 },
    { transform: pose(1, 0, .18, 0), opacity: 0, offset: 1 }
  ], { duration: 660, easing: 'cubic-bezier(.31,.13,.49,1)' });
  flight.oncancel = () => icon.remove();
  flight.onfinish = () => {
    icon.remove();
    supply.animate([{ scale: '1' }, { scale: '1.10' }, { scale: '1' }], { duration: 230 });
  };
}
