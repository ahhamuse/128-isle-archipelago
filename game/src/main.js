// main.js — the voyage loop: walking, swimming, sailing, bonking thorn
// sprites, charting islands, lighting beacons and running cargo between
// harbours, across a 128-isle archipelago that fits in one seed.

import { newGame, refreshObjective, nextBeacon, showBanner, showToast, burst, floater, chartIsland, offerCargo } from './state.js';
import { makeRenderer } from './render.js';
import { drawHud, drawFullMap, drawTitle, drawHelp, drawWon } from './hud.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { applyShot } from './shots.js';
import { clamp, dist, angleLerp } from './rng.js';
import { WORLD_SIZE, BEACON_COUNT } from './world.js';

const canvas = document.getElementById('game');
const renderer = makeRenderer(canvas);
const input = makeInput(canvas);
const audio = makeAudio();
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261225;
let state = newGame(seed);
const shot = params.get('shot');
if (shot) applyShot(state, shot);
else {
  // Title backdrop: the home harbour at golden hour, boat waiting.
  state.camera.x = state.world.homeTown.x;
  state.camera.y = state.world.homeTown.y - 60;
  state.dayTime = 0.7;
}

const DAY_LENGTH = 420; // seconds per full day
let last = performance.now();
let gullTimer = 6;

function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  update(dt);
  render();
  input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function render() {
  renderer.drawWorld(state);
  if (state.mode === 'play') drawHud(renderer, state);
  else if (state.mode === 'map') { drawHud(renderer, state); drawFullMap(renderer, state); }
  else if (state.mode === 'title') drawTitle(renderer, state);
  else if (state.mode === 'help') { drawHud(renderer, state); drawHelp(renderer, state); }
  else if (state.mode === 'won') { drawHud(renderer, state); drawWon(renderer, state); }
}

function update(dt) {
  state.time += dt;
  if (state.banner) {
    state.banner.t += dt;
    if (state.banner.t > 3.6) state.banner = null;
  }
  if (state.toast) {
    state.toast.t += dt;
    if (state.toast.t > 4.2) state.toast = null;
  }
  updateParticles(dt);
  if (shot) return; // staged screenshot scene: hold the pose, keep the light moving
  updateVillagers(dt);

  if (state.mode === 'title') {
    state.camera.x += Math.sin(state.time * 0.07) * 14 * dt;
    if (input.justPressed('enter', ' ') || input.mouse.clicked) {
      audio.unlock();
      state.mode = 'play';
      state.dayTime = 0.36;
      showBanner(state, state.world.homeTown.name, 'Light the 12 beacons · your boat waits at the dock');
      audio.sail();
    }
    return;
  }
  if (state.mode === 'map') {
    if (input.justPressed('m', 'escape', 'tab')) state.mode = 'play';
    return;
  }
  if (state.mode === 'help') {
    if (input.justPressed('h', 'escape')) state.mode = 'play';
    return;
  }
  if (state.mode === 'won') {
    if (input.justPressed('enter')) state.mode = 'play';
    if (input.justPressed('r')) {
      state = newGame(seed + Math.floor(Math.random() * 100000));
      state.mode = 'play';
    }
    return;
  }

  // play
  state.dayTime = (state.dayTime + dt / DAY_LENGTH) % 1;
  if (input.justPressed('m', 'tab')) { state.mode = 'map'; return; }
  if (input.justPressed('h')) { state.mode = 'help'; return; }
  if (input.justPressed('n')) {
    state.muted = !state.muted;
    audio.setMuted(state.muted);
    showToast(state, state.muted ? 'Sound off' : 'Sound on');
  }
  audio.unlock();

  if (state.boat.aboard) updateSailing(dt);
  else updateWalking(dt);
  updateSprites(dt);
  updateDiscovery();
  updatePromptAndInteract();
  updateCamera(dt);

  gullTimer -= dt;
  if (gullTimer <= 0) {
    gullTimer = 7 + Math.random() * 10;
    audio.gull();
  }
}

