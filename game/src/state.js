// state.js — the voyage: player, boat, chart, beacons, cargo runs and quests.
// The quest chain always names a route: light the next beacon, with cargo
// deliveries and relic hunts woven between harbours for star shards.

import { generateWorld, BEACON_COUNT } from './world.js';
import { dist } from './rng.js';

export function newGame(seed = 20261225) {
  const world = generateWorld(seed);
  const state = {
    seed,
    world,
    mode: 'title', // title | play | map | help | won
    time: 0, // seconds of play
    dayTime: 0.34, // 0 dawn .. 0.5 noon .. 1 midnight-ish; golden at ~0.72
    player: {
      x: world.spawn.x, y: world.spawn.y, vx: 0, vy: 0,
      facing: -Math.PI / 2, moving: false, swimming: false,
      hearts: 5, maxHearts: 5, stamina: 1, swing: 0, swingCd: 0, hurt: 0,
      name: 'Wren the Chartkeeper',
    },
    boat: {
      x: world.boatSpawn.x, y: world.boatSpawn.y, angle: world.boatSpawn.angle,
      speed: 0, aboard: false, wake: [],
    },
    camera: { x: world.spawn.x, y: world.spawn.y, zoom: 1 },
    shards: 2,
    charted: new Set([world.homeIsland.id]),
    beaconsLit: 0,
    relicsFound: 0,
    landmarksSeen: 0,
    cargo: null, // {fromTown, toTown, reward}
    cargoRuns: 0,
    spritesBonked: 0,
    banner: null, // {title, sub, t}
    toast: null, // {text, t}
    prompt: null, // contextual "[E] ..." line
    objective: null,
    particles: [],
    floaters: [],
    discoveredIslandId: world.homeIsland.id,
    won: false,
    muted: false,
  };
  world.homeIsland.charted = true;
  refreshObjective(state);
  return state;
}

export function nextBeacon(state) {
  return state.world.beacons.find((b) => !b.lit) || null;
}

// The route the HUD, compass, minimap and world dots all point along.
export function refreshObjective(state) {
  const { world, player } = state;
  if (state.cargo) {
    const town = world.towns[state.cargo.toTown];
    state.objective = {
      kind: 'cargo', x: town.dock.x, y: town.dock.y,
      label: 'Deliver the cargo to ' + town.name,
      detail: 'Reward ' + state.cargo.reward + ' star shards',
    };
    return state.objective;
  }
  const beacon = nextBeacon(state);
  if (beacon) {
    const isle = world.islands[beacon.islandId];
    state.objective = {
      kind: 'beacon', x: beacon.x, y: beacon.y,
      label: 'Light ' + beacon.name + ' (' + (state.beaconsLit + 1) + ' of ' + BEACON_COUNT + ')',
      detail: state.shards >= 1
        ? 'On ' + isle.name + ' — bring 1 star shard'
        : 'You need a star shard: open chests, bonk thorn sprites, run cargo',
    };
    return state.objective;
  }
  state.objective = {
    kind: 'home', x: world.homeTown.x, y: world.homeTown.y,
    label: 'Every beacon burns — sail home to ' + world.homeTown.name,
    detail: 'The archipelago is charted and lit',
  };
  void player;
  return state.objective;
}

export function objectiveDistance(state) {
  if (!state.objective) return 0;
  const p = state.boat.aboard ? state.boat : state.player;
  return Math.round(dist(p.x, p.y, state.objective.x, state.objective.y) / 10);
}

export function showBanner(state, title, sub) {
  state.banner = { title, sub, t: 0 };
}
export function showToast(state, text) {
  state.toast = { text, t: 0 };
}

export function burst(state, x, y, colour, count = 16, speed = 90) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 34,
      life: 0, ttl: 0.55 + Math.random() * 0.7, colour, r: 2 + Math.random() * 3.4,
    });
  }
}
export function floater(state, x, y, text, colour = '#ffe9a8') {
  state.floaters.push({ x, y, text, colour, t: 0 });
}

export function chartIsland(state, isle) {
  if (!isle || state.charted.has(isle.id)) return false;
  state.charted.add(isle.id);
  isle.charted = true;
  showBanner(state, isle.name, 'Island charted · ' + state.charted.size + ' of 128');
  return true;
}

// A cargo run from the harbour you are standing in to a farther one.
export function offerCargo(state, town) {
  const { world } = state;
  const others = world.towns.filter((t) => t.id !== town.id);
  others.sort((a, b) => dist(town.x, town.y, b.x, b.y) - dist(town.x, town.y, a.x, a.y));
  const dest = others[Math.min(others.length - 1, 1 + (state.cargoRuns % 3))];
  const reward = 2 + Math.round(dist(town.x, town.y, dest.x, dest.y) / 900);
  state.cargo = { fromTown: town.id, toTown: dest.id, reward };
  refreshObjective(state);
  showToast(state, 'Cargo aboard: sail it to ' + dest.name + ' for ' + reward + ' shards');
  return state.cargo;
}
