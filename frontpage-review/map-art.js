const mapLooks = {
  continental: {
    water: ["#143842", "#25525a"], grid: "#7fafa54d", label: "#b8d3c9",
    land: ["#a4a77c", "#969d73", "#afb08b", "#8d996c"], edge: "#203e3d",
    font: "italic 800 17px Georgia", tile: "paper", guides: "waves"
  },
  field: {
    water: ["#0a1925", "#0b2738"], grid: "#4f99ab38", label: "#88cdd3",
    land: ["#25424c", "#2b4b53", "#2d4e5b", "#284852"], edge: "#0d232f",
    font: "700 12px monospace", tile: "scan", guides: "coordinates"
  },
  varsity: {
    water: ["#222e55", "#394a70"], grid: "#b5bbdf39", label: "#dbd9ef",
    land: ["#a6a8be", "#939bb7", "#a0a4ba", "#8893b2"], edge: "#29314b",
    font: "900 14px system-ui", tile: "stripe", guides: "diagonal"
  },
  "war-room": {
    water: ["#17172e", "#262344"], grid: "#9b87c144", label: "#bcacd5",
    land: ["#494763", "#515071", "#555275", "#5e5475"], edge: "#231d37",
    font: "700 13px system-ui", tile: "glow", guides: "rings"
  },
  pocket: {
    water: ["#382638", "#50384b"], grid: "#b785ad42", label: "#dfbcca",
    land: ["#9c6778", "#8a5d71", "#ac7581", "#956475"], edge: "#482d40",
    font: "800 15px system-ui", tile: "raised", guides: "dots"
  }
};

function drawOcean(context, look, width, height) {
  const water = context.createLinearGradient(0, 0, width, height);
  water.addColorStop(0, look.water[0]);
  water.addColorStop(1, look.water[1]);
  context.fillStyle = water;
  context.fillRect(0, 0, width, height);
  context.textBaseline = "alphabetic";
  context.strokeStyle = look.grid;
  context.fillStyle = look.grid;
  context.lineWidth = 1;
  context.beginPath();
  if (look.guides === "waves") {
    for (let y = 20; y <= height; y += 33) {
      context.moveTo(0, y);
      for (let x = 0; x <= width; x += 6) {
        context.lineTo(x, y + 8 * Math.sin(x / 66 + y / 81) + 4 * Math.sin(x / 26));
      }
    }
  } else if (look.guides === "coordinates") {
    for (let x = 0; x < width; x += 30) {
      context.moveTo(x + .5, 0);
      context.lineTo(x + .5, height);
    }
    for (let y = 0; y < height; y += 30) {
      context.moveTo(0, y + .5);
      context.lineTo(width, y + .5);
    }
    context.font = "9px monospace";
    context.textAlign = "center";
    for (let x = 15; x < width; x += 60) context.fillText(String(Math.floor(x / 30)).padStart(2, "0"), x, height - 9);
  } else if (look.guides === "diagonal") {
    for (let x = 0; x < width + height; x += 17) {
      context.moveTo(x, 0);
      context.lineTo(x - height, height);
    }
  } else if (look.guides === "rings") {
    for (let radius = 100; radius <= width; radius += 68) {
      context.moveTo(width / 2 + radius, height * .38);
      context.arc(width / 2, height * .38, radius, 0, 2 * Math.PI);
    }
    context.moveTo(width / 2, 0);
    context.lineTo(width / 2, height);
    context.moveTo(0, height * .38);
    context.lineTo(width, height * .38);
  } else {
    for (let y = 13; y < height; y += 28) {
      for (let x = 10; x < width; x += 28) context.rect(x, y, 2, 2);
    }
    context.fill();
  }
  context.stroke();

  context.fillStyle = look.label;
  context.font = look.font;
  context.textAlign = "left";
  context.fillText("PACIFIC OCEAN", width * .087, height * .69);
  context.textAlign = "right";
  context.fillText("ATLANTIC OCEAN", width * .925, height * .68);

  // Small north marker, positioned beyond the shoreline.
  const north = width * .94;
  context.textAlign = "center";
  context.font = "700 13px system-ui";
  context.fillText("N", north, 48);
  context.beginPath();
  context.moveTo(north, 56);
  context.lineTo(north - 6, 74);
  context.lineTo(north, 70);
  context.lineTo(north + 6, 74);
  context.closePath();
  context.fill();
}

