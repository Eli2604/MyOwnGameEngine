import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { meshChunk, RELAX } from '../src/render/mesher.js';
import { PBR, PBR_NAMES, PBR_LAYERS } from '../src/render/pbr.js';
import { BAKE_FRAG } from '../src/render/pbrBake.js';
import { streetLayer } from '../src/render/worldSurface.js';
import { segTapers, barkGeometry, BARK_ROUND_M } from '../src/render/trees.js';
import { GroundFogPass, FogBankRenderer, GROUND_FOG } from '../src/render/weatherZones.js';
import { BLOOM_CLAMP } from '../src/render/post.js';
import { voxelDecals } from '../src/render/decals.js';
import { QUALITY_PRESETS } from '../src/render/quality.js';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';

// The AAA polish (PLAN3 phase AV): the trunks round and tapered into each other, the terraces
// relaxed into slopes, the fog banks a volume, the fire's light and the bloom held, the city's
// streets as asphalt and paving, its windows glass, its decals from its voxels.

/** The top surface's heights against the best line through them (x in, y out): rms and worst. */
function fitOf(m) {
  const xs = [], ys = [];
  for (let v = 0; v < m.pos.length / 3; v++) {
    const x = m.pos[v * 3], z = m.pos[v * 3 + 2];
    if (z > 3 && z < 13 && x > 3 && x < 13 && m.nrm[v * 3 + 1] > 0.3) {
      xs.push(x);
      ys.push(m.pos[v * 3 + 1]);
    }
  }
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
  }
  const k = sxy / sxx;
  let r = 0, worst = 0;
  for (let i = 0; i < n; i++) {
    const e = ys[i] - (my + k * (xs[i] - mx));
    r += e * e;
    worst = Math.max(worst, Math.abs(e));
  }
  return { rms: Math.sqrt(r / n), worst, slope: k };
}

test('terraces of the smooth surface relaxed into their slope (no ledges); sharp walls left as they are', () => {
  assert.ok(RELAX > 1 && RELAX < 2);
  // a staircase of 2-voxel steps every 6: the cell-bound vertices were ~0.43 voxels off the slope
  const stairs = (x, y) => (y <= 2 + 2 * Math.floor(x / 6) ? 1 : 0);
  const f = fitOf(meshChunk(stairs, [0, 0, 0, 16, 16, 16], { h: 1 }));
  assert.ok(f.rms < 0.15 && f.worst < 0.3, `rms ${f.rms.toFixed(3)} worst ${f.worst.toFixed(3)}`);
  assert.ok(Math.abs(f.slope - 1 / 3) < 0.03, `the slope kept: ${f.slope}`);
  // a wall (sharp) keeps its face where the voxels' is
  const wall = meshChunk((x, y, z) => (x >= 5 && x < 9 && y < 14 ? 1 : 0), [0, 0, 0, 16, 16, 16], { sharpOf: () => 1, h: 1 });
  for (let v = 0; v < wall.pos.length / 3; v++) {
    const x = wall.pos[v * 3];
    if (wall.pos[v * 3 + 1] > 2 && wall.pos[v * 3 + 1] < 12) assert.ok(Math.abs(x - 5) < 0.06 || Math.abs(x - 9) < 0.06 || (x > 5 && x < 9), `wall x ${x}`);
  }
  // chunks meshed apart agree where they meet (the relaxing reads only the margin both have)
  const hill = (x, y, z) => (y <= 3 + Math.floor((x + z) / 3) % 7 ? 1 : 0);
  const A = meshChunk(hill, [0, 0, 0, 16, 16, 16], { h: 1 }), B = meshChunk(hill, [16, 0, 0, 32, 16, 16], { h: 1 });
  const at = (m) => {
    const out = new Map();
    for (let v = 0; v < m.pos.length / 3; v++) if (m.cell[v * 3] === 15) out.set(`${m.cell[v * 3 + 1]},${m.cell[v * 3 + 2]}`, [m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]]);
    return out;
  };
  const a = at(A), b = at(B);
  let shared = 0;
  for (const [k, p] of a) {
    const q = b.get(k);
    if (!q) continue;
    shared++;
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(p[c] - q[c]) < 1e-5, `the seam's vertex ${k}`);
  }
  assert.ok(shared > 10, `${shared} shared`);
});