function updateWalking(dt) {
  const p = state.player;
  const axis = input.axis();
  const h = state.world.heightAt(p.x, p.y);
  p.swimming = h <= 0.005;
  const sprinting = input.held('shift') && p.stamina > 0.02 && !p.swimming;
  let speed = p.swimming ? 74 : sprinting ? 272 : 178;
  if (h > 0.55) speed *= 0.78; // steep climbs
  p.moving = axis.x !== 0 || axis.y !== 0;
  if (p.moving) {
    p.facing = angleLerp(p.facing, Math.atan2(axis.y, axis.x), clamp(dt * 14, 0, 1));
    if (sprinting) p.stamina = clamp(p.stamina - dt * 0.32, 0, 1);
  }
  if (!sprinting) p.stamina = clamp(p.stamina + dt * 0.2, 0, 1);
  const nx = clamp(p.x + axis.x * speed * dt, 30, WORLD_SIZE - 30);
  const ny = clamp(p.y + axis.y * speed * dt, 30, WORLD_SIZE - 30);
  // Very steep rock faces block; everything else is walkable or swimmable.
  if (state.world.heightAt(nx, ny) < 1.02 || h >= 1.02) { p.x = nx; p.y = ny; }
  else if (state.world.heightAt(nx, p.y) < 1.02) p.x = nx;
  else if (state.world.heightAt(p.x, ny) < 1.02) p.y = ny;

  p.swingCd = Math.max(0, p.swingCd - dt);
  p.swing = Math.max(0, p.swing - dt * 3.4);
  p.hurt = Math.max(0, p.hurt - dt);
  if ((input.justPressed(' ') || input.mouse.clicked) && p.swingCd <= 0) swingSword();
}

function swingSword() {
  const p = state.player;
  // Aim at the mouse when clicking, otherwise swing the way Wren faces.
  if (input.mouse.clicked) {
    const wx = state.camera.x + (input.mouse.x - canvas.width / 2) / state.camera.zoom;
    const wy = state.camera.y + (input.mouse.y - canvas.height / 2) / state.camera.zoom;
    p.facing = Math.atan2(wy - p.y, wx - p.x);
  }
  p.swing = 1;
  p.swingCd = 0.38;
  audio.swing();
  for (const sp of state.world.sprites) {
    if (sp.hp <= 0) continue;
    const d = dist(p.x, p.y, sp.x, sp.y);
    if (d > 74) continue;
    let da = Math.atan2(sp.y - p.y, sp.x - p.x) - p.facing;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    if (Math.abs(da) > 1.25) continue;
    sp.hp -= 1;
    sp.hurt = 0.3;
    sp.x += Math.cos(p.facing) * 34;
    sp.y += Math.sin(p.facing) * 34;
    if (sp.hp <= 0) {
      state.spritesBonked += 1;
      state.shards += 1;
      burst(state, sp.x, sp.y - 14, '#a8e063', 20, 120);
      burst(state, sp.x, sp.y - 14, '#ffd166', 10, 80);
      floater(state, sp.x, sp.y - 44, '+1 star shard');
      audio.bonk();
      audio.shard();
      refreshObjective(state);
    } else {
      burst(state, sp.x, sp.y - 14, '#c9a0dc', 8, 80);
      audio.bonk();
    }
  }
  // Swinging also shakes fruit and shards from crystal clusters nearby.
  for (const relic of state.world.relics) {
    if (!relic.found && dist(p.x, p.y, relic.x, relic.y) < 46) collectRelic(relic);
  }
}

