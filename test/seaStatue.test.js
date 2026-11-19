import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, resolveScenario, cloneScene, placeBoxes } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS } from '../src/sim/materials.js';
import { EnemyAI } from '../src/ai/enemies.js';
import { COLOSSUS, COLOSSUS_SITE, SEA_Y, dragonIsleHeight } from '../src/models/fantasyIsland.js';
import { MODELS } from '../src/models/index.js';
import { GROUPS } from '../src/editor/editor.js';

/**
 * The sea colossus (src/fantasyWorld.js colossusPlace, models/seaColossus.js): a stone giant on
 * a rock in the sea off the great forest's west coast, a causeway out to it from a waystone on
 * the beach.
 */
const fw = SCENARIOS.fantasy;
const S = COLOSSUS_SITE;
const P = COLOSSUS;
let built = null;
/** The place, built once (world frame of the place: x, z from its origin, y from its floor). */
function place() {
  built ??= createSimulation({ ...cloneScene(fw), zone: 'colossus', noFire: true });
  return built;
}
const loc = ([x, z]) => [x - P.origin[0], z - P.origin[2]];
const matName = (w, i) => (w.mat[i] ? MATERIALS[w.mat[i]].name : null);
/** The topmost solid at (x, z) of the place under y0: { y (its top), mat }. */
function topAt(w, x, z, y0 = w.size[1]) {
  for (let y = y0 - w.h / 2; y > 0; y -= w.h) {
    const i = w.voxelAt(x, y, z);
    if (i >= 0 && w.mat[i]) return { y: Math.floor(y / w.h) * w.h + w.h, mat: matName(w, i) };
  }
  return null;
}

test('the colossus: a place of the Fantasy world of its own, its alias, a model in the editor', () => {
  assert.ok(fw.zones.colossus, 'the place');
  assert.deepEqual(resolveScenario('colossus'), { scenario: 'fantasy', zone: 'colossus' });
  for (const k of ['seaColossus', 'causeway', 'waystone']) {
    assert.ok(MODELS[k], `${k}: a model`);
    assert.ok(GROUPS.some(([, ks]) => ks.includes(k)), `${k}: in the editor`);
  }
  // in the open, overlapping no other place (west of the great forest)
  const boxes = placeBoxes(fw).filter((b) => !b.schematic);
  const me = boxes.find((b) => b.name === 'colossus');
  for (const b of boxes) if (b !== me) assert.ok(![0, 1, 2].every((k) => me.min[k] < b.max[k] && b.min[k] < me.max[k]), `colossus / ${b.name}`);
  // a coarse grid, its own swell (a fresher wind off the open west)
  assert.equal(fw.zones.colossus.world.h, 0.5);
  assert.ok(fw.zones.colossus.weather.windSpeed > fw.weather.windSpeed);
});

test('the place builds: small and quick (most of it sea)', { timeout: 5 * 60 * 1000 }, () => {
  const t0 = performance.now();
  const sim = place();
  const ms = performance.now() - t0;
  const w = sim.world;
  assert.ok(w.nx * w.ny * w.nz < 1.6e6, `${w.nx}×${w.ny}×${w.nz} cells`);
  assert.ok(w.sea && Math.abs(w.sea.level - (SEA_Y - P.origin[1])) < 1e-9, 'the open sea round it');
  assert.ok(ms < 60000, `built in ${ms.toFixed(0)} ms`);
  // its beacon and the waystone's fire: lights
  assert.ok(w.heaters.some((h) => h.label === 'beacon' && h.light), "the giant's torch");
  assert.ok(w.heaters.some((h) => h.label === 'torch' && h.light), "the waystone's fire");
});

test('the statue stands in the sea at its depth: solid stone, its rock reaching under the water from the sea floor', () => {
  const w = place().world;
  const sea = w.sea.level;
  const [sx, sz] = loc(S.statue);
  // the sea's depth there (the land's: the place's voxels and the ground drawn round it alike)
  assert.ok(Math.abs(dragonIsleHeight(...S.statue) + S.bed) < 0.05, `${dragonIsleHeight(...S.statue).toFixed(2)} m`);
  assert.ok(S.bed >= 6, 'deep enough for the swell to break on it');
  // 80–150 m out from the beach's waterline
  const out = S.shore - S.statue[0];
  assert.ok(out >= 80 && out <= 150, `${out} m out`);
  assert.ok(dragonIsleHeight(S.shore + 0.5, S.axis) > 0 && dragonIsleHeight(S.shore - 0.5, S.axis) < 0, 'the waterline');
  // the giant: sandstone, 25–40 m over the sea at its crown and torch
  let n = 0;
  let top = 0;
  let rockLo = Infinity;
  let rockHi = -Infinity;
  let rockN = 0;
  let foot = Infinity;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    const m = matName(w, i);
    const x = (i % w.nx) * w.h;
    const y = (Math.floor(i / w.nx) % w.ny) * w.h;
    const z = Math.floor(i / (w.nx * w.ny)) * w.h;
    const r = Math.hypot(x - sx, z - sz);
    if (m === 'sandstone') {
      n++;
      top = Math.max(top, y + w.h);
      assert.ok(r < 8, 'the giant on its pedestal');
      foot = Math.min(foot, y);
    }
    if (m === 'hillRock' && r < S.rock * 1.4) {
      rockN++;
      rockLo = Math.min(rockLo, y);
      rockHi = Math.max(rockHi, y + w.h);
    }
  }
  assert.ok(n > 2000, `${n} voxels of stone`);
  assert.ok(top - sea > 25 && top - sea < 40, `${(top - sea).toFixed(1)} m over the sea`);
  assert.ok(foot > sea + 2, 'standing over the waves, on its ledge');
  assert.ok(rockN > 5000, `${rockN} voxels of rock`);
  assert.ok(rockLo < sea - S.bed + 0.6, `its rock from the sea floor (${(rockLo - sea).toFixed(1)} m)`);
  assert.ok(rockHi > sea + 1, 'up out of the water');
  // solid all through the waterline: round the statue, rock or dressed stone at the still level
  let wall = 0;
  for (let a = 0; a < 32; a++) {
    const t = (a / 32) * Math.PI * 2;
    for (let r = 0; r <= S.rock * 0.8; r += 0.5) {
      const i = w.voxelAt(sx + Math.cos(t) * r, sea - 0.25, sz + Math.sin(t) * r);
      if (i < 0 || !w.mat[i]) break;
      if (r >= S.rock * 0.8 - 0.25) wall++;
    }
  }
  assert.ok(wall >= 30, `${wall}/32 rays solid from the centre out at the waterline`);
});

