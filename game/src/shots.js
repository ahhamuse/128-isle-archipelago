// shots.js — deterministic screenshot scenes (?shot=cover|sail|map|beacon).
// Each stages real gameplay state — Wren mid-voyage with HUD, route and chart —
// so the four screenshots are honest renders of the game being played.

import { chartIsland, refreshObjective, showBanner } from './state.js';
import { dist } from './rng.js';

function chartNear(state, x, y, radius) {
  for (const isle of state.world.islands) {
    if (dist(isle.x, isle.y, x, y) < radius) {
      state.charted.add(isle.id);
      isle.charted = true;
    }
  }
}

function lightSomeBeacons(state, count) {
  state.world.beacons.forEach((beacon, i) => { beacon.lit = i < count; });
  state.beaconsLit = count;
}

export function applyShot(state, shot) {
  const { world, player, boat } = state;
  state.mode = 'play';
  state.time = 42;

  if (shot === 'cover') {
    // Golden hour on the home island: town and harbour below, dark beacon
    // above, Wren mid-stride on the route with a sprite closing in.
    const beacon = world.beacons[0];
    const town = world.homeTown;
    lightSomeBeacons(state, 1); // home beacon lit; the route leads to the next
    chartNear(state, town.x, town.y, 1500);
    player.x = (town.x + beacon.x) / 2 + 60;
    player.y = (town.y + beacon.y) / 2 + 120;
    if (world.heightAt(player.x, player.y) <= 0.02) {
      player.x = town.x + 90;
      player.y = town.y - 40;
    }
    player.facing = Math.atan2(beacon.y - player.y, beacon.x - player.x);
    player.moving = true;
    player.swing = 0.55;
    boat.x = world.boatSpawn.x;
    boat.y = world.boatSpawn.y;
    boat.aboard = false;
    state.shards = 4;
    state.dayTime = 0.72;
    const sprite = world.sprites[0];
    if (sprite) {
      // Stage the sprite on solid ground a short hop from Wren.
      outer: for (const r of [104, 132, 84, 160]) {
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const x = player.x + Math.cos(a) * r, y = player.y + Math.sin(a) * r;
          if (world.heightAt(x, y) > 0.05) { sprite.x = x; sprite.y = y; break outer; }
        }
      }
      sprite.state = 'chase';
      sprite.hp = 2;
    }
    state.camera.x = player.x - 40;
    state.camera.y = player.y - 30;
    showBanner(state, world.homeIsland.name, 'Island charted · ' + state.charted.size + ' of 128');
    state.banner.t = 1.1;
    refreshObjective(state);
    return true;
  }

  if (shot === 'sail') {
    // Under sail between islands at midday, cargo aboard, route to the next port.
    lightSomeBeacons(state, 3);
    const from = world.towns[0];
    const dest = world.towns.slice().sort((a, b) =>
      dist(from.x, from.y, b.x, b.y) - dist(from.x, from.y, a.x, a.y))[2] || world.towns[1];
    state.cargo = { fromTown: from.id, toTown: dest.id, reward: 5 };
    state.cargoRuns = 2;
    boat.x = from.dock.x + Math.cos(from.dock.angle) * 330;
    boat.y = from.dock.y + Math.sin(from.dock.angle) * 330;
    // Nudge into open water with islands in frame on both sides.
    for (let r = 0; r <= 420; r += 30) {
      const x = boat.x + Math.cos(from.dock.angle) * r;
      const y = boat.y + Math.sin(from.dock.angle) * r;
      if (world.heightAt(x, y) < -0.12) { boat.x = x; boat.y = y; break; }
    }
    boat.angle = Math.atan2(dest.dock.y - boat.y, dest.dock.x - boat.x);
    boat.speed = 240;
    boat.aboard = true;
    player.x = boat.x;
    player.y = boat.y;
    for (let i = 1; i <= 7; i++) {
      boat.wake.push({
        x: boat.x - Math.cos(boat.angle) * i * 34,
        y: boat.y - Math.sin(boat.angle) * i * 34,
        t: i * 0.16, ttl: 1.6,
      });
    }
    chartNear(state, boat.x, boat.y, 1700);
    state.shards = 6;
    state.dayTime = 0.46;
    state.camera.x = boat.x + Math.cos(boat.angle) * 60;
    state.camera.y = boat.y + Math.sin(boat.angle) * 40;
    state.camera.zoom = 0.82;
    refreshObjective(state);
    return true;
  }

  if (shot === 'map') {
    // The full chart, half the sea inked in, route drawn to the next beacon.
    lightSomeBeacons(state, 5);
    chartNear(state, world.homeTown.x, world.homeTown.y, 1950);
    player.x = world.homeTown.x + 300;
    player.y = world.homeTown.y - 200;
    boat.x = player.x;
    boat.y = player.y;
    boat.aboard = true;
    boat.angle = -0.7;
    state.shards = 7;
    state.relicsFound = 9;
    state.landmarksSeen = 14;
    state.cargoRuns = 3;
    state.spritesBonked = 11;
    state.dayTime = 0.5;
    state.mode = 'map';
    refreshObjective(state);
    return true;
  }

  if (shot === 'beacon') {
    // Nightfall at a lit beacon: beams turning, town windows warm below.
    lightSomeBeacons(state, 8);
    const beacon = world.beacons[7];
    const isle = world.islands[beacon.islandId];
    chartNear(state, beacon.x, beacon.y, 1900);
    player.x = beacon.x + 86;
    player.y = beacon.y + 118;
    if (world.heightAt(player.x, player.y) <= 0.02) {
      player.x = beacon.x + 40;
      player.y = beacon.y + 60;
    }
    player.facing = Math.atan2(beacon.y - player.y, beacon.x - player.x);
    player.moving = false;
    boat.x = world.boatSpawn.x;
    boat.y = world.boatSpawn.y;
    boat.aboard = false;
    state.shards = 3;
    state.dayTime = 0.9;
    state.camera.x = beacon.x + 24;
    state.camera.y = beacon.y + 30;
    state.toast = null;
    showBanner(state, beacon.name + ' lit!', '8 of 12 beacons burning · ' + isle.name);
    state.banner.t = 1.0;
    refreshObjective(state);
    return true;
  }

  return false;
}
