import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCar } from '../src/sim/cars.js';
import { carToWorld } from '../src/sim/carPhysics.js';
import {
  mirrorLayout, mirrorsOf, mirrorPose, mirrorWorld, mirrorShows, driverEye, adjustMirror, foldMirrors, mirrorRayHit, strikeMirror,
  crashMirrors, stepCarMirrors, mirrorSurfaces, hasMirrors, MIRROR_BREAK, MIRROR_AIM, ROUND_SHARE, ROUND_MIN,
} from '../src/sim/carMirrors.js';
import { pickShard } from '../src/sim/glassHurt.js';
import { reflectLevel, planarRes, planarEvery, planBudget, reflectTier, Reflections, REFLECT_LEVELS } from '../src/render/reflections.js';
import { QUALITY_LEVELS } from '../src/render/quality.js';

// PLAN3 EQ: the cars' mirrors (sim/carMirrors.js, render/carMirrors.js) and every reflecting surface by
// distance (render/reflections.js).

const KINDS = {
  saloon: ['car', {}],
  suv: ['suv', {}],
  van: ['car', { length: 5.5, width: 2.1, height: 2.6 }],
  truck: ['car', { length: 7, width: 2.4, height: 3, heavy: true }],
  bus: ['car', { length: 11, width: 2.5, height: 3.1, heavy: true }],
};
const make = (k, o = {}) => {
  const [kind, params] = KINDS[k];
  return newCar(params, { x: 10, y: 0, z: 10, yaw: o.yaw ?? 0.4, kind, suv: kind === 'suv' });
};
const back = (c) => [-Math.cos(c.yaw), 0, Math.sin(c.yaw)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const world = (cars = []) => ({ time: 0, cars, events: [], shards: [], enemies: [] });

test('every car, SUV, van, truck and bus has its door mirrors out from its flanks, placed by its body; an inside one but in a truck; none on a bike or a tank', () => {
  for (const k of Object.keys(KINDS)) {
    const c = make(k);
    const L = mirrorLayout(c);
    const keys = L.map((q) => q.key).sort().join('');
    assert.equal(keys, k === 'truck' ? 'LR' : 'ILR', `${k}: ${keys}`);
    const W = c.spec.W;
    for (const q of L.filter((q) => q.key !== 'I')) {
      assert.ok(Math.abs(q.centre[2]) > W / 2 + 0.05, `${k} ${q.key} out from the flank (${q.centre[2].toFixed(2)} vs ${W / 2})`);
      assert.equal(Math.sign(q.centre[2]), q.key === 'L' ? -1 : 1, 'the left on the driver’s side');
      assert.ok(q.centre[0] > 0 && q.centre[0] < c.spec.L / 2 + 0.6, `${k} ${q.key} forward, by the A pillar (${q.centre[0].toFixed(2)})`);
      assert.ok(q.centre[1] > 0.9 && q.centre[1] < c.spec.H, `${k} ${q.key} at the belt (${q.centre[1].toFixed(2)})`);
    }
    const I = L.find((q) => q.key === 'I');
    if (I) assert.ok(Math.abs(I.centre[2]) < 0.01 && I.centre[1] > driverEye(c)[1] - 0.15, `${k}: the inside one under the windscreen's top`);
  }
  // bigger cars, bigger mirrors (the truck's and the bus's on long arms)
  const area = (k) => mirrorLayout(make(k))[0].w * mirrorLayout(make(k))[0].h;
  assert.ok(area('truck') > 2.5 * area('saloon') && area('van') > area('suv') && area('suv') > area('saloon'));
  assert.ok(mirrorLayout(make('bus'))[0].centre[0] > make('bus').spec.L / 2, 'the bus’s hang forward of its windscreen');
  assert.equal(hasMirrors(newCar({}, { kind: 'motorcycle' })), false);
  assert.equal(hasMirrors(newCar({}, { kind: 'tank' })), false);
  assert.equal(mirrorLayout(newCar({}, { kind: 'tank' })).length, 0);
});

test('aimed for the driver: from his eyes each shows behind (the door ones the lanes alongside, a little out); adjusted, folded', () => {
  for (const k of Object.keys(KINDS)) {
    const c = make(k);
    const eye = carToWorld(c, driverEye(c));
    for (const q of mirrorLayout(c)) {
      const r = mirrorShows(c, q.key, eye);
      assert.ok(dot(r, back(c)) > 0.95, `${k} ${q.key} shows behind (${dot(r, back(c)).toFixed(3)})`);
      if (q.key !== 'I') {
        // out to its own side
        const right = [Math.sin(c.yaw), 0, Math.cos(c.yaw)];
        assert.equal(Math.sign(dot(r, right)), q.key === 'L' ? -1 : 1, `${k} ${q.key} out to its side`);
      }
      // the normal faces the driver
      const P = mirrorWorld(c, q.key);
      assert.ok(dot(P.n, [eye[0] - P.centre[0], eye[1] - P.centre[1], eye[2] - P.centre[2]]) > 0, `${k} ${q.key} faces him`);
    }
  }
  const c = make('saloon');
  const eye = carToWorld(c, driverEye(c));
  const r0 = mirrorShows(c, 'L', eye);
  assert.ok(adjustMirror(c, 'L', 0.1, 0.05));
  const r1 = mirrorShows(c, 'L', eye);
  assert.ok(Math.acos(Math.min(1, dot(r0, r1))) > 0.15, 'turned 0.1 rad: the image swings ~twice that');
  assert.ok(r1[1] > r0[1], 'tilted up: it shows higher');
  adjustMirror(c, 'L', 5, 5);
  assert.equal(mirrorsOf(c).L.yaw, MIRROR_AIM.max, 'held within its travel');
  // folded by its motor: in against the door, no use to the agents
  assert.equal(mirrorSurfaces(c).length, 2);
  const out0 = Math.abs(mirrorPose(c, 'R').centre[2]);
  assert.equal(foldMirrors(c), true);
  const sim = { world: world([c]) };
  for (let t = 0; t < 2; t += 0.05) stepCarMirrors(sim, 0.05);
  assert.ok(mirrorsOf(c).R.fold > 0.99 && Math.abs(mirrorPose(c, 'R').centre[2]) < out0 - 0.08, 'folded in');
  assert.ok(mirrorPose(c, 'R').centre[0] < mirrorLayout(c)[1].centre[0] - 0.05, 'back along the door');
  assert.equal(mirrorSurfaces(c).length, 0, 'folded: no reflection for the agents');
  assert.equal(foldMirrors(c), false);
});

test('struck by the energy into it: cracked, burst into pieces you can pick up, snapped off to hang on its cable, torn off to fall; a blow along the car folds it', () => {
  const B = MIRROR_BREAK;
  // a light knock: cracked, the web from where it was struck
  let c = make('saloon');
  let sim = { world: world([c]) };
  let r = strikeMirror(sim, c, 'L', B.crack + 1, { kind: 'blow', d: [0, 0, 1] });
  assert.equal(r.glass, 'cracked');
  assert.ok(mirrorsOf(c).L.crack.at.every((x) => x > 0 && x < 1));
  assert.equal(mirrorSurfaces(c).find((s) => s.key === 'L').clear < 1, true, 'cracked: shows less to the agents');
  // harder: burst, pieces flung, the bigger ones big enough to serve as a mirror (or a blade)
  r = strikeMirror(sim, c, 'L', B.burst + 2, { kind: 'blow', d: [0, 0, 1] });
  assert.equal(r.glass, 'burst');
  assert.equal(mirrorsOf(c).L.housing, 'on', 'the housing holds');
  assert.ok(sim.world.shards.length >= 20 && sim.world.shards.some((q) => q.size >= 0.06 && q.kind === 'shard'), 'pieces, some a hand’s breadth');
  for (const q of sim.world.shards) (q.rest = true), (q.p[1] = 0);
  const P = mirrorWorld(c, 'L');
  const got = pickShard(sim.world, [P.centre[0], 0, P.centre[2]], 6);
  assert.ok(got && got.size >= 0.06 && got.mirror, 'picked up: a piece of mirror');
  assert.ok(sim.world.events.some((e) => e.type === 'impact' || e.kind === 'shatter' || e.type === 'carMirror'));
  // a round (a rifle's: part of its energy into the housing): burst, snapped off, hanging
  c = make('saloon');
  sim = { world: world([c]) };
  r = strikeMirror(sim, c, 'R', ROUND_MIN + ROUND_SHARE * 1750, { kind: 'round', d: [1, 0, 0] });
  assert.equal(r.glass, 'burst');
  assert.equal(r.housing, 'hanging');
  const hang = mirrorPose(c, 'R');
  assert.ok(hang.hang && hang.centre[1] < mirrorLayout(c)[1].mount[1] - 0.1, 'hanging under its mount');
  // it swings, and settles
  const a0 = mirrorsOf(c).R.swing.a;
  let moved = 0;
  for (let t = 0; t < 6; t += 0.02) {
    stepCarMirrors(sim, 0.02);
    moved = Math.max(moved, Math.abs(mirrorsOf(c).R.swing.a - a0));
  }
  assert.ok(moved > 0.05 && Math.abs(mirrorsOf(c).R.swing.wa) < 0.05, 'swung, then still');
  // hanging at speed: its cable gives, it is torn off and falls
  c.vx = 25 * Math.cos(c.yaw);
  c.vz = -25 * Math.sin(c.yaw);
  for (let t = 0; t < 4; t += 0.05) stepCarMirrors(sim, 0.05);
  assert.equal(mirrorsOf(c).R.housing, 'off');
  assert.ok(sim.world.carParts.some((q) => q.kind === 'mirror' && q.id === 'mirrorR'), 'a part of its own, falling');
  // a marksman's round: torn off at once
  c = make('van');
  sim = { world: world([c]) };
  r = strikeMirror(sim, c, 'L', ROUND_MIN + ROUND_SHARE * 3500, { kind: 'round', d: [0, 0, -1] });
  assert.equal(r.housing, 'off');
  assert.equal(mirrorPose(c, 'L'), null);
  // a blow from behind under the snap's energy: it folds forward on its detent, the glass whole
  c = make('saloon', { yaw: 0 });
  r = strikeMirror({ world: world([c]) }, c, 'L', 8, { kind: 'body', d: [1, 0, 0] });
  assert.equal(r.folded, true);
  assert.equal(mirrorsOf(c).L.glass, null, 'the detent took it');
});

test('a round through it (its way: the shot event), a man run into by it, another car scraping by, a side impact', () => {
  // a round: the shot's way from muzzle to where it ended, through the mirror
  let c = make('saloon');
  let sim = { world: world([c]) };
  const P = mirrorWorld(c, 'R');
  const from = [P.centre[0] - 12 * Math.cos(c.yaw), P.centre[1], P.centre[2] + 12 * Math.sin(c.yaw)];
  const end = [P.centre[0] + 6 * Math.cos(c.yaw), P.centre[1], P.centre[2] - 6 * Math.sin(c.yaw)];
  assert.ok(mirrorRayHit(c, from, [Math.cos(c.yaw), 0, -Math.sin(c.yaw)], 30), 'on its way');
  sim.world.events.push({ type: 'shot', pos: from, end, energy: 1750, time: 0 });
  stepCarMirrors(sim, 0.02);
  assert.equal(mirrorsOf(c).R.glass, 'burst');
  assert.equal(mirrorsOf(c).R.housing, 'hanging');
  // a round past it misses
  c = make('saloon');
  sim = { world: world([c]) };
  sim.world.events.push({ type: 'shot', pos: [from[0], from[1] + 0.6, from[2]], end: [end[0], end[1] + 0.6, end[2]], energy: 1750, time: 0 });
  stepCarMirrors(sim, 0.02);
  assert.equal(mirrorsOf(c).R.glass, null);
  // a man it is driven into at 8 m/s (he stands where its mirror passes)
  c = make('saloon', { yaw: 0 });
  const M = mirrorWorld(c, 'L');
  const man = { p: [M.centre[0] + 0.15, 0, M.centre[2]], dead: false };
  sim = { world: { ...world([c]), enemies: [man] } };
  stepCarMirrors(sim, 0.02);
  c.vx = 8;
  stepCarMirrors(sim, 0.02);
  assert.ok(mirrorsOf(c).L.hits > 0, 'struck');
  assert.equal(mirrorsOf(c).L.housing, 'hanging', `½ m v² of it at 8 m/s: snapped (${JSON.stringify(mirrorsOf(c).L)})`);
  // walking past it: nothing
  c = make('saloon', { yaw: 0 });
  const M2 = mirrorWorld(c, 'L');
  const walker = { p: [M2.centre[0] - 0.25, 0, M2.centre[2]] };
  sim = { world: { ...world([c]), enemies: [walker] } };
  for (let k = 0; k < 20; k++) {
    walker.p[0] += 1.4 * 0.02;
    stepCarMirrors(sim, 0.02);
  }
  assert.equal(mirrorsOf(c).L.hits, 0, 'brushed at a walk: whole');
  // another car's flank over it, at the speed between them
  c = make('saloon', { yaw: 0 });
  const q = make('saloon', { yaw: 0 });
  q.x = c.x + 0.3;
  q.z = c.z - (c.spec.W / 2 + q.spec.W / 2 + 0.05);
  q.vx = 6;
  sim = { world: world([c, q]) };
  stepCarMirrors(sim, 0.02);
  assert.ok(mirrorsOf(c).L.hits > 0 && (mirrorsOf(c).L.housing !== 'on' || mirrorsOf(c).L.glass), `the flank took it (${JSON.stringify(mirrorsOf(c).L)})`);
  // a side impact on its right (sim/crashGlass.js crashGlass → crashMirrors)
  c = make('saloon');
  crashMirrors({ world: world([c]) }, c, { dv: 6, side: 1, sideImpact: true });
  assert.notEqual(mirrorsOf(c).R.housing, 'on');
  assert.equal(mirrorsOf(c).L.housing, 'on', 'the other side untouched');
});

test('reflections by distance: planar close up and big on the screen, the probe nearer, the sky further, grey far; within the tier’s budget', () => {
  const T = reflectTier('high');
  assert.equal(reflectLevel(T, { dist: 1, px: 300 }), 'planar');
  assert.equal(reflectLevel(T, { dist: 1, px: 300, facing: false }), 'probe', 'its back to you: no mirror of its own');
  assert.equal(reflectLevel(T, { dist: T.near * 0.9, px: 5 }), 'probe', 'a speck on the screen: not worth a render');
  assert.equal(reflectLevel(T, { dist: T.probeNear + 5, px: 5 }), 'env');
  assert.equal(reflectLevel(T, { dist: T.envFar + 5, px: 1 }), 'grey');
  assert.equal(reflectLevel(T, { dist: 1, px: 300, hasEnv: false, max: 'env' }), 'grey');
  assert.equal(reflectLevel(T, { dist: 1, px: 300, max: 'probe' }), 'probe');
  // hysteresis: just past the edge it stays what it was
  assert.equal(reflectLevel(T, { dist: T.near * 1.05, px: 300, was: 'planar' }), 'planar');
  assert.equal(reflectLevel(T, { dist: T.near * 1.05, px: 300, was: 'probe' }), 'probe');
  // its texels by its size on the screen, a power of two within the tier's
  assert.equal(planarRes(T, 40), T.minRes);
  assert.equal(planarRes(T, 300), 512);
  assert.equal(planarRes(T, 5000), T.res);
  assert.ok(planarEvery(T, 0.5) <= planarEvery(T, T.near * 0.5) && planarEvery(T, T.near * 0.5) <= planarEvery(T, T.near * 0.95));
  // the budget: the biggest live, at most `renders` drawn in a frame, the water's mirror one of them
  const U = reflectTier('ultra'); // (3 live, 2 drawn a frame)
  const cands = () => [10, 300, 50, 200, 120].map((score) => ({ score, every: 1, last: -1 }));
  let C = cands();
  let p = planBudget(C, U, { frame: 1 });
  assert.equal(p.live, U.live);
  assert.deepEqual(C.filter((c) => c.live).map((c) => c.score), [300, 200, 120]);
  assert.equal(C.filter((c) => c.due).length, U.renders);
  C = cands();
  planBudget(C, U, { frame: 1, water: true });
  assert.equal(C.filter((c) => c.due).length, U.renders - 1, 'the water drawn this frame: one less');
  // drawn in turn: over a few frames each live one gets its draws
  C = cands();
  const drawn = new Map();
  for (let f = 1; f <= 30; f++) {
    planBudget(C, U, { frame: f });
    for (const c of C) if (c.due) (c.last = f), drawn.set(c.score, (drawn.get(c.score) ?? 0) + 1);
  }
  for (const s of [300, 200, 120]) assert.ok(drawn.get(s) >= 14, `${s}: ${drawn.get(s)} draws in 30 frames`);
  assert.ok(!drawn.has(10) && !drawn.has(50), 'not live: never drawn');
});

test('the tiers: more and sharper planar reflections, further, the higher; the laptop’s (medium) one live at a time a frame; lowest only the glass at your face', () => {
  const S = QUALITY_LEVELS.map(reflectTier);
  for (let i = 1; i < S.length; i++) {
    const a = S[i - 1], b = S[i];
    for (const k of ['live', 'renders', 'near', 'res', 'reach', 'probeRes', 'probeNear', 'probeHz', 'envFar']) assert.ok(a[k] >= b[k], `${QUALITY_LEVELS[i - 1]}.${k} ≥ ${QUALITY_LEVELS[i]}.${k}`);
    assert.ok(a.minPx <= b.minPx && a.every.every((v, j) => v <= b.every[j]));
  }
  assert.equal(S[2].renders, 1);
  assert.ok(S[4].live === 1 && S[4].near <= 2 && S[4].minPx >= 150 && S[4].probeRes === 0);
  assert.deepEqual(REFLECT_LEVELS, ['grey', 'env', 'probe', 'planar']);
});

test('the system in a frame (no GPU): each surface its level by where it is, the budget held, hidden ones skipped', async () => {
  const THREE = await import('three');
  const R = new Reflections(null);
  R.setTier('high');
  const scene = new THREE.Scene();
  scene.environment = new THREE.Texture();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  camera.position.set(0, 1.5, 0);
  camera.lookAt(0, 1.5, -10);
  scene.add(camera);
  const surf = (z, w = 0.4) => {
    const root = new THREE.Group();
    root.position.set(0, 1.5, z);
    scene.add(root);
    return R.add({ root, geometry: new THREE.PlaneGeometry(w, w), w, h: w });
  };
  const near = [surf(-1), surf(-2), surf(-3), surf(-4)];
  const mid = surf(-30), far = surf(-200), gone = surf(-1.5);
  R.hide(gone);
  const st = R.frame({ camera, scene });
  // (no renderer: the planar ones fall back to the probe's level till they have an image)
  const T = reflectTier('high');
  for (const S of near.slice(0, T.live)) assert.equal(S.want, 'planar');
  assert.equal(near[T.live].want, 'probe', 'the next: over the tier’s live');
  assert.equal(mid.level, 'probe');
  assert.equal(far.level, 'env');
  assert.equal(st.surfaces, 7);
  assert.equal(st.levels.planar + st.levels.probe + st.levels.env + st.levels.grey, 6, 'the hidden one not counted');
  assert.equal(gone.mesh.visible, false);
  R.setTier('lowest');
  R.frame({ camera, scene });
  assert.equal(near[0].want, 'planar', 'lowest: a glass at your face (1 m, big on the screen) still its own');
  assert.equal(near[1].want, 'env', 'lowest: 2 m off the sky’s, no probe');
  R.dispose();
  assert.equal(R.surfaces.size, 0);
});
