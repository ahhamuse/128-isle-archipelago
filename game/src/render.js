// render.js — draws the sea and everything on it: cached terrain chunks with
// slope shading, decor, towns, landmarks, beacons, the boat, Wren, sprites,
// birds, route dots, particles and the day/night light.

import { BIOMES, WORLD_SIZE } from './world.js';
import { clamp, lerp, dist } from './rng.js';

const CHUNK = 325;
const chunkCache = new Map();

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function mix(a, b, t) {
  const ca = hexRgb(a), cb = hexRgb(b);
  return `rgb(${Math.round(lerp(ca[0], cb[0], t))},${Math.round(lerp(ca[1], cb[1], t))},${Math.round(lerp(ca[2], cb[2], t))})`;
}
function shade(colour, f) {
  const m = colour.match(/\d+/g).map(Number);
  return `rgb(${clamp(Math.round(m[0] * f), 0, 255)},${clamp(Math.round(m[1] * f), 0, 255)},${clamp(Math.round(m[2] * f), 0, 255)})`;
}

export function terrainColour(world, x, y, h) {
  if (h <= 0) {
    const depth = clamp(-h / 0.62, 0, 1);
    let c = depth < 0.35 ? mix('#8fd8d2', '#3d9db8', depth / 0.35) : mix('#3d9db8', '#17597e', (depth - 0.35) / 0.65);
    if (h > -0.035) c = mix(c, '#eaf7ec', 0.55); // foam fringe
    return c;
  }
  const isle = world.islandAt(x, y) || world.nearestIsland(x, y);
  const biome = BIOMES[isle ? isle.biome : 'meadow'];
  if (h < 0.045) return mix('#f0dfae', biome.low, h / 0.045); // sand into grass
  if (h < 0.34) return mix(biome.low, biome.mid, (h - 0.045) / 0.3);
  if (h < 0.72) return mix(biome.mid, biome.high, (h - 0.34) / 0.38);
  return mix(biome.high, biome.peak, clamp((h - 0.72) / 0.4, 0, 1));
}

function renderChunk(world, cx, cy) {
  const key = cx + ',' + cy;
  const hit = chunkCache.get(key);
  if (hit) return hit;
  const cell = 5;
  const n = CHUNK / cell;
  const canvas = document.createElement('canvas');
  canvas.width = n * 2;
  canvas.height = n * 2;
  const g = canvas.getContext('2d');
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = cx * CHUNK + i * cell + cell / 2;
      const y = cy * CHUNK + j * cell + cell / 2;
      const h = world.heightAt(x, y);
      let colour = terrainColour(world, x, y, h);
      if (h > 0) {
        const slope = (world.heightAt(x + 9, y) - world.heightAt(x - 9, y)) +
          (world.heightAt(x, y + 9) - world.heightAt(x, y - 9)) * 0.6;
        colour = shade(colour.startsWith('#') ? mix(colour, colour, 0) : colour, clamp(1 - slope * 1.15, 0.72, 1.22));
      } else {
        const sparkle = Math.sin(x * 0.11 + y * 0.07) * Math.sin(x * 0.031 - y * 0.09);
        if (sparkle > 0.94) colour = shade(colour, 1.1);
      }
      g.fillStyle = colour;
      g.fillRect(i * 2, j * 2, 2.4, 2.4);
    }
  }
  if (chunkCache.size > 220) chunkCache.clear();
  chunkCache.set(key, canvas);
  return canvas;
}