function paintTile(context, look, color, x, y, size) {
  context.fillStyle = color;
  if (look.tile === "raised") {
    context.fillStyle = look.edge;
    context.beginPath();
    context.roundRect(x + 1.5, y + 3.5, size - 3, size - 4.5, 5);
    context.fill();
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x + 1.5, y + 1, size - 3, size - 5, 5);
    context.fill();
    context.fillStyle = "#ffffff4a";
    context.fillRect(x + 6, y + 2, size - 12, 1.25);
    return;
  }

  context.fillRect(x + .5, y + .5, size - 1, size - 1);
  if (look.tile === "glow") {
    context.fillStyle = "#ffffff20";
    context.fillRect(x + 1, y + 1, size - 2, 1);
    context.fillStyle = "#0000002a";
    context.fillRect(x + 1, y + size - 3, size - 2, 2);
  } else if (look.tile === "scan") {
    context.fillStyle = "#071c2742";
    context.fillRect(x + 1, y + size - 3, size - 2, 2);
  } else if (look.tile === "stripe") {
    context.fillStyle = "#ffffff25";
    context.fillRect(x + 1, y + 1, 2, size - 2);
  }
}

function drawReviewMap(context, world, game, size) {
  const look = mapLooks[document.documentElement.dataset.design];
  drawOcean(context, look, world.width * size, world.height * size);
  const self = game.players.get(world.seat);
  const inks = new Map(world.players.map(player => [player.seat, contrastingInk(player.color)]));
  context.textAlign = "center";
  context.textBaseline = "middle";

  for (const [index, tile] of world.board.entries()) {
    if (!tile) continue;
    const [owner, troops, fort] = tile;
    const x = index % world.width * size;
    const y = Math.floor(index / world.width) * size;
    const player = game.players.get(owner);
    const tone = (Math.imul(index + 1, 1431655765) >>> 20) % look.land.length;
    paintTile(context, look, player?.color ?? look.land[tone], x, y, size);
    if (!player) continue;
    context.fillStyle = inks.get(owner);
    context.font = look.tile === "scan" ? "800 13px monospace" : "800 13px system-ui";
    context.fillText(String(troops), x + size / 2, y + size / 2 + (fort ? 3 : 0));
    if (fort) {
      context.fillRect(x + 10, y + 6, 10, 4);
      for (let tooth = 10; tooth <= 18; tooth += 4) context.fillRect(x + tooth, y + 4, 2, 2);
    }
    if (player.team === self?.team) {
      context.fillRect(x + 5, y + size - 7, owner === world.seat ? size - 10 : 4, 2);
    }
  }

  // Stronger edges mark the coastline and transitions between owners.
  if (look.tile !== "raised") {
    context.lineWidth = 1.6;
    context.strokeStyle = look.edge;
    context.beginPath();
    for (const [index, tile] of world.board.entries()) {
      if (!tile) continue;
      const x = index % world.width * size;
      const y = Math.floor(index / world.width) * size;
      if (!world.board[index - world.width]) {
        context.moveTo(x, y); context.lineTo(x + size, y);
      }
      if (!world.board[index - 1] || x === 0) {
        context.moveTo(x, y); context.lineTo(x, y + size);
      }
      if (world.board[index + world.width]?.[0] !== tile[0]) {
        context.moveTo(x, y + size); context.lineTo(x + size, y + size);
      }
      if (world.board[index + 1]?.[0] !== tile[0] || x + size === world.width * size) {
        context.moveTo(x + size, y); context.lineTo(x + size, y + size);
      }
    }
    context.stroke();
  }
  for (const index of new Set([game.source, game.cursor])) {
    if (index === null || index < 0 || !world.board[index]) continue;
    const x = index % world.width * size;
    const y = Math.floor(index / world.width) * size;
    context.strokeStyle = "#171426";
    context.lineWidth = 3.5;
    context.strokeRect(x + 2, y + 2, size - 4, size - 4);
    context.strokeStyle = index === game.source ? "#ffe28f" : "#ffffff";
    context.lineWidth = 2;
    context.strokeRect(x + 2, y + 2, size - 4, size - 4);
  }
  const hint = updateTutorial(world, game);
  if (hint !== null) {
    const x = hint % world.width * size;
    const y = Math.floor(hint / world.width) * size;
    context.strokeStyle = "#181926";
    context.lineWidth = 5;
    context.strokeRect(x + 3, y + 3, size - 6, size - 6);
    context.strokeStyle = "#ffe28f";
    context.lineWidth = 2.5;
    context.setLineDash([4, 3]);
    context.strokeRect(x + 3, y + 3, size - 6, size - 6);
    context.setLineDash([]);
  }

}
