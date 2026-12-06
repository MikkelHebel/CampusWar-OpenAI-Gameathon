const outline = [[8,3],[24,3],[30,9],[30,24],[24,30],[8,30],[2,24],[2,9]];
const face = [[9,5],[23,5],[28,10],[28,23],[23,28],[9,28],[4,23],[4,10]];
const crate = [[8,12],[16,8],[24,12],[24,22],[16,25],[8,22]];
const fullCircle = Math.PI * 2;

export function depotRefillProgress({ started, ready }, now) {
  if (now >= ready) return 1;
  return Math.max(0, (now - started) / (ready - started));
}

function polygon(ctx, points, color) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

export function drawDepotStamp(ctx, x, y, size, depot, now) {
  const progress = depotRefillProgress(depot, now);
  const ready = progress === 1;
  ctx.save();
  ctx.translate(x, y);
  if (!ready) {
    const radius = size * .57;
    ctx.lineWidth = Math.max(1.5, size * .13);
    ctx.strokeStyle = '#263e31';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, fullCircle);
    ctx.stroke();
    if (progress > 0) {
      const top = -Math.PI / 2;
      ctx.strokeStyle = '#ffe28a';
      ctx.beginPath();
      ctx.arc(0, 0, radius, top, top + fullCircle * progress);
      ctx.stroke();
    }
  }
  ctx.scale(size / 32, size / 32);
  ctx.translate(-16, -16);
  polygon(ctx, outline, '#263a2c');
  polygon(ctx, face, ready ? '#e4b756' : '#818b69');
  polygon(ctx, crate, '#263a2c');
  ctx.beginPath();
  ctx.moveTo(8, 12);
  ctx.lineTo(16, 16);
  ctx.lineTo(24, 12);
  ctx.moveTo(16, 16);
  ctx.lineTo(16, 24);
  ctx.strokeStyle = ready ? '#f6deb0' : '#d0d4af';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}
