// test.mjs — headless verification of the generated archipelago.
// Run: node test.mjs   (exits non-zero on the first broken promise)

import { generateWorld, ISLAND_COUNT, BEACON_COUNT, WORLD_SIZE } from './game/src/world.js';
import { newGame, refreshObjective } from './game/src/state.js';

let checks = 0;
function ok(cond, label) {
  checks += 1;
  if (!cond) {
    console.error('FAIL: ' + label);
    process.exit(1);
  }
  console.log('ok ' + checks + ' - ' + label);
}

for (const seed of [20261225, 7, 123456]) {
  const world = generateWorld(seed);
  ok(world.islands.length === ISLAND_COUNT, `seed ${seed}: exactly 128 islands`);
  ok(new Set(world.islands.map((i) => i.name)).size === ISLAND_COUNT, `seed ${seed}: island names unique`);
  ok(world.beacons.length === BEACON_COUNT, `seed ${seed}: exactly 12 beacons`);
  ok(new Set(world.beacons.map((b) => b.islandId)).size === BEACON_COUNT, `seed ${seed}: beacons on distinct islands`);
  ok(world.towns.length >= 8, `seed ${seed}: at least 8 harbour towns (${world.towns.length})`);
  ok(world.docks.length === world.towns.length, `seed ${seed}: every town has a dock`);
  ok(world.landmarks.length >= 40, `seed ${seed}: landmarks scattered (${world.landmarks.length})`);
  ok(world.relics.length === 24, `seed ${seed}: 24 tide relics`);
  ok(world.chests.length >= 60, `seed ${seed}: chests to open (${world.chests.length})`);
  ok(world.decor.length > 3600, `seed ${seed}: a dressed world (${world.decor.length} decor)`);
  ok(world.sprites.length > 60, `seed ${seed}: thorn sprites guard the isles (${world.sprites.length})`);
  ok(world.heightAt(world.spawn.x, world.spawn.y) > 0.02, `seed ${seed}: spawn stands on land`);
  ok(world.heightAt(world.boatSpawn.x, world.boatSpawn.y) < -0.01, `seed ${seed}: boat floats in deep water`);
  for (const beacon of world.beacons) {
    if (!(world.heightAt(beacon.x, beacon.y) > 0.25)) {
      ok(false, `seed ${seed}: beacon ${beacon.name} on high land`);
    }
    if (!(beacon.x > 0 && beacon.x < WORLD_SIZE && beacon.y > 0 && beacon.y < WORLD_SIZE)) {
      ok(false, `seed ${seed}: beacon ${beacon.name} inside the world`);
    }
  }
  ok(true, `seed ${seed}: every beacon on high land inside the world`);
  // Every island must actually rise from the sea somewhere near its centre.
  let risen = 0;
  for (const isle of world.islands) {
    let best = -Infinity;
    for (let a = 0; a < 12; a++) {
      for (const r of [0, 0.3, 0.6]) {
        const h = world.heightAt(isle.x + Math.cos(a) * isle.radius * r, isle.y + Math.sin(a) * isle.radius * r);
        if (h > best) best = h;
      }
    }
    if (best > 0.05) risen += 1;
  }
  ok(risen === ISLAND_COUNT, `seed ${seed}: all 128 islands rise from the sea (${risen})`);
  // Determinism: same seed, same sea.
  const again = generateWorld(seed);
  ok(again.islands[5].x === world.islands[5].x && again.beacons[3].x === world.beacons[3].x,
    `seed ${seed}: generation is deterministic`);
}

const state = newGame(20261225);
ok(state.charted.size === 1, 'home island starts charted');
ok(state.objective && state.objective.kind === 'beacon', 'first objective is the nearest beacon');
state.cargo = { fromTown: 0, toTown: 1, reward: 4 };
refreshObjective(state);
ok(state.objective.kind === 'cargo', 'cargo overrides the beacon route');
state.cargo = null;
state.world.beacons.forEach((b) => { b.lit = true; });
state.beaconsLit = BEACON_COUNT;
refreshObjective(state);
ok(state.objective.kind === 'home', 'all lit: route leads home');

console.log('\nAll ' + checks + ' checks passed. The archipelago holds water.');