function updateSailing(dt) {
  const boat = state.boat;
  const axis = input.axis();
  const turn = (input.held('a', 'arrowleft') ? -1 : 0) + (input.held('d', 'arrowright') ? 1 : 0);
  boat.angle += turn * dt * (0.85 + Math.min(0.5, Math.abs(boat.speed) / 420));
  const thrust = (input.held('w', 'arrowup') ? 1 : 0) - (input.held('s', 'arrowdown') ? 0.55 : 0);
  const wind = 0.82 + Math.sin(state.time * 0.13) * 0.18;
  boat.speed += thrust * 190 * wind * dt;
  boat.speed -= boat.speed * 0.55 * dt; // water drag
  boat.speed = clamp(boat.speed, -90, 335);
  const nx = clamp(boat.x + Math.cos(boat.angle) * boat.speed * dt, 30, WORLD_SIZE - 30);
  const ny = clamp(boat.y + Math.sin(boat.angle) * boat.speed * dt, 30, WORLD_SIZE - 30);
  if (state.world.heightAt(nx, ny) < -0.015) {
    boat.x = nx; boat.y = ny;
  } else {
    // Ran aground: bleed speed, nudge back to deep water.
    if (Math.abs(boat.speed) > 130) {
      showToast(state, 'Shallows! Ease off and turn for deep water');
      audio.splash();
    }
    boat.speed *= 0.32;
    boat.x -= Math.cos(boat.angle) * 6;
    boat.y -= Math.sin(boat.angle) * 6;
  }
  state.player.x = boat.x;
  state.player.y = boat.y;
  state.player.facing = boat.angle;
  if (Math.abs(boat.speed) > 60 && Math.random() < dt * 14) {
    boat.wake.push({
      x: boat.x - Math.cos(boat.angle) * 30,
      y: boat.y - Math.sin(boat.angle) * 30,
      t: 0, ttl: 1.6,
    });
  }
  for (const w of boat.wake) w.t += dt;
  boat.wake = boat.wake.filter((w) => w.t < w.ttl);
  void axis;
}

function updateSprites(dt) {
  const p = state.player;
  for (const sp of state.world.sprites) {
    if (sp.hp <= 0) continue;
    sp.hurt = Math.max(0, sp.hurt - dt);
    const d = dist(p.x, p.y, sp.x, sp.y);
    const aggro = !state.boat.aboard && d < 215 && state.world.heightAt(p.x, p.y) > 0;
    sp.state = aggro ? 'chase' : 'idle';
    let tx, ty, speed;
    if (aggro) {
      tx = p.x; ty = p.y; speed = 104;
    } else {
      const wander = Math.sin(state.time * 0.4 + sp.phase * 3);
      tx = sp.homeX + Math.cos(sp.phase + state.time * 0.16) * 56;
      ty = sp.homeY + Math.sin(sp.phase * 2 + state.time * 0.13) * 44;
      speed = 34 + wander * 8;
    }
    const dd = dist(sp.x, sp.y, tx, ty);
    if (dd > 6) {
      const nx = sp.x + ((tx - sp.x) / dd) * speed * dt;
      const ny = sp.y + ((ty - sp.y) / dd) * speed * dt;
      if (state.world.heightAt(nx, ny) > 0.01) { sp.x = nx; sp.y = ny; }
    }
    if (aggro && d < 40 && p.hurt <= 0) {
      p.hearts -= 1;
      p.hurt = 1.1;
      burst(state, p.x, p.y - 24, '#d64550', 12, 90);
      floater(state, p.x, p.y - 58, 'Ouch!', '#ff9aa5');
      audio.hurt();
      const away = Math.atan2(p.y - sp.y, p.x - sp.x);
      p.x += Math.cos(away) * 42;
      p.y += Math.sin(away) * 42;
      if (p.hearts <= 0) respawn();
    }
  }
}

function respawn() {
  const p = state.player;
  p.hearts = p.maxHearts;
  p.x = state.world.homeTown.x + 26;
  p.y = state.world.homeTown.y + 34;
  state.boat.aboard = false;
  state.boat.x = state.world.boatSpawn.x;
  state.boat.y = state.world.boatSpawn.y;
  state.boat.speed = 0;
  showBanner(state, 'Washed up in ' + state.world.homeTown.name, 'The harbour folk patched you up. The beacons still wait.');
  audio.splash();
}

function updateVillagers(dt) {
  for (const v of state.world.villagers) {
    v.wait -= dt;
    const d = dist(v.x, v.y, v.tx, v.ty);
    v.moving = d > 8;
    if (v.moving) {
      v.facing = Math.atan2(v.ty - v.y, v.tx - v.x);
      const nx = v.x + ((v.tx - v.x) / d) * 52 * dt;
      const ny = v.y + ((v.ty - v.y) / d) * 52 * dt;
      if (state.world.heightAt(nx, ny) > 0.02) { v.x = nx; v.y = ny; }
      else v.wait = 0;
    } else if (v.wait <= 0) {
      v.wait = 1.5 + Math.random() * 3.5;
      v.tx = v.homeX + (Math.random() - 0.5) * 190;
      v.ty = v.homeY + (Math.random() - 0.5) * 140;
    }
  }
}

