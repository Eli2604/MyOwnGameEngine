import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildSuvMesh, SUV_OBJECT } from '../src/rig/suvMesh.js';
import { buildCarMesh, CAR_OBJECT } from '../src/rig/vehicleMeshes.js';
import { loadObjectFiles } from '../src/render/objectFiles.js';
import { crashDamage, stepCarParts } from '../src/sim/suvParts.js';
import { crushAll, dimsOf, CRUSH_PER_DV } from '../src/sim/crashDeform.js';
import { crashGlass, windscreenThrough, GLASS_DV } from '../src/sim/crashGlass.js';
import { deformBody, hideTorn, pieceBox, cutGlass } from '../src/render/crashDamage.js';
import { CarRenderer } from '../src/render/cars.js';
import { modelDef } from '../src/files/modelFiles.js';
// (the car's parameters: its model file, public/library/models/car.json)
const car = modelDef('car');
import { worldObjectFiles } from '../src/render/objectFiles.js';
import '../src/render/cars.js';

// (the vehicles drawn from their library files, FEAT-200: read first, as main.js does before a scene opens)
await loadObjectFiles(worldObjectFiles());

/**
 * What a crash does to a vehicle's shape and glass (sim/crashDeform.js, sim/crashGlass.js,
 * render/crashDamage.js): the front crushed into its mesh by the depth the Δv gives, the rear
 * untouched, deeper with each crash; the windscreen shattered past its Δv or with a body through
 * it, the side windows burst into cubes; what came off flung with the blow; all laid on the mesh
 * once per crash, not each frame.
 */
// (the SUV and the plain car drawn from their files, FEAT-200: read first)
await loadObjectFiles([SUV_OBJECT, CAR_OBJECT]);

const SUV_SPEC = { L: 4.93, W: 1.98, H: 1.7, dyn: 'multibody', mass: 2100 };
const CAR_SPEC = { L: car.params.length.value, W: car.params.width.value, H: car.params.height.value, mass: 1400 };

/** A car (x 10, z 5, along +x) in a small world, a wall ahead at its nose. */
function wreck(spec, seats = []) {
  const w = { time: 0, events: [], carParts: [], shards: [] };
  const c = { x: 10, y: 0, z: 5, yaw: 0, vx: 0, vz: 0, spec: { ...spec }, world: w, seats, params: {}, label: 'car' };
  return { w, c, sim: { world: w } };
}
const wallHit = (c) => ({ p: [c.x + c.spec.L / 2, 0.6, c.z], n: [1, 0, 0] });

/** The mesh's vertices in the car's frame: [x, y, z][] (the visible ones only: those of what is still on it). */
function verts(m, visible = true) {
  m.body.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(m.group.matrixWorld).invert();
  const out = [];
  const v = new THREE.Vector3();
  m.body.traverse((o) => {
    if (!o.isMesh || (visible && !o.visible)) return;
    const p = o.geometry.attributes.position;
    const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < p.count; i++) out.push(v.fromBufferAttribute(p, i).applyMatrix4(M).toArray());
  });
  return out;
}
const front = (V) => V.reduce((a, p) => Math.max(a, p[0]), -Infinity);
const rear = (V) => V.reduce((a, p) => Math.min(a, p[0]), Infinity);