test('trunks: each segment tapers to the one carrying on from it (no step), round close by', async () => {
  // a trunk of three, the middle one narrower, a branch off sideways, a tip
  const segs = [
    { a: [0, 0, 0], b: [0, 2, 0], r: 0.5 },
    { a: [0, 2, 0], b: [0, 4, 0], r: 0.3 },
    { a: [0, 2, 0], b: [1.5, 2.6, 0], r: 0.4 },
    { a: [0, 4, 0], b: [0, 5, 0], r: 0.2 },
  ];
  const t = segTapers(segs, 0.25);
  assert.ok(Math.abs(t[0] - 0.3 / 0.5) < 1e-6, `the trunk to the one going on up: ${t[0]} (not the wider branch going off sideways)`);
  assert.ok(Math.abs(t[1] - 0.2 / 0.3) < 1e-6);
  assert.ok(Math.abs(t[3] - 0.55) < 1e-6, 'a tip');
  for (const v of t) assert.ok(v >= 0.3 && v <= 1);
  // the unit segment: open, foot at 0 (radius 1), top at 1 (0.82: batched, the shader tapers it from that)
  const g = barkGeometry(16);
  g.computeBoundingBox();
  assert.ok(Math.abs(g.boundingBox.min.y) < 1e-6 && Math.abs(g.boundingBox.max.y - 1) < 1e-6 && Math.abs(g.boundingBox.max.x - 1) < 1e-6 && Math.abs(Math.hypot(g.attributes.position.getX(0), g.attributes.position.getZ(0)) - 0.82) < 1e-6 && g.attributes.position.getY(0) > 0.99);
  assert.equal(g.index.count / 3, 32);
  // batched: the bark's per-instance taper, 16 sides close by and 8 far off (one draw either way)
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { TreeRenderer } = await import('../src/render/trees.js');
  const sim = createSimulation({ world: { size: [20, 9, 20], h: 0.25, ground: 'soil' }, weather: { ambient: 15 }, objects: [{ type: 'tree', params: { species: 'oak', height: 6, crownRadius: 2 }, x: 10, z: 10 }], noFire: true });
  const R = new TreeRenderer(new THREE.Group());
  R.setWorld(sim.world);
  R.update(0, [10, 2, 12]);
  const b = R.batches[0];
  const it = b.members[0];
  const S = b.bark.geometry.attributes.aLeafS.array;
  for (let k = 0; k < it.taper.length; k++) assert.ok(Math.abs(S[k] - it.taper[k]) < 1e-6, 'the bark carries its tapers');
  assert.equal(b.bark.geometry.attributes.position.count, barkGeometry(16).attributes.position.count, 'round close by');
  R.update(0.1, [10, 2, 10 + 300]);
  assert.equal(b.bark.geometry.attributes.position.count, barkGeometry(8).attributes.position.count, '8 sides far off');
  assert.ok(BARK_ROUND_M > 0);
  // low quality: never the 16
  R.roundBark = false;
  R.update(0.2, [10, 2, 12]);
  assert.equal(b.bark.geometry.attributes.position.count, barkGeometry(8).attributes.position.count);
  assert.equal(QUALITY_PRESETS.low.roundBark, false);
  assert.equal(QUALITY_PRESETS.high.roundBark, true);
});

test('the fog bank a volume in the post-processing: thick at the ground, thinner up, the points hidden', () => {
  const w = new World({ size: [40, 10, 40], h: 1 });
  for (let x = 0; x < 40; x++) for (let z = 0; z < 40; z++) for (let y = 0; y < 2; y++) w.setVoxel(w.idx(x, y, z), MAT.soil);
  w.rebuildLists();
  w.weatherZones = [{ c: [20, 2, 20], across: [1, 0, 0], params: { width: 30, depth: 20, edge: 4, fog: 0.5, fogHeight: 6 } }];
  const root = new THREE.Group();
  const F = new FogBankRenderer(root);
  F.setWorld(w);
  assert.ok(F.points && F.groundTex, 'the points (no post-processing) and the ground map');
  GROUND_FOG.on = true; // (off by default for now: render/weatherZones.js)
  const pass = new GroundFogPass();
  const cam = new THREE.PerspectiveCamera(60, 1.5, 0.1, 500);
  cam.position.set(20, 3, 0);
  cam.updateMatrixWorld();
  assert.equal(F.updatePass(pass, true, cam, root, 1, new THREE.Color(0.7, 0.7, 0.7), 12), true);
  assert.ok(pass.enabled && !F.points.visible);
  const U = pass.uniforms;
  assert.equal(U.uN.value, 1);
  assert.deepEqual([U.uZ.value[0].x, U.uZ.value[0].y], [20, 20]);
  assert.equal(U.uZ3.value[0].z, 2, "the bank over the zone's highest ground");
  assert.ok(Math.abs(U.uCamL.value.z) < 1e-6);
  // without the post-processing: the points, the pass off
  assert.equal(F.updatePass(pass, false, cam, root, 1, null), false);
  assert.ok(!pass.enabled && F.points.visible);
  // no fog in the zone: nothing
  w.weatherZones[0].params.fog = -1;
  F.setWorld(w);
  assert.equal(F.updatePass(pass, true, cam, root, 1, null), false);
  assert.ok(!pass.enabled);
  assert.ok(QUALITY_PRESETS.low.fogSteps < QUALITY_PRESETS.high.fogSteps);
});

test("the fire's light and the bloom held: a few hot voxels light their patch, not the view", async () => {
  // the bloom's bright pass: only what is over the threshold, each pixel's share clamped
  assert.ok(BLOOM_CLAMP > 1 && BLOOM_CLAMP < 10);
  const src = (await import('node:fs')).readFileSync(new URL('../src/render/post.js', import.meta.url), 'utf8');
  assert.match(src, /softBloom\(this\.bloom\)/);
  const view = (await import('node:fs')).readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  const { FIRE_NEAR } = await import('../src/render/view.js').catch(() => ({ FIRE_NEAR: Number(view.match(/FIRE_NEAR = ([\d.]+)/)?.[1]) }));
  assert.ok(FIRE_NEAR >= 1 && FIRE_NEAR <= 3, `${FIRE_NEAR}`);
  assert.match(view, /FIRE_NEAR \* day \* near \*\* 1\.6/);
});

