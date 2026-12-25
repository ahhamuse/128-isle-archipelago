// world.js — generates the 128-isle archipelago: islands, heightfield, biomes,
// towns, harbours, landmarks, the 12 great beacons, relics, chests and wildlife.
// Pure data, no DOM, so node test.mjs can verify the whole sea headlessly.

import { makeRng, makeNoise, clamp, dist } from './rng.js';

export const WORLD_SIZE = 5200;
export const ISLAND_COUNT = 128;
export const BEACON_COUNT = 12;
export const SEA_LEVEL = 0;

export const BIOMES = {
  meadow:  { label: 'Meadow',   low: '#8fce62', mid: '#63b84e', high: '#4c9a52', peak: '#9db98a', tree: '#2e7d46', treeTop: '#57b368' },
  pine:    { label: 'Pinewood', low: '#7dbb6a', mid: '#4e9a5c', high: '#35714e', peak: '#8fae94', tree: '#1f5c3d', treeTop: '#2f7d52' },
  autumn:  { label: 'Amberwood',low: '#c9c25e', mid: '#b08a3e', high: '#8a6134', peak: '#a89a7d', tree: '#a85b2a', treeTop: '#d98a3d' },
  desert:  { label: 'Dunefall', low: '#eed9a0', mid: '#e0bd78', high: '#c69a58', peak: '#b98d5f', tree: '#7a9a4e', treeTop: '#a9bf62' },
  snow:    { label: 'Frostfall',low: '#cfe4dd', mid: '#a9c8bd', high: '#e8f2f2', peak: '#ffffff', tree: '#2c5f5a', treeTop: '#4b857c' },
  volcanic:{ label: 'Ember',    low: '#8a7a68', mid: '#6b5a4e', high: '#4e4038', peak: '#3a2f2c', tree: '#4a3b33', treeTop: '#6e5546' },
  crystal: { label: 'Glassmere',low: '#9fd8c9', mid: '#6fb8ad', high: '#4e8f96', peak: '#cfeef2', tree: '#3d8f8a', treeTop: '#7fd4c9' },
  blossom: { label: 'Blossom',  low: '#a8d98a', mid: '#7fbf6e', high: '#5da463', peak: '#b7c9a3', tree: '#c96f9a', treeTop: '#f2a9c4' },
};
const BIOME_KEYS = Object.keys(BIOMES);

const NAME_A = ['Aurel', 'Brine', 'Coral', 'Dusk', 'Ember', 'Fenn', 'Gull', 'Harbour', 'Isolde', 'Juniper',
  'Kestrel', 'Lantern', 'Marrow', 'Nettle', 'Ondine', 'Pell', 'Quill', 'Rowan', 'Salt', 'Tern',
  'Umber', 'Vesper', 'Willow', 'Yarrow', 'Zephyr', 'Amber', 'Bracken', 'Cinder', 'Drift', 'Elder',
  'Falcon', 'Garnet', 'Hollow', 'Indigo', 'Jasper', 'Kelvin', 'Linden', 'Mistral', 'North', 'Opal'];
const NAME_B = ['reach', 'haven', 'spire', 'gardens', 'watch', 'fall', 'mere', 'holm', 'crest', 'shoal',
  'anchor', 'beacon', 'cove', 'drift', 'eyrie', 'ford', 'gate', 'helm', 'isle', 'keep'];
const TOWN_A = ['Port', 'Fort', 'Saint', 'New', 'Old', 'Little', 'Great', ''];
const TOWN_B = ['Lantern', 'Gullwing', 'Marisol', 'Tidewater', 'Brineford', 'Kestrel', 'Alder', 'Vesper',
  'Coral Bay', 'Emberton', 'Saltmarsh', 'Windrose', 'Harbourlight', 'Pellinore', 'Ostara', 'Fenwick'];
const LANDMARK_KINDS = ['windmill', 'ruins', 'arch', 'great-tree', 'standing-stones', 'shrine', 'watchtower', 'waterfall'];
export const LANDMARK_LABEL = {
  windmill: 'Windmill', ruins: 'Sunken Ruins', arch: 'Stone Arch', 'great-tree': 'Great Tree',
  'standing-stones': 'Standing Stones', shrine: 'Tide Shrine', watchtower: 'Watchtower', waterfall: 'Falls',
};