for (const [name, build, spec] of [['the SUV', buildSuvMesh, SUV_SPEC], ['the plain car', buildCarMesh, CAR_SPEC]]) {
  test(`${name}: a 40 km/h wall crushes its front by the crush depth, its rear untouched; a second crash deepens it`, () => {
    const { c } = wreck(spec);
    const m = build({});
    const dv = 11.3;
    const W = crashDamage(c, { dv, dir: 1, u0: dv, hit: wallHit(c) });
    // (its rest shape, its panels in the zone divided as the crush divides them: the same vertices)
    deformBody(m.body, { hits: W.hits.map((h) => ({ ...h, depth: 0, total: 0 })), dims: dimsOf(c) });
    const V0 = verts(m), A0 = verts(m, false);
    assert.ok(Math.abs(W.crush - CRUSH_PER_DV * dv) < 1e-9, `the crush ${W.crush.toFixed(2)} m`);
    deformBody(m.body, { hits: W.hits, dims: dimsOf(c) });
    hideTorn(m.body, W.torn.map((id) => pieceBox(id, dimsOf(c))));
    const V1 = verts(m), A1 = verts(m, false);
    const lost = front(V0) - front(V1);
    assert.ok(lost > W.crush * 0.85 && lost < W.crush + 0.15, `the nose back by ${lost.toFixed(2)} m (crush ${W.crush.toFixed(2)})`);
    assert.ok(Math.abs(rear(V1) - rear(V0)) < 1e-4, 'the tail where it was');
    // (the vertices at the rear exactly where they were; in the cabin hardly moved)
    const moved = (lo, hi) => {
      let most = 0;
      A0.forEach((p, i) => p[0] > lo && p[0] < hi && (most = Math.max(most, Math.hypot(p[0] - A1[i][0], p[1] - A1[i][1], p[2] - A1[i][2]))));
      return most;
    };
    assert.ok(moved(-9, -0.5) < 1e-3, 'nothing behind the cabin moved');
    assert.ok(moved(spec.L / 2 - 0.3, 9) > 0.3, 'the nose moved');
    // a flat wall: a flat face (the front's vertices within a few cm of one plane)
    const face = V1.filter((p) => p[0] > front(V1) - 0.1 && p[1] > 0.35 && p[1] < 0.8);
    assert.ok(face.length > 10, 'a crushed face');
    // the bonnet buckled up somewhere in the zone
    const zone = A0.map((p, i) => i).filter((i) => A0[i][0] > spec.L / 2 - 1.1 && A0[i][0] < spec.L / 2 - 0.3 && A0[i][1] > 0.55 * spec.H && A0[i][1] < 0.7 * spec.H && Math.abs(A0[i][2]) < 0.3);
    assert.ok(zone.reduce((a, i) => Math.max(a, A1[i][1] - A0[i][1]), 0) > 0.08, 'the bonnet tented up');
    // again, as hard: deeper (the energies add: √2 ×)
    const W2 = crashDamage(c, { dv, dir: 1, u0: dv, hit: wallHit(c) });
    assert.ok(Math.abs(W2.crush - CRUSH_PER_DV * dv * Math.SQRT2) < 1e-9, `deeper (${W2.crush.toFixed(2)} m)`);
    deformBody(m.body, { hits: W2.hits, dims: dimsOf(c) });
    const V2 = verts(m);
    const lost2 = front(V0) - front(V2);
    assert.ok(lost2 > lost + 0.12, `the nose further back (${lost2.toFixed(2)} m)`);
    assert.ok(Math.abs(rear(V2) - rear(V0)) < 1e-4, 'the tail still where it was');
  });
}

test('the crush of a point: rear and cabin untouched, the face flat on the wall, an offset blow its own side most', () => {
  const { c } = wreck(SUV_SPEC);
  const W = crashDamage(c, { dv: 10, dir: 1, u0: 10, hit: { p: [c.x + 2.47, 0.6, c.z - 0.8], n: [1, 0, 0] } });
  const D = dimsOf(c);
  const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-3);
  assert.ok(near(crushAll([-2.4, 0.6, 0.3], W.hits, D), [-2.4, 0.6, 0.3]), 'the tail');
  assert.ok(near(crushAll([-0.2, 1.2, 0.3], W.hits, D), [-0.2, 1.2, 0.3]), 'the cabin');
  const l = crushAll([2.46, 0.6, -0.8], W.hits, D), r = crushAll([2.46, 0.6, 0.8], W.hits, D);
  assert.ok(2.46 - l[0] > 2.46 - r[0] + 0.05, `the hit side further in (${(2.46 - l[0]).toFixed(2)} vs ${(2.46 - r[0]).toFixed(2)})`);
});

test('what comes off flies with the blow: the bumper and the headlights bounced back off the wall, the mirror on with the car; harder, faster', () => {
  const speeds = [];
  for (const dv of [11.3, 16]) {
    const { w, c } = wreck(SUV_SPEC);
    crashDamage(c, { dv, dir: 1, u0: dv, hit: wallHit(c) });
    const ids = w.carParts.map((q) => q.id);
    for (const id of ['bumperF', 'headlightL', 'headlightR', 'mirrorL']) assert.ok(ids.includes(id), `${id} off at ${dv} m/s (${ids})`);
    const B = w.carParts.find((q) => q.id === 'bumperF'), M = w.carParts.find((q) => q.id === 'mirrorL');
    assert.ok(B.v[0] < -0.5, `the bumper back off the wall (${B.v[0].toFixed(1)})`);
    assert.ok(M.v[0] > 3, `the mirror on (${M.v[0].toFixed(1)})`);
    assert.ok(w.carParts.every((q) => q.v[1] > 0.5), 'up');
    speeds.push(Math.max(...w.carParts.map((q) => Math.hypot(...q.v))));
    // they fall and come to rest on the ground
    for (let t = 0; t < 5; t += 0.02) stepCarParts(w, 0.02);
    assert.ok(w.carParts.every((q) => q.rest && q.p[1] < 0.3), 'down on the ground');
  }
  assert.ok(speeds[1] > speeds[0], 'a harder crash flings them faster');
  // a light bump: nothing off
  const { w, c } = wreck(CAR_SPEC);
  crashDamage(c, { dv: 4, dir: 1, u0: 4, hit: wallHit(c) });
  assert.equal(w.carParts.length, 0);
});