test("the city: concrete laid as roads drawn as asphalt, as pavements as paving; its windows dark glass that mirrors", () => {
  for (const n of ['asphalt', 'paving']) {
    assert.ok(PBR_NAMES.includes(n), n);
    assert.ok(new RegExp(`#elif LAYER == ${PBR[n]}\\b`).test(BAKE_FRAG), `${n} baked`);
    assert.equal(PBR_LAYERS[PBR[n]].decal, 0, 'what lies on the ground takes no decals');
  }
  const c = (rgb) => rgb.map((v) => v * 255);
  // the streets' colours (library/models/cityStreets.json): asphalt [0.2, 0.2, 0.22], pavement [0.6, 0.58, 0.55]
  assert.equal(streetLayer(PBR.concrete, ...c([0.2, 0.2, 0.22]), 1, 0.5), PBR.asphalt);
  assert.equal(streetLayer(PBR.concrete, ...c([0.2, 0.2, 0.22]), 0, 0.5), PBR.asphalt, "a road's edge too");
  assert.equal(streetLayer(PBR.concrete, ...c([0.6, 0.58, 0.55]), 1, 0.5), PBR.paving);
  assert.equal(streetLayer(PBR.concrete, ...c([0.6, 0.58, 0.55]), 0, 0.5), PBR.concrete, 'not its kerb face');
  assert.equal(streetLayer(PBR.concrete, ...c([0.6, 0.58, 0.55]), 1, 12), PBR.gravel, 'a flat roof: ballast gravel, not paving');
  assert.equal(streetLayer(PBR.concrete, ...c([0.2, 0.2, 0.22]), 1, 12), PBR.gravel, 'a dark flat roof: gravel, not asphalt');
  assert.equal(streetLayer(PBR.concrete, ...c([0.62, 0.62, 0.6]), 1, 0.5), PBR.concrete, "a building's slab (grey, not warm)");
  assert.equal(streetLayer(PBR.concrete, ...c([0.79, 0.77, 0.73]), 0, 3), PBR.concrete, 'an office wall');
  // a lawn (soil coloured green: library/models/cityStreets.json) as grass; brown soil as it is
  assert.equal(streetLayer(PBR.soil, ...c([0.36, 0.42, 0.26]), 1, 0), PBR.grass);
  assert.equal(streetLayer(PBR.soil, ...c([0.45, 0.33, 0.22]), 1, 0), PBR.soil);
  assert.equal(streetLayer(PBR.brick, ...c([0.2, 0.2, 0.2]), 1, 0), PBR.brick);
  const glass = PBR_LAYERS[PBR.glass];
  assert.ok(glass.base[0] < 0.5, 'glass dark, not a white blob');
  assert.match(BAKE_FRAG, /#elif LAYER == 19[\s\S]*?s\.m = 0\.6/);
});

test("the city's decals from its voxels: grime under the windows, a longer run under the walls' tops", () => {
  const w = new World({ size: [20, 14, 20], h: 1 });
  for (let x = 0; x < 20; x++) for (let z = 0; z < 20; z++) w.setVoxel(w.idx(x, 0, z), MAT.concrete);
  // a block 8 m high, brick, a window (two panes high) in its south face
  for (let x = 5; x < 15; x++) for (let z = 5; z < 15; z++) for (let y = 1; y < 9; y++) if (x === 5 || x === 14 || z === 5 || z === 14) w.setVoxel(w.idx(x, y, z), MAT.brick);
  for (const y of [4, 5]) w.setVoxel(w.idx(9, y, 14), MAT.glass);
  w.rebuildLists();
  const d = voxelDecals(w, null, 3);
  assert.ok(d, 'a map');
  // in front of the window (south of z = 15): its sill at 4 m, its head at 6 m
  const k = d.cellOf(9.5, 15.2);
  assert.equal(d.e1[k * 4], 4);
  assert.equal(d.e2[k * 4], 6);
  // the wall's top: the eaves' run from 9 m, all along it
  const k2 = d.cellOf(6.5, 15.2);
  assert.equal(d.e1[k2 * 4 + 2], 9);
  assert.equal(d.e1[k2 * 4], 0, 'no sill where there is no window');
  d.dispose();
});

test("the night's ground not black under the image-based light: the hemisphere's share kept whole by night, 40 % by day", async () => {
  const { iblHemiShare } = await import('../src/render/view.js');
  assert.equal(iblHemiShare(1), 0.4);
  assert.equal(iblHemiShare(0), 1);
  assert.ok(iblHemiShare(0.5) > 0.4 && iblHemiShare(0.5) < 1);
  assert.equal(iblHemiShare(undefined), 0.4, 'no sky clock: day');
  const src = (await import('node:fs')).readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  assert.match(src, /hemi\.intensity = hemiWas \* iblHemiShare\(this\.dayF\)/);
});