function islandNames(rng, count) {
  const names = new Set();
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < 20000) {
    const name = rng.pick(NAME_A) + rng.pick(NAME_B);
    if (names.has(name)) continue;
    names.add(name);
    out.push(name);
  }
  while (out.length < count) out.push('Isle ' + (out.length + 1));
  return out;
}

// Place 128 island centres: jittered grid keeps the sea navigable everywhere,
// then a relaxation pass pushes apart any pair that would merge into one landmass.
function placeIslands(rng) {
  const cells = 12; // 12x12 = 144 cells for 128 islands
  const cell = WORLD_SIZE / cells;
  const spots = [];
  for (let gy = 0; gy < cells; gy++) {
    for (let gx = 0; gx < cells; gx++) spots.push([gx, gy]);
  }
  const chosen = rng.shuffle(spots).slice(0, ISLAND_COUNT);
  const islands = chosen.map(([gx, gy], i) => {
    const big = i < 14; // a few grand islands carry towns and beacons
    return {
      id: i,
      x: (gx + 0.5) * cell + rng.range(-0.30, 0.30) * cell,
      y: (gy + 0.5) * cell + rng.range(-0.30, 0.30) * cell,
      radius: big ? rng.range(215, 285) : rng.range(95, 205),
      peak: big ? rng.range(0.85, 1.25) : rng.range(0.42, 0.95),
      squash: rng.range(0.72, 1.0),
      rot: rng.range(0, Math.PI),
      biome: 'meadow',
      name: '',
      charted: false,
    };
  });
  for (let pass = 0; pass < 24; pass++) {
    let moved = false;
    for (let i = 0; i < islands.length; i++) {
      for (let j = i + 1; j < islands.length; j++) {
        const a = islands[i], b = islands[j];
        const want = (a.radius + b.radius) * 0.92;
        const d = dist(a.x, a.y, b.x, b.y);
        if (d > 0.01 && d < want) {
          const push = ((want - d) / d) * 0.5;
          const dx = (b.x - a.x) * push, dy = (b.y - a.y) * push;
          a.x -= dx; a.y -= dy; b.x += dx; b.y += dy;
          moved = true;
        }
      }
      const a = islands[i];
      a.x = clamp(a.x, 240, WORLD_SIZE - 240);
      a.y = clamp(a.y, 240, WORLD_SIZE - 240);
    }
    if (!moved) break;
  }
  return islands;
}

export function generateWorld(seed = 20261225) {
  const rng = makeRng(seed);
  const noise = makeNoise(seed ^ 0x51ab);
  const islands = placeIslands(rng);
  const names = islandNames(rng, ISLAND_COUNT);
  islands.forEach((isle, i) => {
    isle.name = names[i];
    // Climate bands: frost in the north, dunes and ember in the south.
    const lat = isle.y / WORLD_SIZE;
    if (lat < 0.16) isle.biome = rng.pick(['snow', 'snow', 'pine', 'crystal']);
    else if (lat > 0.84) isle.biome = rng.pick(['desert', 'volcanic', 'desert', 'meadow']);
    else isle.biome = rng.pick(BIOME_KEYS);
  });

  // Heightfield on a 10-unit grid; island bumps plus fbm coastline detail.
  const step = 10;
  const gw = Math.floor(WORLD_SIZE / step) + 1;
  const heights = new Float32Array(gw * gw);
  const owner = new Int16Array(gw * gw).fill(-1);
  for (let gy = 0; gy < gw; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const x = gx * step, y = gy * step;
      let h = -0.55 + noise.fbm(x * 0.0016, y * 0.0016, 3) * 0.22; // seabed
      let best = -1, bestH = -Infinity;
      for (const isle of islands) {
        const dx = x - isle.x, dy = y - isle.y;
        const rr = isle.radius * 1.55;
        if (dx * dx + dy * dy > rr * rr) continue;
        const cos = Math.cos(isle.rot), sin = Math.sin(isle.rot);
        const lx = (dx * cos + dy * sin) / isle.radius;
        const ly = (-dx * sin + dy * cos) / (isle.radius * isle.squash);
        const d = Math.sqrt(lx * lx + ly * ly);
        if (d >= 1.5) continue;
        const detail = 0.82 + noise.fbm(x * 0.006 + isle.id * 7.3, y * 0.006, 4) * 0.5;
        const bump = Math.pow(Math.max(0, 1 - d * d), 1.35) * isle.peak * detail;
        const total = bump - 0.16;
        if (total > bestH) { bestH = total; best = isle.id; }
        h = Math.max(h, total);
      }
      const idx = gy * gw + gx;
      heights[idx] = h;
      owner[idx] = h > SEA_LEVEL ? best : -1;
    }
  }

  const world = {
    seed, islands, heights, owner, gw, step,
    towns: [], beacons: [], landmarks: [], docks: [], chests: [], relics: [],
    decor: [], sprites: [], villagers: [], birds: [], spawn: null, boatSpawn: null,
  };
  world.heightAt = (x, y) => sampleHeight(world, x, y);
  world.islandAt = (x, y) => {
    const gx = clamp(Math.round(x / step), 0, gw - 1);
    const gy = clamp(Math.round(y / step), 0, gw - 1);
    const id = owner[gy * gw + gx];
    return id >= 0 ? islands[id] : null;
  };
  world.nearestIsland = (x, y) => {
    let best = null, bd = Infinity;
    for (const isle of islands) {
      const d = dist(x, y, isle.x, isle.y) - isle.radius;
      if (d < bd) { bd = d; best = isle; }
    }
    return best;
  };

  dressWorld(world, rng, noise);
  return world;
}