test('the windscreen: crazed by a head in a lighter crash, shattered in a hard one or with a body through it; the side windows into cubes', () => {
  const seats = (belted) => [{ at: [0.2, 0.6, -0.47], drive: true, who: { health: 100, belted } }, { at: [0.2, 0.6, 0.47], who: null }];
  // light, belted: whole
  let k = wreck(SUV_SPEC, seats(true));
  crashGlass(k.sim, k.c, { dv: 6, u0: 6, dir: 1, hit: wallHit(k.c) });
  assert.equal(k.c.windscreen, undefined, 'belted, a light one: whole');
  // light, unbelted: his head crazes it
  k = wreck(SUV_SPEC, seats(false));
  crashGlass(k.sim, k.c, { dv: GLASS_DV.burst + 1, u0: 6, dir: 1, hit: wallHit(k.c) });
  assert.equal(k.c.windscreen, 'burst');
  assert.equal(k.w.shards.length, 0, 'no glass off it');
  // hard: shattered, a web from the head's point, the side window on that side burst into cubes
  k = wreck(SUV_SPEC, seats(true));
  crashGlass(k.sim, k.c, { dv: 10, u0: 11.3, dir: 1, hit: { p: [k.c.x + 2.4, 0.6, k.c.z - 0.3], n: [1, 0, 0] } });
  assert.equal(k.c.windscreen, 'shattered');
  assert.ok(k.c.windscreenOpening && k.c.windscreenOpening.at[2] < 0, "the web on the driver's side");
  assert.ok(k.c.sideWindows?.FL === 'burst' && !k.c.sideWindows.FR, 'the side window on the hit side burst');
  const cubes = k.w.shards.filter((q) => q.kind === 'cube');
  assert.ok(cubes.length >= 800, `cubes (${cubes.length})`);
  assert.ok(cubes.every((q) => q.size < 0.02), 'small');
  assert.ok(cubes.reduce((s, q) => s + q.v[0], 0) / cubes.length > 2, 'flung on with the car');
  assert.ok(k.w.events.some((e) => e.type === 'impact' && e.kind === 'shatter'), 'the sound of it');
  // harder: both front side windows
  k = wreck(SUV_SPEC, seats(true));
  crashGlass(k.sim, k.c, { dv: GLASS_DV.sideBoth + 1, u0: 14, dir: 1, hit: wallHit(k.c) });
  assert.ok(k.c.sideWindows.FL && k.c.sideWindows.FR, 'both');
  // a body through a crazed one: shattered, torn open where he went
  k = wreck(CAR_SPEC, seats(false));
  crashGlass(k.sim, k.c, { dv: 7, u0: 8, dir: 1, hit: wallHit(k.c) });
  assert.equal(k.c.windscreen, 'burst');
  windscreenThrough(k.sim, k.c, [k.c.x + 1, 1.2, k.c.z - 0.3], [8, 1.5, 0]);
  assert.equal(k.c.windscreen, 'shattered');
  assert.ok(k.c.windscreenOpening.open && k.c.windscreenOpening.r > 0.25, 'open for him');
  assert.ok(k.c.ws.through);
  const crumbs = k.w.shards.filter((q) => q.kind === 'piece');
  assert.ok(crumbs.length > 100 && crumbs.reduce((s, q) => s + q.v[0], 0) / crumbs.length > 3, 'crumbs flying on with him');
});

test('the glass drawn: the side window gone from its frame, a hole in the windscreen', () => {
  const m = buildSuvMesh({});
  const glass = () => {
    let n = 0;
    m.body.traverse((o) => o.isMesh && o.material === m.glass[0].material && (n += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count));
    return n;
  };
  const n0 = glass();
  const cut = cutGlass(m, (p) => p.x > 0.05 && p.x < 0.99 && p.y > 1.0 && p.z < -0.6 && p.x < 0.95);
  assert.ok(cut > 10 && glass() < n0, `triangles gone (${cut})`);
});

test('drawn once per crash: the frames between do no deforming', () => {
  const R = new CarRenderer(new THREE.Group(), { assets: {} });
  const { w, c } = wreck(SUV_SPEC);
  w.cars = [c];
  w.enemies = [];
  c.body = { hidden: true, n: 1, s: { mat: [1] }, state: { char: [0] } };
  c.seats = [{ at: [0.2, 0.6, -0.47], drive: true, who: null }, { at: [0.2, 0.6, 0.47], who: null }];
  c.steer = 0;
  c.spinF = c.spinR = 0;
  R.setWorld(w);
  R.update(1 / 60);
  const m = R.items.get(c);
  let calls = 0;
  const real = R.damageLook.bind(R);
  R.damageLook = (...a) => (calls++, real(...a));
  crashDamage(c, { dv: 11.3, dir: 1, u0: 11.3, hit: wallHit(c) });
  R.update(1 / 60);
  assert.equal(calls, 1, 'laid on at the crash');
  const t = performance.now();
  for (let k = 0; k < 120; k++) {
    w.time += 1 / 60;
    R.update(1 / 60);
  }
  const per = (performance.now() - t) / 120;
  assert.equal(calls, 1, 'not again on the frames after');
  assert.ok(per < 8, `a frame's update ${per.toFixed(2)} ms`);
  assert.ok(m.bags?.length, 'the airbags out');
  // a second crash: once more
  crashDamage(c, { dv: 8, dir: 1, u0: 8, hit: wallHit(c) });
  R.update(1 / 60);
  assert.equal(calls, 2);
});