function updateDiscovery() {
  const p = state.boat.aboard ? state.boat : state.player;
  const isle = state.world.islandAt(p.x, p.y);
  if (isle && chartIsland(state, isle)) audio.chart();
  // Sailing close also charts an island's outline.
  if (state.boat.aboard) {
    const near = state.world.nearestIsland(p.x, p.y);
    if (near && dist(p.x, p.y, near.x, near.y) < near.radius + 150) {
      if (chartIsland(state, near)) audio.chart();
    }
  }
  for (const lm of state.world.landmarks) {
    if (!lm.visited && dist(state.player.x, state.player.y, lm.x, lm.y) < 120) {
      lm.visited = true;
      state.landmarksSeen += 1;
      showToast(state, 'Landmark: ' + lm.name);
      burst(state, lm.x, lm.y - 40, '#ffe9a8', 12, 70);
    }
  }
  for (const relic of state.world.relics) {
    if (!relic.found && !state.boat.aboard && dist(state.player.x, state.player.y, relic.x, relic.y) < 40) {
      collectRelic(relic);
    }
  }
}

function collectRelic(relic) {
  relic.found = true;
  state.relicsFound += 1;
  state.shards += 2;
  burst(state, relic.x, relic.y - 18, '#aee9ff', 22, 110);
  floater(state, relic.x, relic.y - 52, 'Relic! +2 shards', '#aee9ff');
  showToast(state, 'A tide relic hums in your satchel (' + state.relicsFound + '/24)');
  audio.shard();
  refreshObjective(state);
}

// One contextual interaction at a time, nearest first; E does it.
function currentInteraction() {
  const { world, player: p, boat } = state;
  const options = [];
  if (boat.aboard) {
    // Leaving the boat needs a shore or dock within reach.
    let bestShore = null;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      for (const r of [54, 84, 118]) {
        const x = boat.x + Math.cos(a) * r, y = boat.y + Math.sin(a) * r;
        if (world.heightAt(x, y) > 0.03) {
          const d = dist(boat.x, boat.y, x, y);
          if (!bestShore || d < bestShore.d) bestShore = { x, y, d };
        }
      }
    }
    if (bestShore) {
      options.push({
        d: bestShore.d, prompt: '[E] Step ashore',
        act() {
          boat.aboard = false;
          boat.speed = 0;
          p.x = bestShore.x; p.y = bestShore.y;
          audio.splash();
          checkCargoDelivery();
        },
      });
    }
    return options.sort((a, b) => a.d - b.d)[0] || null;
  }

  const boatDist = dist(p.x, p.y, boat.x, boat.y);
  if (boatDist < 150) {
    options.push({
      d: boatDist, prompt: '[E] Board your boat — W to sail, A/D to steer',
      act() {
        boat.aboard = true;
        p.x = boat.x; p.y = boat.y;
        audio.sail();
        showToast(state, 'Fair winds. Follow the gold route dots.');
      },
    });
  }
  const beacon = nextBeacon(state);
  for (const b of world.beacons) {
    const d = dist(p.x, p.y, b.x, b.y);
    if (d > 96) continue;
    if (!b.lit) {
      options.push({
        d,
        prompt: state.shards >= 1
          ? '[E] Light ' + b.name + ' (1 star shard)'
          : b.name + ' is dark — bring a star shard',
        act() {
          if (state.shards < 1) { showToast(state, 'No star shards. Chests, sprites and cargo runs provide.'); return; }
          lightBeacon(b);
        },
      });
    } else if (b === beacon) {
      options.push({ d, prompt: b.name + ' burns bright', act() {} });
    }
  }
  for (const chest of world.chests) {
    if (chest.opened) continue;
    const d = dist(p.x, p.y, chest.x, chest.y);
    if (d > 72) continue;
    options.push({
      d, prompt: '[E] Open the weathered chest',
      act() {
        chest.opened = true;
        state.shards += chest.shards;
        burst(state, chest.x, chest.y - 18, '#ffd166', 24, 120);
        floater(state, chest.x, chest.y - 54, '+' + chest.shards + ' star shards');
        audio.chest();
        refreshObjective(state);
      },
    });
  }
  for (const town of world.towns) {
    const d = dist(p.x, p.y, town.dock.x, town.dock.y);
    if (d > 190) continue;
    if (state.cargo && state.cargo.toTown === town.id) {
      options.push({
        d, prompt: '[E] Deliver the cargo to ' + town.name,
        act: () => checkCargoDelivery(true),
      });
    } else if (!state.cargo) {
      options.push({
        d: d + 40, prompt: '[E] Take a cargo run from ' + town.name,
        act() {
          offerCargo(state, town);
          audio.chart();
        },
      });
    }
    const healDist = dist(p.x, p.y, town.x, town.y);
    if (healDist < 170 && p.hearts < p.maxHearts) {
      options.push({
        d: healDist + 60, prompt: '[E] Rest at ' + town.name + ' (restore hearts)',
        act() {
          p.hearts = p.maxHearts;
          burst(state, p.x, p.y - 30, '#a8e063', 16, 70);
          showToast(state, 'Rested and fed. Hearts restored.');
          audio.shard();
        },
      });
    }
  }
  return options.sort((a, b) => a.d - b.d)[0] || null;
}

