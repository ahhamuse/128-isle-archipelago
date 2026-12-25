// hud.js — parchment interface: quest tracker, compass, minimap, the full
// chart of 128 islands, banners, title and help screens.

import { WORLD_SIZE, BEACON_COUNT, BIOMES } from './world.js';
import { objectiveDistance } from './state.js';
import { clamp } from './rng.js';

const INK = '#2c2118';
const PAPER = 'rgba(246,236,210,0.94)';
const PAPER_EDGE = '#a87c4f';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.fillStyle = 'rgba(30,22,14,0.35)';
  ctx.beginPath(); ctx.roundRect(x + 3, y + 4, w, h, r); ctx.fill();
  ctx.fillStyle = PAPER;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = PAPER_EDGE;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.stroke();
  ctx.strokeStyle = 'rgba(168,124,79,0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, w - 8, h - 8, r - 3); ctx.stroke();
}

function heart(ctx, x, y, filled) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = filled ? '#d64550' : 'rgba(120,100,84,0.4)';
  ctx.beginPath();
  ctx.moveTo(0, 7);
  ctx.bezierCurveTo(-11, -2, -8, -11, -3.4, -11);
  ctx.bezierCurveTo(-1, -11, 0, -8.6, 0, -7);
  ctx.bezierCurveTo(0, -8.6, 1, -11, 3.4, -11);
  ctx.bezierCurveTo(8, -11, 11, -2, 0, 7);
  ctx.fill();
  if (filled) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.arc(-3.6, -6.4, 2.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function shardIcon(ctx, x, y, s = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#f4b942';
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(6.4, 0); ctx.lineTo(0, 11); ctx.lineTo(-6.4, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(3.2, 0); ctx.lineTo(0, 5); ctx.lineTo(-3.2, 0);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function beaconIcon(ctx, x, y, lit, s = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = lit ? '#c6503c' : '#9a8f7d';
  ctx.beginPath(); ctx.moveTo(-5, 10); ctx.lineTo(-3, -8); ctx.lineTo(3, -8); ctx.lineTo(5, 10); ctx.closePath(); ctx.fill();
  ctx.fillStyle = lit ? '#ffd166' : '#cbbfa8';
  ctx.fillRect(-3.4, -14, 6.8, 6.8);
  if (lit) {
    ctx.fillStyle = 'rgba(255,209,102,0.4)';
    ctx.beginPath(); ctx.arc(0, -10.6, 9, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export function drawHud(r, state) {
  const { ctx, W } = r;
  const p = state.player;

  // Top-left: hearts, stamina, shards, beacons.
  panel(ctx, 16, 14, 252, 86);
  for (let i = 0; i < p.maxHearts; i++) heart(ctx, 42 + i * 30, 42, i < p.hearts);
  ctx.fillStyle = 'rgba(90,70,50,0.35)';
  ctx.beginPath(); ctx.roundRect(30, 60, 150, 10, 5); ctx.fill();
  ctx.fillStyle = p.stamina > 0.25 ? '#57a05a' : '#d64550';
  ctx.beginPath(); ctx.roundRect(30, 60, 150 * clamp(p.stamina, 0, 1), 10, 5); ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = '700 12px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(state.boat.aboard ? 'SAILING' : p.swimming ? 'SWIMMING' : 'STAMINA', 30, 84);
  shardIcon(ctx, 212, 40, 1.05);
  ctx.font = '700 21px Georgia, serif';
  ctx.fillText(String(state.shards), 226, 48);
  beaconIcon(ctx, 212, 74, state.beaconsLit > 0);
  ctx.fillText(state.beaconsLit + '/' + BEACON_COUNT, 226, 82);

  // Top-centre: compass strip with the objective marker.
  drawCompass(r, state);

  // Top-right: minimap.
  drawMinimap(r, state, W - 216, 14, 200, 150);

  // Bottom-left: quest tracker.
  const obj = state.objective;
  if (obj) {
    panel(ctx, 16, 800 - 118, 430, 102);
    ctx.fillStyle = '#8a5a2b';
    ctx.font = '700 13px Georgia, serif';
    ctx.fillText(obj.kind === 'cargo' ? '⚓ CARGO RUN' : obj.kind === 'beacon' ? '✦ THE BEACON ROAD' : '⌂ HOMEWARD', 34, 800 - 90);
    ctx.fillStyle = INK;
    ctx.font = '700 20px Georgia, serif';
    ctx.fillText(obj.label, 34, 800 - 64);
    ctx.font = 'italic 15px Georgia, serif';
    ctx.fillStyle = '#5d4a34';
    ctx.fillText(obj.detail, 34, 800 - 42);
    ctx.font = '700 15px Georgia, serif';
    ctx.fillStyle = '#2e7d8f';
    ctx.fillText('➤ ' + objectiveDistance(state) + ' paces · follow the gold route dots', 34, 800 - 20);
  }

  // Bottom-right: chart progress and controls hint.
  panel(ctx, W - 316, 800 - 92, 300, 76);
  ctx.fillStyle = INK;
  ctx.font = '700 16px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('Charted ' + state.charted.size + ' / 128 islands', W - 296, 800 - 62);
  ctx.font = '14px Georgia, serif';
  ctx.fillStyle = '#5d4a34';
  ctx.fillText('Relics ' + state.relicsFound + '/24 · Landmarks ' + state.landmarksSeen, W - 296, 800 - 40);
  ctx.fillText('WASD move · E interact · Space swing · M chart', W - 296, 800 - 20);

  // Context prompt, centred low.
  if (state.prompt) {
    ctx.font = '700 18px Georgia, serif';
    const w = ctx.measureText(state.prompt).width + 44;
    panel(ctx, (W - w) / 2, 800 - 168, w, 42, 21);
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.fillText(state.prompt, W / 2, 800 - 141);
    ctx.textAlign = 'left';
  }

  // Island banner.
  if (state.banner) {
    const t = state.banner.t;
    const alpha = clamp(Math.min(t / 0.4, (3.6 - t) / 0.6), 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.font = '700 44px Georgia, serif';
    ctx.fillStyle = 'rgba(20,34,44,0.65)';
    ctx.fillText(state.banner.title, W / 2 + 2, 196);
    ctx.fillStyle = '#fdf6e0';
    ctx.fillText(state.banner.title, W / 2, 194);
    ctx.font = 'italic 19px Georgia, serif';
    ctx.fillStyle = 'rgba(20,34,44,0.65)';
    ctx.fillText(state.banner.sub, W / 2 + 1.4, 226);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(state.banner.sub, W / 2, 225);
    ctx.restore();
    ctx.textAlign = 'left';
  }

  // Toast.
  if (state.toast) {
    const t = state.toast.t;
    const alpha = clamp(Math.min(t / 0.3, (4.2 - t) / 0.6), 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '700 17px Georgia, serif';
    const w = ctx.measureText(state.toast.text).width + 48;
    panel(ctx, (W - w) / 2, 196, w, 44, 22);
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.fillText(state.toast.text, W / 2, 224);
    ctx.restore();
    ctx.textAlign = 'left';
  }
}

function drawCompass(r, state) {
  const { ctx, W } = r;
  const cx = W / 2, y = 40, half = 190;
  panel(ctx, cx - half - 14, 14, half * 2 + 28, 52, 26);
  const p = state.boat.aboard ? state.boat : state.player;
  const facing = state.boat.aboard ? state.boat.angle : state.player.facing;
  const points = [['N', -Math.PI / 2], ['NE', -Math.PI / 4], ['E', 0], ['SE', Math.PI / 4],
    ['S', Math.PI / 2], ['SW', Math.PI * 0.75], ['W', Math.PI], ['NW', -Math.PI * 0.75]];
  ctx.textAlign = 'center';
  for (const [label, angle] of points) {
    let d = angle - facing;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) > 1.25) continue;
    const x = cx + (d / 1.25) * half;
    ctx.fillStyle = label === 'N' ? '#c6503c' : '#5d4a34';
    ctx.font = label.length === 1 ? '700 19px Georgia, serif' : '700 13px Georgia, serif';
    ctx.fillText(label, x, y + 2);
    ctx.fillRect(x - 1, y + 8, 2, 7);
  }
  if (state.objective) {
    let d = Math.atan2(state.objective.y - p.y, state.objective.x - p.x) - facing;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const x = cx + clamp(d / 1.25, -1, 1) * half;
    ctx.fillStyle = '#e8a33d';
    ctx.beginPath();
    ctx.moveTo(x, y - 16); ctx.lineTo(x + 8, y - 2); ctx.lineTo(x, y + 10); ctx.lineTo(x - 8, y - 2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.arc(x, y - 3, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(cx, 20); ctx.lineTo(cx + 6, 30); ctx.lineTo(cx - 6, 30);
  ctx.closePath(); ctx.fill();
  ctx.textAlign = 'left';
}

// Shared island-shape drawing for minimap and full chart.
function drawIslandsOnChart(ctx, state, mapX, mapY, mapW, mapH, detailed) {
  const sx = (x) => mapX + (x / WORLD_SIZE) * mapW;
  const sy = (y) => mapY + (y / WORLD_SIZE) * mapH;
  const scale = mapW / WORLD_SIZE;
  for (const isle of state.world.islands) {
    const charted = state.charted.has(isle.id);
    ctx.save();
    ctx.translate(sx(isle.x), sy(isle.y));
    ctx.rotate(isle.rot);
    ctx.scale(1, isle.squash);
    const r = Math.max(2.2, isle.radius * scale * 0.8);
    if (charted) {
      const biome = BIOMES[isle.biome];
      ctx.fillStyle = '#e8d5a0';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = biome.mid;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = biome.high;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(246,236,210,0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(246,236,210,0.20)';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(246,236,210,0.4)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
    if (detailed && charted && isle.radius > 228) {
      ctx.fillStyle = '#fdf6e0';
      ctx.font = 'italic 12px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(isle.name, sx(isle.x), sy(isle.y) + isle.radius * scale + 13);
    }
  }
  ctx.textAlign = 'left';
  return { sx, sy, scale };
}

function drawRouteOnChart(ctx, state, sx, sy) {
  if (!state.objective) return;
  const p = state.boat.aboard ? state.boat : state.player;
  ctx.strokeStyle = 'rgba(255,209,102,0.95)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([7, 6]);
  ctx.lineDashOffset = -state.time * 26;
  ctx.beginPath();
  ctx.moveTo(sx(p.x), sy(p.y));
  // A gentle sailing curve through the midpoint, bowed away from land.
  const mx = (p.x + state.objective.x) / 2, my = (p.y + state.objective.y) / 2;
  const bow = Math.min(420, Math.hypot(state.objective.x - p.x, state.objective.y - p.y) * 0.16);
  const ang = Math.atan2(state.objective.y - p.y, state.objective.x - p.x) + Math.PI / 2;
  ctx.quadraticCurveTo(sx(mx + Math.cos(ang) * bow), sy(my + Math.sin(ang) * bow),
    sx(state.objective.x), sy(state.objective.y));
  ctx.stroke();
  ctx.setLineDash([]);
  // Objective star.
  const ox = sx(state.objective.x), oy = sy(state.objective.y);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const rr = i % 2 ? 5 : 11;
    const px = ox + Math.cos(a) * rr, py = oy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 1.4; ctx.stroke();
}

function drawPlayerArrow(ctx, state, sx, sy) {
  const p = state.boat.aboard ? state.boat : state.player;
  const facing = state.boat.aboard ? state.boat.angle : state.player.facing;
  ctx.save();
  ctx.translate(sx(p.x), sy(p.y));
  ctx.rotate(facing);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#2c2118';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(11, 0); ctx.lineTo(-7, 6.4); ctx.lineTo(-3.6, 0); ctx.lineTo(-7, -6.4);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawMinimap(r, state, x, y, w, h) {
  const { ctx } = r;
  panel(ctx, x - 6, y - 6, w + 12, h + 34);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.clip();
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, '#2a7d9e');
  grad.addColorStop(1, '#17597e');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  const { sx, sy } = drawIslandsOnChart(ctx, state, x, y, w, h, false);
  for (const beacon of state.world.beacons) beaconIcon(ctx, sx(beacon.x), sy(beacon.y), beacon.lit, 0.62);
  drawRouteOnChart(ctx, state, sx, sy);
  drawPlayerArrow(ctx, state, sx, sy);
  ctx.restore();
  ctx.fillStyle = INK;
  ctx.font = '700 13px Georgia, serif';
  ctx.textAlign = 'center';
  const isle = state.world.islandAt(state.player.x, state.player.y) ||
    state.world.nearestIsland(state.player.x, state.player.y);
  ctx.fillText((state.boat.aboard ? 'At sea · off ' : '') + (isle ? isle.name : 'Open Sea') + '  ·  M chart', x + w / 2, y + h + 21);
  ctx.textAlign = 'left';
}

export function drawFullMap(r, state) {
  const { ctx, W, H } = r;
  ctx.fillStyle = 'rgba(8,24,38,0.72)';
  ctx.fillRect(0, 0, W, H);
  const mapW = 700, mapH = 700;
  const mapX = (W - mapW) / 2 - 130, mapY = (H - mapH) / 2;
  panel(ctx, mapX - 18, mapY - 18, mapW + 36, mapH + 36, 16);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(mapX, mapY, mapW, mapH, 10); ctx.clip();
  const grad = ctx.createLinearGradient(mapX, mapY, mapX, mapY + mapH);
  grad.addColorStop(0, '#2a7d9e');
  grad.addColorStop(0.55, '#1d6a8f');
  grad.addColorStop(1, '#144a6e');
  ctx.fillStyle = grad;
  ctx.fillRect(mapX, mapY, mapW, mapH);
  // Graticule.
  ctx.strokeStyle = 'rgba(246,236,210,0.16)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    ctx.beginPath(); ctx.moveTo(mapX + (mapW / 8) * i, mapY); ctx.lineTo(mapX + (mapW / 8) * i, mapY + mapH); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mapX, mapY + (mapH / 8) * i); ctx.lineTo(mapX + mapW, mapY + (mapH / 8) * i); ctx.stroke();
  }
  const { sx, sy } = drawIslandsOnChart(ctx, state, mapX, mapY, mapW, mapH, true);
  for (const town of state.world.towns) {
    if (!state.charted.has(town.islandId)) continue;
    ctx.fillStyle = '#fdf6e0';
    ctx.beginPath(); ctx.arc(sx(town.x), sy(town.y), 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.font = '700 12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fdf6e0';
    ctx.fillText('⚓ ' + town.name, sx(town.x), sy(town.y) - 9);
  }
  ctx.textAlign = 'left';
  for (const beacon of state.world.beacons) beaconIcon(ctx, sx(beacon.x), sy(beacon.y), beacon.lit);
  drawRouteOnChart(ctx, state, sx, sy);
  drawPlayerArrow(ctx, state, sx, sy);
  // Compass rose.
  ctx.save();
  ctx.translate(mapX + mapW - 62, mapY + 66);
  ctx.strokeStyle = 'rgba(246,236,210,0.8)';
  ctx.fillStyle = 'rgba(246,236,210,0.9)';
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate(i * Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(0, i % 2 ? -26 : -40); ctx.lineTo(5, 0); ctx.lineTo(-5, 0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.font = '700 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -48);
  ctx.restore();
  ctx.restore();

  // Side ledger.
  const lx = mapX + mapW + 44;
  panel(ctx, lx, mapY - 18, 318, mapH + 36, 16);
  ctx.fillStyle = INK;
  ctx.font = '700 27px Georgia, serif';
  ctx.fillText('The Chart', lx + 26, mapY + 34);
  ctx.font = 'italic 15px Georgia, serif';
  ctx.fillStyle = '#5d4a34';
  ctx.fillText('128 islands · 12 beacons · one small boat', lx + 26, mapY + 60);
  const rows = [
    ['Islands charted', state.charted.size + ' / 128'],
    ['Beacons lit', state.beaconsLit + ' / ' + BEACON_COUNT],
    ['Star shards', String(state.shards)],
    ['Relics found', state.relicsFound + ' / 24'],
    ['Landmarks seen', String(state.landmarksSeen)],
    ['Cargo runs', String(state.cargoRuns)],
    ['Sprites bonked', String(state.spritesBonked)],
  ];
  ctx.font = '17px Georgia, serif';
  rows.forEach(([label, value], i) => {
    const yy = mapY + 112 + i * 40;
    ctx.fillStyle = '#5d4a34';
    ctx.fillText(label, lx + 26, yy);
    ctx.fillStyle = INK;
    ctx.font = '700 17px Georgia, serif';
    ctx.textAlign = 'right';
    ctx.fillText(value, lx + 292, yy);
    ctx.textAlign = 'left';
    ctx.font = '17px Georgia, serif';
    ctx.strokeStyle = 'rgba(168,124,79,0.4)';
    ctx.beginPath(); ctx.moveTo(lx + 26, yy + 11); ctx.lineTo(lx + 292, yy + 11); ctx.stroke();
  });
  if (state.objective) {
    ctx.fillStyle = '#8a5a2b';
    ctx.font = '700 13px Georgia, serif';
    ctx.fillText('CURRENT ROUTE', lx + 26, mapY + 428);
    ctx.fillStyle = INK;
    ctx.font = '700 18px Georgia, serif';
    wrapText(ctx, state.objective.label, lx + 26, mapY + 456, 268, 24);
    ctx.font = 'italic 15px Georgia, serif';
    ctx.fillStyle = '#5d4a34';
    wrapText(ctx, state.objective.detail + ' · ' + objectiveDistance(state) + ' paces', lx + 26, mapY + 516, 268, 21);
  }
  ctx.font = '15px Georgia, serif';
  ctx.fillStyle = '#5d4a34';
  wrapText(ctx, 'Dashed isles are uncharted. Sail close or step ashore to chart them. Gold stars mark your route.', lx + 26, mapY + 596, 268, 21);
  ctx.font = '700 15px Georgia, serif';
  ctx.fillStyle = INK;
  ctx.fillText('M or Esc — back to the sea', lx + 26, mapY + mapH - 6);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

export function drawTitle(r, state) {
  const { ctx, W, H } = r;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(10,34,54,0.30)');
  grad.addColorStop(0.55, 'rgba(10,34,54,0.08)');
  grad.addColorStop(1, 'rgba(8,24,38,0.62)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '700 76px Georgia, serif';
  ctx.fillStyle = 'rgba(20,34,44,0.7)';
  ctx.fillText('128-Isle Archipelago', W / 2 + 3, 168);
  ctx.fillStyle = '#fdf6e0';
  ctx.fillText('128-Isle Archipelago', W / 2, 165);
  ctx.font = 'italic 25px Georgia, serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText('Chart 128 islands. Sail, climb and light all 12 great beacons.', W / 2, 212);

  panel(ctx, W / 2 - 330, 448, 660, 252, 16);
  ctx.fillStyle = INK;
  ctx.font = '700 21px Georgia, serif';
  ctx.fillText('Wren the Chartkeeper, the beacons have gone dark.', W / 2, 492);
  ctx.font = '17px Georgia, serif';
  ctx.fillStyle = '#5d4a34';
  const lines = [
    'Walk, swim and sail a living archipelago of towns, ruins,',
    'windmills and thorn sprites. Open chests and run cargo for',
    'star shards — each beacon takes one to light.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, 526 + i * 26));
  ctx.font = '700 17px Georgia, serif';
  ctx.fillStyle = INK;
  ctx.fillText('WASD / arrows — move & sail      Shift — sprint', W / 2, 626);
  ctx.fillText('E — interact      Space / click — swing      M — chart', W / 2, 654);
  const pulse = 0.72 + Math.sin(state.time * 3.2) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.font = '700 26px Georgia, serif';
  ctx.fillStyle = '#c6503c';
  ctx.fillText('Press Enter or click to set sail', W / 2, 752);
  ctx.restore();
  ctx.textAlign = 'left';
}

export function drawHelp(r, state) {
  const { ctx, W, H } = r;
  ctx.fillStyle = 'rgba(8,24,38,0.72)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 360, 92, 720, 616, 16);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '700 36px Georgia, serif';
  ctx.fillText('The Chartkeeper’s Handbook', W / 2, 158);
  ctx.textAlign = 'left';
  const rows = [
    ['Move / sail', 'WASD or arrow keys. Your boat turns with A/D and gathers way with W.'],
    ['Sprint & swim', 'Hold Shift on land. Deep water is slow — the boat is faster.'],
    ['Interact (E)', 'Board or leave the boat at a dock, light beacons, open chests, take cargo.'],
    ['Swing (Space)', 'Bonk thorn sprites before they bonk you. They drop star shards.'],
    ['Chart (M)', 'The full map: charted isles, harbours, beacons and your gold route.'],
    ['Star shards', 'Chests, sprites, relics and cargo runs. One shard lights one beacon.'],
    ['Cargo', 'Ask at any harbour (E by the dock), sail the crate to its port.'],
    ['Day & night', 'Beacons throw rotating beams after dusk. Towns light their windows.'],
  ];
  rows.forEach(([label, text], i) => {
    const y = 214 + i * 56;
    ctx.font = '700 18px Georgia, serif';
    ctx.fillStyle = '#8a5a2b';
    ctx.fillText(label, W / 2 - 318, y);
    ctx.font = '16.5px Georgia, serif';
    ctx.fillStyle = INK;
    wrapText(ctx, text, W / 2 - 138, y, 452, 21);
  });
  ctx.textAlign = 'center';
  ctx.font = '700 17px Georgia, serif';
  ctx.fillStyle = INK;
  ctx.fillText('H or Esc — back to the voyage · N — sound on/off', W / 2, 676);
  ctx.textAlign = 'left';
  void state;
}

export function drawWon(r, state) {
  const { ctx, W, H } = r;
  ctx.fillStyle = 'rgba(8,24,38,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 360, 196, 720, 408, 18);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c6503c';
  ctx.font = '700 52px Georgia, serif';
  ctx.fillText('Every Beacon Burns', W / 2, 282);
  ctx.fillStyle = INK;
  ctx.font = 'italic 21px Georgia, serif';
  ctx.fillText('Twelve beams turn over a charted sea. The archipelago is yours, Wren.', W / 2, 328);
  ctx.font = '19px Georgia, serif';
  const mins = Math.floor(state.time / 60);
  const secs = Math.floor(state.time % 60);
  const lines = [
    'Islands charted  ' + state.charted.size + ' / 128      Relics  ' + state.relicsFound + ' / 24',
    'Cargo runs  ' + state.cargoRuns + '      Sprites bonked  ' + state.spritesBonked,
    'Voyage time  ' + mins + ':' + String(secs).padStart(2, '0'),
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, 388 + i * 36));
  ctx.font = '700 20px Georgia, serif';
  ctx.fillStyle = '#2e7d8f';
  ctx.fillText('Enter — keep exploring      R — a new sea (new seed)', W / 2, 540);
  ctx.textAlign = 'left';
}