export function makeRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;

  function view(state) {
    const zoom = state.camera.zoom;
    return {
      zoom,
      left: state.camera.x - W / 2 / zoom,
      top: state.camera.y - H / 2 / zoom,
      right: state.camera.x + W / 2 / zoom,
      bottom: state.camera.y + H / 2 / zoom,
      sx: (x) => (x - state.camera.x) * zoom + W / 2,
      sy: (y) => (y - state.camera.y) * zoom + H / 2,
    };
  }

  function drawTerrain(state, v) {
    ctx.fillStyle = '#17597e';
    ctx.fillRect(0, 0, W, H);
    const x0 = Math.floor(v.left / CHUNK), x1 = Math.floor(v.right / CHUNK);
    const y0 = Math.floor(v.top / CHUNK), y1 = Math.floor(v.bottom / CHUNK);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        if (cx < 0 || cy < 0 || cx * CHUNK > WORLD_SIZE || cy * CHUNK > WORLD_SIZE) continue;
        const img = renderChunk(state.world, cx, cy);
        ctx.drawImage(img, v.sx(cx * CHUNK) - 1, v.sy(cy * CHUNK) - 1, CHUNK * v.zoom + 2, CHUNK * v.zoom + 2);
      }
    }
    // Animated wave glints on open water.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.6;
    const t = state.time;
    for (let i = 0; i < 46; i++) {
      const wx = v.left + ((i * 173.3 + Math.floor(t * 0.4) * 61) % Math.max(1, v.right - v.left));
      const wy = v.top + ((i * 271.7) % Math.max(1, v.bottom - v.top));
      if (state.world.heightAt(wx, wy) > -0.04) continue;
      const px = v.sx(wx), py = v.sy(wy) + Math.sin(t * 1.6 + i) * 2;
      ctx.beginPath();
      ctx.arc(px, py, 7 + (i % 4) * 2.4, Math.PI * 1.12, Math.PI * 1.72);
      ctx.stroke();
    }
  }

  function shadow(x, y, rx, ry) {
    ctx.fillStyle = 'rgba(20,40,30,0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawDecorItem(d, x, y, t) {
    const s = d.s;
    const biome = BIOMES[d.biome] || BIOMES.meadow;
    if (d.kind === 'tuft') {
      ctx.strokeStyle = shade(mix(biome.mid, biome.low, 0.4), 0.92);
      ctx.lineWidth = 1.6;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(x + i * 3 * s, y);
        ctx.quadraticCurveTo(x + i * 4 * s, y - 7 * s, x + i * 6 * s + Math.sin(t * 2 + d.seed * 9) * 1.4, y - 11 * s);
        ctx.stroke();
      }
      return;
    }
    if (d.kind === 'flower') {
      const colours = ['#f28bb4', '#ffd166', '#ffffff', '#c39bff'];
      for (let i = 0; i < 5; i++) {
        const fx = x + Math.sin(d.seed * 40 + i * 2.4) * 8 * s;
        const fy = y + Math.cos(d.seed * 31 + i * 1.9) * 5 * s;
        ctx.fillStyle = colours[(i + Math.floor(d.seed * 9)) % colours.length];
        ctx.beginPath(); ctx.arc(fx, fy, 2.4 * s, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff3b0';
        ctx.beginPath(); ctx.arc(fx, fy, 1 * s, 0, Math.PI * 2); ctx.fill();
      }
      return;
    }
    shadow(x, y + 2, 11 * s, 4 * s);
    if (d.kind === 'rock') {
      ctx.fillStyle = '#8b93a0';
      ctx.beginPath();
      ctx.moveTo(x - 11 * s, y); ctx.lineTo(x - 6 * s, y - 12 * s); ctx.lineTo(x + 3 * s, y - 16 * s);
      ctx.lineTo(x + 11 * s, y - 6 * s); ctx.lineTo(x + 10 * s, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#aab3bf';
      ctx.beginPath();
      ctx.moveTo(x - 6 * s, y - 12 * s); ctx.lineTo(x + 3 * s, y - 16 * s); ctx.lineTo(x + 5 * s, y - 5 * s);
      ctx.lineTo(x - 2 * s, y - 4 * s); ctx.closePath(); ctx.fill();
      return;
    }
    if (d.kind === 'cactus') {
      ctx.fillStyle = '#4e8f5a';
      ctx.beginPath(); ctx.roundRect(x - 4 * s, y - 30 * s, 8 * s, 30 * s, 4 * s); ctx.fill();
      ctx.beginPath(); ctx.roundRect(x - 13 * s, y - 22 * s, 6 * s, 14 * s, 3 * s); ctx.fill();
      ctx.beginPath(); ctx.roundRect(x + 7 * s, y - 26 * s, 6 * s, 16 * s, 3 * s); ctx.fill();
      ctx.fillStyle = '#f28bb4';
      ctx.beginPath(); ctx.arc(x, y - 32 * s, 3.4 * s, 0, Math.PI * 2); ctx.fill();
      return;
    }
    if (d.kind === 'crystal') {
      ctx.fillStyle = 'rgba(127,212,201,0.9)';
      for (const [dx, hgt, wdt] of [[-7, 22, 6], [0, 34, 8], [8, 18, 5]]) {
        ctx.beginPath();
        ctx.moveTo(x + (dx - wdt / 2) * s, y);
        ctx.lineTo(x + dx * s, y - hgt * s);
        ctx.lineTo(x + (dx + wdt / 2) * s, y);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.arc(x, y - 34 * s, 2.2 * s, 0, Math.PI * 2); ctx.fill();
      return;
    }
    // Trunked things: tree, pine, palm, dead-tree.
    ctx.strokeStyle = d.kind === 'dead-tree' ? '#4a3b33' : '#6e4a2f';
    ctx.lineWidth = 4.4 * s;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (d.kind === 'palm' ? 7 * s : 1.5 * s), y - 14 * s, x + (d.kind === 'palm' ? 11 * s : 0), y - 24 * s);
    ctx.stroke();
    const topX = x + (d.kind === 'palm' ? 11 * s : 0), topY = y - 24 * s;
    if (d.kind === 'pine') {
      ctx.fillStyle = biome.tree;
      for (let i = 0; i < 3; i++) {
        const wdt = (19 - i * 4.5) * s, base = y - (12 + i * 11) * s;
        ctx.beginPath();
        ctx.moveTo(x - wdt, base); ctx.lineTo(x, base - 20 * s); ctx.lineTo(x + wdt, base);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = biome.treeTop;
      ctx.beginPath(); ctx.arc(x, y - 50 * s, 3 * s, 0, Math.PI * 2); ctx.fill();
    } else if (d.kind === 'palm') {
      ctx.strokeStyle = '#3f9a5c';
      ctx.lineWidth = 3.4 * s;
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI * 0.92 + i * 0.42 + Math.sin(t * 1.3 + d.seed * 8) * 0.04;
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.quadraticCurveTo(topX + Math.cos(a) * 17 * s, topY + Math.sin(a) * 15 * s - 5 * s,
          topX + Math.cos(a) * 27 * s, topY + Math.sin(a) * 24 * s + 7 * s);
        ctx.stroke();
      }
      ctx.fillStyle = '#8a5a3b';
      ctx.beginPath(); ctx.arc(topX - 3 * s, topY + 3 * s, 3.4 * s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(topX + 4 * s, topY + 4 * s, 3 * s, 0, Math.PI * 2); ctx.fill();
    } else if (d.kind === 'dead-tree') {
      ctx.strokeStyle = '#4a3b33';
      ctx.lineWidth = 3 * s;
      for (const a of [-2.5, -1.9, -1.2, -0.6]) {
        ctx.beginPath();
        ctx.moveTo(x, y - 22 * s);
        ctx.lineTo(x + Math.cos(a) * 19 * s, y - 22 * s + Math.sin(a) * 19 * s);
        ctx.stroke();
      }
    } else {
      const sway = Math.sin(t * 1.4 + d.seed * 11) * 1.6;
      ctx.fillStyle = biome.tree;
      for (const [dx, dy, r] of [[-11, -30, 14], [11, -31, 14], [0, -42, 17], [-5, -24, 12], [7, -23, 12]]) {
        ctx.beginPath(); ctx.arc(x + dx * s + sway, y + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = biome.treeTop;
      for (const [dx, dy, r] of [[-7, -38, 10], [8, -40, 9], [0, -48, 10]]) {
        ctx.beginPath(); ctx.arc(x + dx * s + sway, y + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
      }
      if (d.seed > 0.72) { // fruit
        ctx.fillStyle = '#e4572e';
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(x + Math.sin(d.seed * 50 + i * 2.1) * 13 * s, y - 34 * s + Math.cos(d.seed * 40 + i) * 9 * s, 2.6 * s, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  function drawHouse(house, x, y, night) {
    const w = house.w, h = house.h;
    shadow(x, y + 3, w * 0.62, 7);
    ctx.fillStyle = house.wall;
    ctx.fillRect(x - w / 2, y - h, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    ctx.fillRect(x + w * 0.18, y - h, w * 0.32, h);
    ctx.fillStyle = house.roof;
    ctx.beginPath();
    ctx.moveTo(x - w / 2 - 6, y - h);
    ctx.lineTo(x, y - h - w * 0.52);
    ctx.lineTo(x + w / 2 + 6, y - h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.moveTo(x - w / 2 - 6, y - h); ctx.lineTo(x, y - h - w * 0.52); ctx.lineTo(x, y - h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6e4a2f';
    ctx.fillRect(x - 5, y - 17, 10, 17);
    ctx.fillStyle = night > 0.35 ? '#ffd166' : '#9fc6d8';
    ctx.fillRect(x - w / 2 + 6, y - h + 9, 9, 9);
    ctx.fillRect(x + w / 2 - 15, y - h + 9, 9, 9);
    if (night > 0.35) {
      const glow = ctx.createRadialGradient(x, y - h / 2, 4, x, y - h / 2, 54);
      glow.addColorStop(0, 'rgba(255,209,102,0.30)');
      glow.addColorStop(1, 'rgba(255,209,102,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y - h / 2, 54, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawLandmark(lm, x, y, t, night) {
    shadow(x, y + 3, 26, 7);
    ctx.save();
    ctx.translate(x, y);
    if (lm.kind === 'windmill') {
      ctx.fillStyle = '#e8d5ae';
      ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(-8, -58); ctx.lineTo(8, -58); ctx.lineTo(13, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#b5523c';
      ctx.beginPath(); ctx.moveTo(-11, -58); ctx.lineTo(0, -74); ctx.lineTo(11, -58); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6e4a2f'; ctx.fillRect(-4.5, -18, 9, 18);
      ctx.save();
      ctx.translate(0, -56);
      ctx.rotate(t * 0.55 + lm.seed * 6);
      ctx.fillStyle = '#f6ecd8';
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(5, -34); ctx.lineTo(13, -34); ctx.lineTo(4, 0); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = '#6e4a2f';
      ctx.beginPath(); ctx.arc(0, -56, 4, 0, Math.PI * 2); ctx.fill();
    } else if (lm.kind === 'ruins') {
      ctx.fillStyle = '#b9b3a4';
      for (const [dx, hgt] of [[-24, 34], [-8, 52], [9, 26], [24, 44]]) {
        ctx.fillRect(dx - 5, -hgt, 10, hgt);
        ctx.fillRect(dx - 7.5, -hgt - 6, 15, 7);
      }
      ctx.fillRect(-31, -58, 62, 8);
      ctx.fillStyle = '#8f897b';
      ctx.fillRect(-30, -8, 16, 8); ctx.fillRect(12, -6, 20, 6);
      ctx.strokeStyle = '#5da463'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-24, -40); ctx.quadraticCurveTo(-18, -22, -26, -4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(24, -48); ctx.quadraticCurveTo(30, -28, 22, -8); ctx.stroke();
    } else if (lm.kind === 'arch') {
      ctx.strokeStyle = '#9aa3ad';
      ctx.lineWidth = 15;
      ctx.beginPath(); ctx.arc(0, 0, 34, Math.PI, 0); ctx.stroke();
      ctx.strokeStyle = '#c2cad2';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(0, 0, 38, Math.PI * 1.05, Math.PI * 1.55); ctx.stroke();
    } else if (lm.kind === 'great-tree') {
      ctx.strokeStyle = '#5d4028';
      ctx.lineWidth = 13;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(4, -40, 0, -72); ctx.stroke();
      ctx.lineWidth = 6;
      for (const a of [-2.4, -1.8, -1.1, -0.5]) {
        ctx.beginPath(); ctx.moveTo(0, -62);
        ctx.quadraticCurveTo(Math.cos(a) * 34, -62 + Math.sin(a) * 30, Math.cos(a) * 56, -62 + Math.sin(a) * 44);
        ctx.stroke();
      }
      for (const [dx, dy, r, c] of [[-44, -104, 34, '#3d8f57'], [42, -108, 36, '#357a4c'], [0, -132, 42, '#46a05e'], [-16, -92, 28, '#57b368'], [24, -88, 26, '#57b368']]) {
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(dx + Math.sin(t + lm.seed * 7) * 1.6, dy, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#ffd166';
      for (let i = 0; i < 7; i++) {
        const fx = Math.sin(lm.seed * 60 + i * 2.7) * 46;
        const fy = -104 + Math.cos(lm.seed * 44 + i * 1.8) * 30 + Math.sin(t * 2 + i) * 2;
        ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, Math.PI * 2); ctx.fill();
      }
    } else if (lm.kind === 'standing-stones') {
      ctx.fillStyle = '#98a0a8';
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const sx = Math.cos(a) * 34, sy = Math.sin(a) * 15;
        const hgt = 26 + ((i * 37) % 17);
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(Math.sin(i * 3.1) * 0.07);
        ctx.fillRect(-6, -hgt, 12, hgt);
        ctx.fillStyle = '#b6bec6'; ctx.fillRect(-6, -hgt, 5, hgt);
        ctx.fillStyle = '#98a0a8';
        ctx.restore();
      }
      ctx.fillStyle = night > 0.3 ? '#bfe9ff' : '#7fd4c9';
      ctx.beginPath(); ctx.arc(0, -8 + Math.sin(t * 1.8) * 2.4, 4.6, 0, Math.PI * 2); ctx.fill();
    } else if (lm.kind === 'shrine') {
      ctx.fillStyle = '#a03d4e';
      ctx.fillRect(-24, -34, 6, 34); ctx.fillRect(18, -34, 6, 34);
      ctx.fillRect(-32, -46, 64, 8);
      ctx.beginPath(); ctx.moveTo(-36, -46); ctx.lineTo(0, -60); ctx.lineTo(36, -46); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f2e3c2'; ctx.fillRect(-13, -26, 26, 26);
      ctx.fillStyle = night > 0.3 ? '#ffd166' : '#e4572e';
      ctx.beginPath(); ctx.arc(0, -15, 5 + Math.sin(t * 5) * 0.8, 0, Math.PI * 2); ctx.fill();
    } else if (lm.kind === 'watchtower') {
      ctx.fillStyle = '#9aa3ad';
      ctx.beginPath(); ctx.moveTo(-15, 0); ctx.lineTo(-11, -72); ctx.lineTo(11, -72); ctx.lineTo(15, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7d868f';
      for (let i = 0; i < 4; i++) ctx.fillRect(-14 + i * 8, -82, 6, 12);
      ctx.fillRect(-15, -74, 30, 6);
      ctx.fillStyle = '#5d4028'; ctx.fillRect(-5, -20, 10, 20);
      ctx.fillStyle = night > 0.3 ? '#ffd166' : '#42586b'; ctx.fillRect(-4, -58, 8, 11);
      ctx.fillStyle = '#c65d3d';
      ctx.beginPath(); ctx.moveTo(0, -82); ctx.lineTo(20 + Math.sin(t * 4) * 2.4, -77); ctx.lineTo(0, -71); ctx.closePath(); ctx.fill();
    } else if (lm.kind === 'waterfall') {
      const grad = ctx.createLinearGradient(0, -64, 0, 8);
      grad.addColorStop(0, 'rgba(220,246,255,0.95)');
      grad.addColorStop(1, 'rgba(140,210,235,0.75)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-13, -64); ctx.lineTo(13, -64); ctx.lineTo(19, 4); ctx.lineTo(-19, 4);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        const off = ((t * 60 + i * 23) % 62);
        ctx.moveTo(i * 7, -64 + off);
        ctx.lineTo(i * 8.4, -50 + off);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(-16 + i * 6.4, 6 + Math.sin(t * 6 + i * 2) * 1.8, 4.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawBeacon(beacon, x, y, t, night) {
    shadow(x, y + 3, 24, 7);
    ctx.save();
    ctx.translate(x, y);
    // Tapered striped tower.
    for (let i = 0; i < 5; i++) {
      const w0 = 30 - i * 3.4, w1 = 30 - (i + 1) * 3.4;
      const y0 = -i * 17, y1 = -(i + 1) * 17;
      ctx.fillStyle = i % 2 ? '#c6503c' : '#f6ecd8';
      ctx.beginPath();
      ctx.moveTo(-w0 / 2, y0); ctx.lineTo(w0 / 2, y0); ctx.lineTo(w1 / 2, y1); ctx.lineTo(-w1 / 2, y1);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#42586b';
    ctx.fillRect(-13, -96, 26, 7);
    // Lamp room.
    const lit = beacon.lit;
    ctx.fillStyle = lit ? '#ffd166' : '#5d7488';
    ctx.fillRect(-8, -112, 16, 16);
    ctx.strokeStyle = '#33475c'; ctx.lineWidth = 2;
    ctx.strokeRect(-8, -112, 16, 16);
    ctx.fillStyle = '#33475c';
    ctx.beginPath(); ctx.moveTo(-11, -112); ctx.lineTo(0, -126); ctx.lineTo(11, -112); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5d4028'; ctx.fillRect(-4.5, -17, 9, 17);
    if (lit) {
      const pulse = 0.75 + Math.sin(t * 2.2) * 0.25;
      const glow = ctx.createRadialGradient(0, -104, 4, 0, -104, 120);
      glow.addColorStop(0, `rgba(255,209,102,${0.5 * pulse})`);
      glow.addColorStop(1, 'rgba(255,209,102,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, -104, 120, 0, Math.PI * 2); ctx.fill();
      // Rotating beams, strongest at dusk and night.
      const beamAlpha = 0.10 + night * 0.30;
      for (const dir of [0, Math.PI]) {
        const a = t * 0.42 + dir;
        const grad = ctx.createLinearGradient(0, -104, Math.cos(a) * 330, -104 + Math.sin(a) * 330);
        grad.addColorStop(0, `rgba(255,236,170,${beamAlpha})`);
        grad.addColorStop(1, 'rgba(255,236,170,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, -104);
        ctx.lineTo(Math.cos(a - 0.075) * 330, -104 + Math.sin(a - 0.075) * 330);
        ctx.lineTo(Math.cos(a + 0.075) * 330, -104 + Math.sin(a + 0.075) * 330);
        ctx.closePath(); ctx.fill();
      }
    } else {
      // A soft quest glimmer so the dark beacon still pulls you forward.
      const a = 0.35 + Math.sin(t * 2.6) * 0.2;
      ctx.fillStyle = `rgba(255,233,168,${a})`;
      ctx.beginPath(); ctx.arc(0, -104, 4.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawBoat(state, v) {
    const boat = state.boat;
    const x = v.sx(boat.x), y = v.sy(boat.y);
    // Wake.
    for (const w of boat.wake) {
      ctx.strokeStyle = `rgba(255,255,255,${0.4 * (1 - w.t / w.ttl)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(v.sx(w.x), v.sy(w.y), 8 + w.t * 26, 4 + w.t * 11, boat.angle, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(x, y + Math.sin(state.time * 1.8) * 1.6);
    ctx.rotate(boat.angle + Math.PI / 2);
    ctx.scale(1.28, 1.28);
    shadow(0, 6, 17, 7);
    // Hull.
    ctx.fillStyle = '#7a4a2c';
    ctx.beginPath();
    ctx.moveTo(0, -30); ctx.quadraticCurveTo(15, -8, 13, 20); ctx.quadraticCurveTo(8, 30, 0, 30);
    ctx.quadraticCurveTo(-8, 30, -13, 20); ctx.quadraticCurveTo(-15, -8, 0, -30);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9a6238';
    ctx.beginPath();
    ctx.moveTo(0, -24); ctx.quadraticCurveTo(10, -6, 9, 18); ctx.quadraticCurveTo(5, 25, 0, 25);
    ctx.quadraticCurveTo(-5, 25, -9, 18); ctx.quadraticCurveTo(-10, -6, 0, -24);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c6503c';
    ctx.fillRect(-13, 14, 26, 5);
    // Mast and sail.
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -38); ctx.stroke();
    const billow = 7 + Math.sin(state.time * 2.3) * 2 + Math.min(6, Math.abs(boat.speed) / 46);
    ctx.fillStyle = '#fdf6e0';
    ctx.beginPath();
    ctx.moveTo(1.5, -37);
    ctx.quadraticCurveTo(16 + billow, -16, 2, 6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2dfae';
    ctx.beginPath();
    ctx.moveTo(-1.5, -34);
    ctx.quadraticCurveTo(-13 - billow * 0.6, -14, -2, 5);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath(); ctx.arc(8, -18, 4.6, 0, Math.PI * 2); ctx.fill();
    // Pennant.
    ctx.fillStyle = '#c65d3d';
    ctx.beginPath();
    ctx.moveTo(0, -38); ctx.lineTo(15 + Math.sin(state.time * 6) * 2.4, -35); ctx.lineTo(0, -31);
    ctx.closePath(); ctx.fill();
    if (state.cargo && boat.aboard) {
      ctx.fillStyle = '#a87c4f';
      ctx.fillRect(-8, 12, 16, 13);
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 1.6;
      ctx.strokeRect(-8, 12, 16, 13);
      ctx.beginPath(); ctx.moveTo(-8, 12); ctx.lineTo(8, 25); ctx.moveTo(8, 12); ctx.lineTo(-8, 25); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPerson(x, y, opts) {
    const { t, moving, facing, coat, hat, scarf, swing = 0, hurt = 0, swimming = false } = opts;
    shadow(x, y + 3, 11, 4);
    const bob = moving ? Math.abs(Math.sin(t * 10)) * 2.6 : Math.sin(t * 2.1) * 0.8;
    const sink = swimming ? 7 : 0;
    ctx.save();
    ctx.translate(x, y - bob + sink);
    if (hurt > 0 && Math.floor(t * 14) % 2 === 0) ctx.globalAlpha = 0.45;
    const flip = Math.cos(facing) < -0.15 ? -1 : 1;
    ctx.scale(flip, 1);
    if (!swimming) {
      // Legs and boots.
      const stride = moving ? Math.sin(t * 10) * 6 : 0;
      ctx.strokeStyle = '#4a3b5c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-3, -12); ctx.lineTo(-3 + stride, -1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3.4, -12); ctx.lineTo(3.4 - stride, -1); ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 3, 15 + Math.sin(t * 4) * 2.4, 5.4, 0, 0, Math.PI * 2); ctx.stroke();
    }
    // Coat.
    ctx.fillStyle = coat;
    ctx.beginPath();
    ctx.moveTo(-8, -13); ctx.quadraticCurveTo(-9, -27, -5, -31);
    ctx.lineTo(6, -31); ctx.quadraticCurveTo(9.5, -26, 8.5, -13);
    ctx.quadraticCurveTo(0, -9.5, -8, -13);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-1.4, -30, 2.8, 15);
    // Satchel and chart tube.
    ctx.fillStyle = '#a87c4f';
    ctx.fillRect(-11, -21, 8, 9);
    ctx.save();
    ctx.translate(7, -29); ctx.rotate(0.7);
    ctx.fillStyle = '#f2e3c2'; ctx.fillRect(-2.4, -9, 4.8, 15);
    ctx.fillStyle = '#c6503c'; ctx.fillRect(-2.4, -9, 4.8, 3);
    ctx.restore();
    // Arms; the sword arm sweeps when swinging.
    ctx.strokeStyle = coat; ctx.lineWidth = 5; ctx.lineCap = 'round';
    const armSwing = moving ? Math.sin(t * 10) * 5 : Math.sin(t * 2.1) * 1.4;
    ctx.beginPath(); ctx.moveTo(-6, -28); ctx.lineTo(-10, -17 + armSwing * 0.5); ctx.stroke();
    if (swing > 0) {
      const a = -2.2 + (1 - swing) * 2.9;
      const hx = 7 + Math.cos(a) * 11, hy = -26 + Math.sin(a) * 11;
      ctx.beginPath(); ctx.moveTo(6, -28); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.strokeStyle = 'rgba(220,240,255,0.55)'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.arc(4, -24, 27, a - 0.85, a + 0.12); ctx.stroke();
      ctx.strokeStyle = '#dfe9f2'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(a) * 21, hy + Math.sin(a) * 21); ctx.stroke();
      ctx.strokeStyle = '#8a5a3b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(hx - Math.cos(a) * 4, hy - Math.sin(a) * 4); ctx.lineTo(hx, hy); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(6, -28); ctx.lineTo(10.5, -17 - armSwing * 0.5); ctx.stroke();
      ctx.strokeStyle = '#dfe9f2'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(10.5, -17); ctx.lineTo(15, -6); ctx.stroke();
    }
    // Head, hair, hat, scarf.
    ctx.fillStyle = '#f2c49b';
    ctx.beginPath(); ctx.arc(0.6, -38, 7.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5d3a24';
    ctx.beginPath(); ctx.arc(-1.6, -40, 7, Math.PI * 0.55, Math.PI * 1.65); ctx.fill();
    ctx.fillStyle = '#33475c';
    ctx.beginPath(); ctx.arc(2.6, -38.4, 1.35, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = hat;
    ctx.beginPath(); ctx.ellipse(0, -44.5, 11.5, 3.6, -0.06, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -45, 6.8, Math.PI, 0); ctx.fill();
    ctx.fillStyle = scarf;
    ctx.fillRect(-6, -33.5, 12.5, 4.6);
    const tail = Math.sin(t * 3.2) * 2.4 - (moving ? 4 : 0);
    ctx.beginPath();
    ctx.moveTo(-6, -31); ctx.quadraticCurveTo(-13 + tail, -27, -12 + tail, -19);
    ctx.lineTo(-7, -21); ctx.quadraticCurveTo(-7.6, -27, -4.6, -30);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawSprite(sp, x, y, t) {
    const hop = Math.abs(Math.sin(t * 5.2 + sp.phase)) * 7;
    shadow(x, y + 3, 12, 4.4);
    ctx.save();
    ctx.translate(x, y - hop);
    if (sp.hurt > 0) ctx.globalAlpha = 0.55;
    const squash = 1 + Math.sin(t * 5.2 + sp.phase) * 0.09;
    ctx.scale(squash, 2 - squash > 1.12 ? 1 : 1 / squash);
    ctx.fillStyle = sp.state === 'chase' ? '#7a4a8f' : '#5d7d4e';
    ctx.beginPath(); ctx.arc(0, -13, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = sp.state === 'chase' ? '#9668ad' : '#7ba05e';
    ctx.beginPath(); ctx.arc(-3.6, -18, 9.4, 0, Math.PI * 2); ctx.fill();
    // Thorns.
    ctx.fillStyle = '#3d2c46';
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * 0.95 + i * 0.42;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 11, -13 + Math.sin(a) * 11);
      ctx.lineTo(Math.cos(a) * 19, -13 + Math.sin(a) * 19);
      ctx.lineTo(Math.cos(a + 0.24) * 11, -13 + Math.sin(a + 0.24) * 11);
      ctx.closePath(); ctx.fill();
    }
    // Eyes and mouth.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(-4.6, -15, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4.6, -15, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#26303a';
    const look = sp.state === 'chase' ? 1.4 : Math.sin(t * 1.7 + sp.phase) * 1.2;
    ctx.beginPath(); ctx.arc(-4.6 + look, -15, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4.6 + look, -15, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#26303a'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    if (sp.state === 'chase') ctx.arc(0, -6.4, 3.4, 0, Math.PI * 2);
    else ctx.arc(0, -9, 4.2, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.restore();
  }

  function drawChest(chest, x, y, t) {
    shadow(x, y + 2, 15, 5);
    ctx.save();
    ctx.translate(x, y);
    if (!chest.opened) {
      const glow = ctx.createRadialGradient(0, -12, 2, 0, -12, 40);
      glow.addColorStop(0, `rgba(255,209,102,${0.34 + Math.sin(t * 3 + chest.seed * 8) * 0.12})`);
      glow.addColorStop(1, 'rgba(255,209,102,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, -12, 40, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#7a4a2c';
    ctx.fillRect(-15, -16, 30, 16);
    ctx.fillStyle = '#96603a';
    if (chest.opened) {
      ctx.save(); ctx.translate(-15, -16); ctx.rotate(-0.85); ctx.fillRect(0, -9, 30, 9); ctx.restore();
      ctx.fillStyle = '#ffd166'; ctx.fillRect(-12, -19, 24, 5);
    } else {
      ctx.beginPath(); ctx.arc(0, -16, 15, Math.PI, 0); ctx.fill();
    }
    ctx.fillStyle = '#c9a44a';
    ctx.fillRect(-2.6, -24, 5.2, 24);
    ctx.beginPath(); ctx.arc(0, -13, 4.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5d4028';
    ctx.beginPath(); ctx.arc(0, -13, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawRelic(relic, x, y, t) {
    const bob = Math.sin(t * 2.4 + relic.seed * 9) * 3.4;
    const glow = ctx.createRadialGradient(x, y - 16 + bob, 2, x, y - 16 + bob, 34);
    glow.addColorStop(0, 'rgba(160,230,255,0.5)');
    glow.addColorStop(1, 'rgba(160,230,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y - 16 + bob, 34, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(x, y - 16 + bob);
    ctx.rotate(Math.sin(t * 1.6 + relic.seed * 7) * 0.24);
    ctx.fillStyle = '#aee9ff';
    ctx.beginPath();
    ctx.moveTo(0, -13); ctx.lineTo(8, 0); ctx.lineTo(0, 13); ctx.lineTo(-8, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -13); ctx.lineTo(4, 0); ctx.lineTo(0, 6); ctx.lineTo(-4, 0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawDock(dock, v) {
    const x = v.sx(dock.x), y = v.sy(dock.y);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(dock.angle);
    ctx.fillStyle = '#8a623e';
    ctx.fillRect(-6, -13, 74, 26);
    ctx.strokeStyle = '#6e4a2f'; ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath(); ctx.moveTo(2 + i * 10.4, -13); ctx.lineTo(2 + i * 10.4, 13); ctx.stroke();
    }
    ctx.fillStyle = '#5d4028';
    for (const [px, py] of [[8, -16], [8, 16], [58, -16], [58, 16]]) {
      ctx.beginPath(); ctx.arc(px, py, 4.4, 0, Math.PI * 2); ctx.fill();
    }
    // Lantern post.
    ctx.strokeStyle = '#4a3b33'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(64, 0); ctx.lineTo(64, -30); ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(64, -34, 5.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawRouteDots(state, v) {
    if (!state.objective || state.mode !== 'play') return;
    const p = state.boat.aboard ? state.boat : state.player;
    const o = state.objective;
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < 150) return;
    const steps = Math.min(9, Math.floor(d / 95));
    for (let i = 1; i <= steps; i++) {
      const t = i / (steps + 1.6);
      const wx = lerp(p.x, o.x, t), wy = lerp(p.y, o.y, t);
      const px = v.sx(wx), py = v.sy(wy);
      if (px < -20 || px > W + 20 || py < -20 || py > H + 20) continue;
      const pulse = 0.5 + Math.sin(state.time * 3.4 - i * 0.9) * 0.3;
      ctx.fillStyle = `rgba(255,236,170,${pulse})`;
      ctx.beginPath(); ctx.arc(px, py - 6, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(255,236,170,${pulse * 0.35})`;
      ctx.beginPath(); ctx.arc(px, py - 6, 8.5, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawWorld(state) {
    const v = view(state);
    const t = state.time;
    const night = nightFactor(state.dayTime);
    drawTerrain(state, v);
    drawRouteDots(state, v);
    for (const dock of state.world.docks) {
      if (dock.x > v.left - 120 && dock.x < v.right + 120 && dock.y > v.top - 120 && dock.y < v.bottom + 120) {
        drawDock(dock, v);
      }
    }

    // Y-sorted ground entities so Wren walks behind trees and in front of houses.
    const items = [];
    for (const d of state.world.decor) {
      if (d.x > v.left - 60 && d.x < v.right + 60 && d.y > v.top - 80 && d.y < v.bottom + 40) {
        items.push({ y: d.y, draw: () => drawDecorItem(d, v.sx(d.x), v.sy(d.y), t) });
      }
    }
    for (const town of state.world.towns) {
      for (const house of town.houses) {
        if (house.x > v.left - 90 && house.x < v.right + 90 && house.y > v.top - 110 && house.y < v.bottom + 60) {
          items.push({ y: house.y, draw: () => drawHouse(house, v.sx(house.x), v.sy(house.y), night) });
        }
      }
    }
    for (const lm of state.world.landmarks) {
      if (lm.x > v.left - 130 && lm.x < v.right + 130 && lm.y > v.top - 190 && lm.y < v.bottom + 80) {
        items.push({ y: lm.y, draw: () => drawLandmark(lm, v.sx(lm.x), v.sy(lm.y), t, night) });
      }
    }
    for (const beacon of state.world.beacons) {
      if (beacon.x > v.left - 380 && beacon.x < v.right + 380 && beacon.y > v.top - 220 && beacon.y < v.bottom + 120) {
        items.push({ y: beacon.y, draw: () => drawBeacon(beacon, v.sx(beacon.x), v.sy(beacon.y), t, night) });
      }
    }
    for (const chest of state.world.chests) {
      if (chest.x > v.left - 60 && chest.x < v.right + 60 && chest.y > v.top - 70 && chest.y < v.bottom + 40) {
        items.push({ y: chest.y, draw: () => drawChest(chest, v.sx(chest.x), v.sy(chest.y), t) });
      }
    }
    for (const relic of state.world.relics) {
      if (!relic.found && relic.x > v.left - 60 && relic.x < v.right + 60 && relic.y > v.top - 70 && relic.y < v.bottom + 40) {
        items.push({ y: relic.y, draw: () => drawRelic(relic, v.sx(relic.x), v.sy(relic.y), t) });
      }
    }
    for (const sp of state.world.sprites) {
      if (sp.hp > 0 && sp.x > v.left - 60 && sp.x < v.right + 60 && sp.y > v.top - 70 && sp.y < v.bottom + 40) {
        items.push({ y: sp.y, draw: () => drawSprite(sp, v.sx(sp.x), v.sy(sp.y), t) });
      }
    }
    for (const villager of state.world.villagers) {
      if (villager.x > v.left - 60 && villager.x < v.right + 60 && villager.y > v.top - 80 && villager.y < v.bottom + 40) {
        items.push({
          y: villager.y,
          draw: () => drawPerson(v.sx(villager.x), v.sy(villager.y), {
            t: t + villager.phase, moving: villager.moving, facing: villager.facing || 0,
            coat: villager.hue, hat: '#e8d5ae', scarf: '#f2e3c2',
          }),
        });
      }
    }
    items.push({ y: state.boat.y + 14, draw: () => drawBoat(state, v) });
    if (!state.boat.aboard) {
      const p = state.player;
      items.push({
        y: p.y + 2,
        draw: () => drawPerson(v.sx(p.x), v.sy(p.y), {
          t, moving: p.moving, facing: p.facing, coat: '#2e7d8f', hat: '#c6503c',
          scarf: '#ffd166', swing: p.swing, hurt: p.hurt, swimming: p.swimming,
        }),
      });
    } else {
      // Wren at the tiller.
      const boat = state.boat;
      items.push({
        y: boat.y + 16,
        draw: () => drawPerson(v.sx(boat.x) - Math.cos(boat.angle) * 14, v.sy(boat.y) - Math.sin(boat.angle) * 14 + 4, {
          t, moving: false, facing: boat.angle, coat: '#2e7d8f', hat: '#c6503c', scarf: '#ffd166',
        }),
      });
    }
    items.sort((a, b) => a.y - b.y);
    for (const item of items) item.draw();

    // Birds above it all.
    ctx.strokeStyle = 'rgba(38,48,58,0.8)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (const bird of state.world.birds) {
      const bx = bird.cx + Math.cos(t * bird.speed + bird.phase) * bird.r;
      const by = bird.cy + Math.sin(t * bird.speed + bird.phase) * bird.r * 0.62;
      const px = v.sx(bx), py = v.sy(by) - bird.height;
      if (px < -30 || px > W + 30 || py < -30 || py > H + 30) continue;
      const flap = Math.sin(t * 9 + bird.phase * 7) * 5;
      ctx.beginPath();
      ctx.moveTo(px - 10, py + flap);
      ctx.quadraticCurveTo(px - 3, py - 3.4, px, py);
      ctx.quadraticCurveTo(px + 3, py - 3.4, px + 10, py + flap);
      ctx.stroke();
    }

    // Particles and floating labels.
    for (const p of state.particles) {
      ctx.globalAlpha = clamp(1 - p.life / p.ttl, 0, 1);
      ctx.fillStyle = p.colour;
      ctx.beginPath(); ctx.arc(v.sx(p.x), v.sy(p.y), p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = '700 17px Georgia, serif';
    ctx.textAlign = 'center';
    for (const f of state.floaters) {
      ctx.globalAlpha = clamp(1.25 - f.t / 1.5, 0, 1);
      ctx.fillStyle = 'rgba(20,34,44,0.75)';
      ctx.fillText(f.text, v.sx(f.x) + 1.4, v.sy(f.y) - f.t * 34 + 1.4);
      ctx.fillStyle = f.colour;
      ctx.fillText(f.text, v.sx(f.x), v.sy(f.y) - f.t * 34);
    }
    ctx.globalAlpha = 1;

    drawDaylight(state, night);
    return v;
  }

  function drawDaylight(state, night) {
    const dt = state.dayTime;
    // Golden-hour wash, then night blue with stars.
    const golden = Math.max(0, 1 - Math.abs(dt - 0.72) / 0.13);
    if (golden > 0) {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, `rgba(255,166,88,${0.20 * golden})`);
      grad.addColorStop(1, `rgba(255,120,90,${0.10 * golden})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }
    if (night > 0.02) {
      ctx.fillStyle = `rgba(10,22,52,${0.46 * night})`;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 90; i++) {
        const sx = (i * 167.3) % W, sy = (i * 97.7) % (H * 0.55);
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(state.time * 1.4 + i * 2.3));
        ctx.globalAlpha = night * tw;
        ctx.beginPath(); ctx.arc(sx, sy, i % 7 === 0 ? 1.9 : 1.1, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // Vignette.
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.86);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(6,20,30,0.30)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  }

  return { ctx, W, H, view, drawWorld, drawPerson };
}

// 0 at noon, 1 in deep night; dayTime runs 0 dawn, 0.5 noon, 0.78 dusk, 1 midnight.
export function nightFactor(dayTime) {
  if (dayTime < 0.62) return 0;
  if (dayTime < 0.86) return (dayTime - 0.62) / 0.24;
  return 1;
}