test('the waystone stands on the beach at the head of the causeway; you come ashore there', () => {
  const sim = place();
  const w = sim.world;
  const sea = w.sea.level;
  const zd = fw.zones.colossus;
  const ws = zd.objects.find((o) => o.type === 'waystone');
  assert.ok(ws, 'the waystone');
  const g = topAt(w, ws.x + 1.2, ws.z);
  assert.equal(g.mat, 'beachSand', 'on the sand');
  assert.ok(g.y - sea > -0.01 && g.y - sea < 1, `just over the sea (${(g.y - sea).toFixed(2)} m)`);
  // the causeway starts by it, out to sea
  assert.ok(Math.abs(ws.z - loc([S.shore, S.axis])[1]) < 4 && Math.abs(ws.x - loc([S.shore, S.axis])[0]) < 5);
  // its walk-in start by it, facing out to the statue (-x)
  assert.ok(sim.spawn && Math.hypot(sim.spawn.p[0] - ws.x, sim.spawn.p[2] - ws.z) < 3, 'you come ashore at the waystone');
  assert.ok(Math.cos(sim.spawn.yaw) < -0.9, 'facing the statue');
});

test('the causeway leads from the beach out to the landing on the rock, wadeable all the way, steps up to the ledge', { timeout: 5 * 60 * 1000 }, () => {
  const sim = place();
  const w = sim.world;
  const sea = w.sea.level;
  const [lx, z0] = loc([S.landing, S.axis]);
  const [bx] = loc([S.shore, S.axis]);
  // its top all the way: under the still sea by no more than a wader's depth, or just over it
  for (let x = lx + 0.25; x < bx; x += 0.5) {
    const t = topAt(w, x, z0, sea + 2);
    assert.ok(t, `ground at ${x}`);
    assert.ok(t.y >= sea - 0.6 && t.y <= sea + 0.6, `at ${(x + P.origin[0]).toFixed(1)}: its top ${(t.y - sea).toFixed(2)} m from the sea`);
  }
  // and the sea either side of it deeper than that (it is a causeway, not a beach)
  const side = topAt(w, (lx + bx) / 2, z0 + 6, sea + 2);
  assert.ok(side.y < sea - 2, `beside it: ${(side.y - sea).toFixed(1)} m`);
  // a man walks it: the guards' path finding (ai/enemies.js: wades water to 0.6 m, climbs a step of a voxel)
  const ai = new EnemyAI(sim);
  const from = [sim.spawn.p[0], topAt(w, sim.spawn.p[0], sim.spawn.p[2], sea + 3).y, sim.spawn.p[2]];
  const [sx, sz] = loc(S.statue);
  const ledgeX = sx + 6; // (the top of the steps, at the ledge round the giant's feet)
  const ledge = topAt(w, ledgeX, sz, sea + 6);
  assert.ok(ledge.y - sea > 2.5 && ledge.y - sea < 4, `the ledge ${(ledge.y - sea).toFixed(2)} m over the sea`);
  const path = ai.findPath(from, [ledgeX, ledge.y, sz], 40000);
  assert.ok(path, 'a path');
  const end = path[path.length - 1];
  assert.ok(Math.hypot(end[0] - ledgeX, end[2] - sz) < 1 && Math.abs(end[1] - ledge.y) < 0.3, `reaches the ledge (ends at ${end.map((v) => v.toFixed(1))})`);
  // along the causeway (not swimming: the path keeps to it), wading at most ankle deep
  let wet = 0;
  for (const [x, y, z] of path) {
    if (x > lx && x < bx) assert.ok(Math.abs(z - z0) < 2, `on the causeway at ${x.toFixed(1)}`);
    const d = ai.waterAt(x, z, y);
    if (d) {
      wet++;
      assert.ok(d.depth <= 0.6, `${d.depth.toFixed(2)} m deep`);
    }
  }
  assert.ok(wet > 50, 'the causeway is awash: waded');
});

test('the signposts join it to the great forest both ways', { timeout: 5 * 60 * 1000 }, () => {
  const w = place().world;
  const back = w.portals.find((p) => p.to === 'greatForest');
  assert.ok(back && back.kind === 'road', 'the path back up the point');
  const gf = createSimulation({ ...cloneScene(fw), zone: 'greatForest', noFire: true }).world;
  const there = gf.portals.find((p) => p.to === 'colossus');
  assert.ok(there && there.kind === 'road', 'the great forest: a path out to it');
  // the forest's sign at its west edge, where the point leaves the coast
  assert.ok(there.p[0] < 8 && Math.abs(there.p[2] + fw.zones.greatForest.origin[2] - S.axis) < 1);
});