function checkCargoDelivery(force = false) {
  if (!state.cargo) return;
  const town = state.world.towns[state.cargo.toTown];
  const p = state.player;
  if (!force && dist(p.x, p.y, town.dock.x, town.dock.y) > 260) return;
  const reward = state.cargo.reward;
  state.cargo = null;
  state.cargoRuns += 1;
  state.shards += reward;
  burst(state, town.dock.x, town.dock.y - 30, '#ffd166', 26, 120);
  floater(state, p.x, p.y - 60, 'Cargo delivered +' + reward + ' shards');
  showBanner(state, 'Cargo delivered', town.name + ' thanks you · +' + reward + ' star shards');
  audio.chest();
  refreshObjective(state);
}

function lightBeacon(beacon) {
  beacon.lit = true;
  state.shards -= 1;
  state.beaconsLit += 1;
  burst(state, beacon.x, beacon.y - 104, '#ffd166', 42, 170);
  burst(state, beacon.x, beacon.y - 104, '#ff9a5c', 24, 120);
  audio.beacon();
  if (state.beaconsLit >= BEACON_COUNT) {
    state.won = true;
    showBanner(state, 'Every beacon burns!', 'Sail home, Chartkeeper');
    refreshObjective(state);
    setTimeout(() => { if (state.mode === 'play') state.mode = 'won'; }, 2600);
    audio.win();
  } else {
    showBanner(state, beacon.name + ' lit!', state.beaconsLit + ' of ' + BEACON_COUNT + ' beacons burning');
    refreshObjective(state);
  }
}

function updatePromptAndInteract() {
  const interaction = currentInteraction();
  state.prompt = interaction ? interaction.prompt : null;
  if (interaction && input.justPressed('e')) interaction.act();
}

function updateCamera(dt) {
  const target = state.boat.aboard ? state.boat : state.player;
  const lookAhead = state.boat.aboard ? 130 : 46;
  const facing = state.boat.aboard ? state.boat.angle : state.player.facing;
  const tx = target.x + Math.cos(facing) * lookAhead;
  const ty = target.y + Math.sin(facing) * lookAhead * 0.7;
  const k = clamp(dt * 3.4, 0, 1);
  state.camera.x += (tx - state.camera.x) * k;
  state.camera.y += (ty - state.camera.y) * k;
  const targetZoom = state.boat.aboard ? 0.82 : 1;
  state.camera.zoom += (targetZoom - state.camera.zoom) * clamp(dt * 2, 0, 1);
}

function updateParticles(dt) {
  for (const p of state.particles) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 130 * dt;
    p.vx *= 0.985;
  }
  state.particles = state.particles.filter((p) => p.life < p.ttl);
  for (const f of state.floaters) f.t += dt;
  state.floaters = state.floaters.filter((f) => f.t < 1.7);
}