export function sampleHeight(world, x, y) {
  const { heights, gw, step } = world;
  const fx = clamp(x / step, 0, gw - 1.001);
  const fy = clamp(y / step, 0, gw - 1.001);
  const ix = Math.floor(fx), iy = Math.floor(fy);
  const tx = fx - ix, ty = fy - iy;
  const a = heights[iy * gw + ix], b = heights[iy * gw + ix + 1];
  const c = heights[(iy + 1) * gw + ix], d = heights[(iy + 1) * gw + ix + 1];
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

// Highest sampled point of an island (beacon and landmark sites).
function islandSummit(world, isle) {
  let best = { x: isle.x, y: isle.y, h: -Infinity };
  for (let ring = 0; ring <= 10; ring++) {
    const r = (ring / 10) * isle.radius * 0.8;
    const steps = ring === 0 ? 1 : ring * 8;
    for (let s = 0; s < steps; s++) {
      const a = (s / steps) * Math.PI * 2;
      const x = isle.x + Math.cos(a) * r, y = isle.y + Math.sin(a) * r;
      const h = world.heightAt(x, y);
      if (h > best.h) best = { x, y, h };
    }
  }
  return best;
}

// A shore point facing a direction: walk out from the centre until land ends.
function shorePoint(world, isle, angle) {
  let last = { x: isle.x, y: isle.y };
  for (let r = 20; r < isle.radius * 1.8; r += 14) {
    const x = isle.x + Math.cos(angle) * r;
    const y = isle.y + Math.sin(angle) * r;
    if (world.heightAt(x, y) <= 0.02) return { x: last.x, y: last.y, waterX: x, waterY: y };
    last = { x, y };
  }
  return { x: last.x, y: last.y, waterX: last.x + Math.cos(angle) * 40, waterY: last.y + Math.sin(angle) * 40 };
}

function landPoint(world, rng, isle, minH, maxH, tries = 60) {
  for (let t = 0; t < tries; t++) {
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * isle.radius * 0.92;
    const x = isle.x + Math.cos(a) * r, y = isle.y + Math.sin(a) * r * isle.squash;
    const h = world.heightAt(x, y);
    if (h >= minH && h <= maxH) return { x, y, h };
  }
  return null;
}

function dressWorld(world, rng, noise) {
  const { islands } = world;
  const bySize = islands.slice().sort((a, b) => b.radius * b.peak - a.radius * a.peak);

  // Spawn on a friendly grand island near the centre-south, town and boat beside it.
  const centre = { x: WORLD_SIZE / 2, y: WORLD_SIZE * 0.58 };
  const home = bySize.slice(0, 14).sort((a, b) =>
    dist(a.x, a.y, centre.x, centre.y) - dist(b.x, b.y, centre.x, centre.y))[0];
  home.biome = 'meadow';
  world.homeIsland = home;

  // 12 great beacons on tall, spread-out islands; the home beacon starts dark too.
  const beaconIsles = [];
  const candidates = bySize.slice(0, 44);
  for (const isle of candidates) {
    if (beaconIsles.length >= BEACON_COUNT) break;
    if (beaconIsles.every((b) => dist(b.x, b.y, isle.x, isle.y) > 1050)) beaconIsles.push(isle);
  }
  for (const isle of candidates) {
    if (beaconIsles.length >= BEACON_COUNT) break;
    if (!beaconIsles.includes(isle)) beaconIsles.push(isle);
  }
  if (!beaconIsles.includes(home)) beaconIsles[beaconIsles.length - 1] = home;
  beaconIsles.forEach((isle, i) => {
    const summit = islandSummit(world, isle);
    world.beacons.push({
      id: i, islandId: isle.id, x: summit.x, y: summit.y, lit: false,
      name: isle.name + ' Beacon',
    });
  });
  world.beacons.sort((a, b) => dist(a.x, a.y, home.x, home.y) - dist(b.x, b.y, home.x, home.y));
  world.beacons.forEach((b, i) => { b.id = i; });

  // Towns on grand islands, each with houses, a dock and villagers.
  const townIsles = bySize.slice(0, 16).filter((isle) => isle.radius > 190).slice(0, 10);
  if (!townIsles.includes(home)) townIsles.push(home);
  const townNames = rng.shuffle(TOWN_B.slice());
  townIsles.forEach((isle, ti) => {
    const shore = shorePoint(world, isle, Math.atan2(WORLD_SIZE / 2 - isle.y, WORLD_SIZE / 2 - isle.x));
    const town = {
      id: ti, islandId: isle.id,
      name: (rng.pick(TOWN_A) + ' ' + townNames[ti % townNames.length]).trim(),
      x: shore.x, y: shore.y, houses: [], dock: null,
    };
    const houseCount = isle === home ? 9 : rng.int(5, 9);
    for (let i = 0; i < houseCount; i++) {
      const a = (i / houseCount) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const r = rng.range(46, 118);
      const hx = town.x + Math.cos(a) * r, hy = town.y + Math.sin(a) * r * 0.8;
      if (world.heightAt(hx, hy) < 0.03) continue;
      town.houses.push({
        x: hx, y: hy, w: rng.range(30, 46), h: rng.range(24, 34),
        roof: rng.pick(['#b5523c', '#8a5a3b', '#5d7d8a', '#a03d4e', '#c47b3a']),
        wall: rng.pick(['#f2e3c2', '#e8d5ae', '#f6ecd8', '#dfc9a0']),
        seed: rng.next(),
      });
    }
    town.dock = { x: shore.waterX, y: shore.waterY, angle: Math.atan2(shore.waterY - shore.y, shore.waterX - shore.x), townId: ti };
    world.docks.push(town.dock);
    world.towns.push(town);
    for (let v = 0; v < rng.int(2, 4); v++) {
      world.villagers.push({
        x: town.x + rng.range(-70, 70), y: town.y + rng.range(-50, 50),
        homeX: town.x, homeY: town.y, hue: rng.pick(['#c65d3d', '#3d7dc6', '#57a05a', '#c6a03d', '#8a5fc0']),
        phase: rng.range(0, 9), tx: town.x, ty: town.y, wait: rng.range(0, 3),
      });
    }
  });
  const homeTown = world.towns.find((t) => t.islandId === home.id) || world.towns[0];
  world.homeTown = homeTown;
  // Spawn on solid ground near the town square, boat in deep water off the dock.
  world.spawn = { x: homeTown.x, y: homeTown.y };
  outer: for (let r = 0; r <= 130; r += 13) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = homeTown.x + Math.cos(a) * r, y = homeTown.y + Math.sin(a) * r;
      if (world.heightAt(x, y) > 0.05) { world.spawn = { x, y }; break outer; }
    }
  }
  world.boatSpawn = { x: homeTown.dock.x, y: homeTown.dock.y, angle: homeTown.dock.angle };
  for (let r = 40; r <= 320; r += 20) {
    const x = homeTown.dock.x + Math.cos(homeTown.dock.angle) * r;
    const y = homeTown.dock.y + Math.sin(homeTown.dock.angle) * r;
    world.boatSpawn = { x, y, angle: homeTown.dock.angle };
    if (world.heightAt(x, y) < -0.05) break;
  }

  // Landmarks: one on many islands, never twice the same kind in a row nearby.
  islands.forEach((isle, i) => {
    if (isle.radius < 120 || rng.chance(0.34)) return;
    const kind = LANDMARK_KINDS[i % LANDMARK_KINDS.length];
    const spot = kind === 'waterfall' || kind === 'arch'
      ? shorePoint(world, isle, rng.range(0, Math.PI * 2))
      : landPoint(world, rng, isle, 0.12, 1.4) || islandSummit(world, isle);
    world.landmarks.push({
      id: world.landmarks.length, kind, islandId: isle.id, x: spot.x, y: spot.y,
      name: isle.name + ' ' + LANDMARK_LABEL[kind], visited: false, seed: rng.next(),
    });
  });

  // Chests with star shards, and 24 hidden relics for the chart-keepers.
  islands.forEach((isle) => {
    const chestSpot = landPoint(world, rng, isle, 0.05, 1.2, 24);
    if (chestSpot && rng.chance(0.72)) {
      world.chests.push({ x: chestSpot.x, y: chestSpot.y, islandId: isle.id, opened: false, shards: rng.int(1, 3), seed: rng.next() });
    }
  });
  const relicIsles = rng.shuffle(islands.slice()).slice(0, 24);
  relicIsles.forEach((isle, i) => {
    const spot = landPoint(world, rng, isle, 0.08, 1.4, 40) || islandSummit(world, isle);
    world.relics.push({ id: i, x: spot.x, y: spot.y, islandId: isle.id, found: false, seed: rng.next() });
  });

  // Decor: trees, pines, palms, rocks, flowers, grass tufts, crystals, cacti.
  for (const isle of islands) {
    const density = Math.floor(isle.radius * isle.radius / 720);
    for (let i = 0; i < density; i++) {
      const p = landPoint(world, rng, isle, 0.035, 1.5, 8);
      if (!p) continue;
      const roll = rng.next();
      let kind = 'tree';
      if (p.h > 0.78) kind = roll < 0.6 ? 'rock' : 'pine';
      else if (isle.biome === 'desert') kind = roll < 0.34 ? 'cactus' : roll < 0.62 ? 'rock' : 'tuft';
      else if (isle.biome === 'crystal') kind = roll < 0.4 ? 'crystal' : roll < 0.75 ? 'tree' : 'tuft';
      else if (isle.biome === 'volcanic') kind = roll < 0.55 ? 'rock' : roll < 0.8 ? 'dead-tree' : 'tuft';
      else if (p.h < 0.09) kind = roll < 0.45 ? 'palm' : roll < 0.75 ? 'tuft' : 'flower';
      else kind = roll < 0.52 ? 'tree' : roll < 0.66 ? 'pine' : roll < 0.82 ? 'tuft' : roll < 0.93 ? 'flower' : 'rock';
      world.decor.push({ x: p.x, y: p.y, kind, biome: isle.biome, s: rng.range(0.75, 1.35), seed: rng.next() });
    }
  }
  world.decor.sort((a, b) => a.y - b.y);

  // Thorn sprites guard the wilder islands; gulls circle the harbours.
  for (const isle of islands) {
    if (isle === home) continue;
    const count = isle.radius > 200 ? rng.int(2, 4) : rng.int(0, 2);
    for (let i = 0; i < count; i++) {
      const p = landPoint(world, rng, isle, 0.05, 1.1, 30);
      if (!p) continue;
      world.sprites.push({
        x: p.x, y: p.y, homeX: p.x, homeY: p.y, islandId: isle.id,
        hp: 2, state: 'idle', phase: rng.range(0, 9), vx: 0, vy: 0, hurt: 0, seed: rng.next(),
      });
    }
  }
  for (let i = 0; i < 42; i++) {
    const isle = rng.pick(islands);
    world.birds.push({
      cx: isle.x + rng.range(-160, 160), cy: isle.y + rng.range(-160, 160),
      r: rng.range(70, 220), speed: rng.range(0.12, 0.3) * (rng.chance(0.5) ? 1 : -1),
      phase: rng.range(0, 9), height: rng.range(46, 96),
    });
  }
  void noise;
}
