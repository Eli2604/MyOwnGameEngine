import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scatter, patchInside, VEG_PARAMS, hasVegetation, CROP_FIELDS } from '../src/models/vegetation.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { footfall, stampMark } from '../src/sim/groundMarks.js';
import { brushThrough } from '../src/sim/undergrowth.js';
import { CORN, plantCrops, pushCrop, cropContacts, cropAround, cropSlow, cropSight, cropClass, cropAt, speedShare } from '../src/sim/crops.js';
import { cornStalkGeometry, cornStubGeometry, cornCardGeometry, cornCanopyGeometry, stalkPieces, swayOf, shearInto, canopyCells, CornField } from '../src/render/cornField.js';
import * as THREE from 'three';

// a field of 20 rows × 60 stalks, rows along z, its ground at y = 1
function field() {
  const w = { time: 0 };
  const list = [];
  for (let r = 0; r < 20; r++) for (let k = 0; k < 60; k++) list.push({ x: 5 + r * 0.76, y: 1, z: 5 + k * 0.18, seed: r * 100 + k, yaw: Math.PI / 2 });
  plantCrops(w, list);
  return w;
}
const brokenOf = (w) => [...Array(w.crops.n).keys()].filter((i) => w.crops.snap[i] > 0);
// (a maker's way along x at z = z0, step by step: each step one pass of its kind, its contacts as the contact image gives them)
function cross(w, cls, z0, { speed = 1.4, who = cls.by, step = 0.75 } = {}) {
  for (let x = 2; x < 22; x += step) {
    const c = cls.strip
      ? { shape: 'capsule', ax: x, az: z0, bx: x + step, bz: z0, r: 0.1, strip: {}, by: cls.by }
      : { shape: 'ellipse', x, z: z0, yaw: Math.PI / 2, L: 0.3, W: 0.11, print: {}, by: cls.by, who, speed, kg: cls.kg };
    cropContacts(w, [c]);
    w.time += step / Math.max(0.2, speed);
  }
}
const width = (w, z0) => {
  const B = brokenOf(w);
  return B.length ? Math.max(...B.map((i) => Math.abs(w.crops.z[i] - z0))) * 2 : 0;
};

test('corn: the vegetation sows it in rows (the Plant brush, a patch, a terrain area alike), its numbers in the rules', () => {
  assert.ok(VEG_PARAMS.corn && VEG_PARAMS.cornRowAngle, 'the settings');
  assert.ok(hasVegetation({ trees: 'none', corn: 7 }));
  assert.ok(CROP_FIELDS.corn.corn > 6, 'the field preset');
  assert.ok(CORN.height[0] >= 1.9 && CORN.height[1] <= 2.6, 'stalks 2–2.5 m');
  const gc = scatter({ trees: 'none', corn: 7.5, cornRowAngle: 0, vegSeed: 4 }, patchInside({ shape: 'rectangle', width: 20, depth: 10 }), [-10, -5, 10, 5], (x, z) => ({ x, z })).find((o) => o.type === 'groundCover');
  const pts = gc.params.points.filter((p) => p[2] === 3);
  assert.ok(Math.abs(pts.length - 1500) < 120, `${pts.length} stalks on 200 m² at 7.5 a m²`);
  assert.ok(pts.every((p) => p.length === 5 && Number.isFinite(p[4])), 'each its leaves’ way');
  // rows along z: the stalks' x in bands rowSpacing apart
  const xs = [...new Set(pts.map((p) => Math.round(p[0] / CORN.rowSpacing)))];
  const off = pts.map((p) => Math.abs(p[0] / CORN.rowSpacing - Math.round(p[0] / CORN.rowSpacing)) * CORN.rowSpacing);
  assert.ok(Math.max(...off) <= CORN.jitter[0] + 0.39, 'each near its row');
  assert.ok(xs.length >= 25 && xs.length <= 28, `${xs.length} rows across 20 m`);
});

test('corn: a man breaks a narrow trail, a horse a wider one, a tank a swath; snapped, fallen the way they went, staying broken', () => {
  const man = field();
  cross(man, { by: 'person' }, 10);
  const horse = field();
  cross(horse, { by: 'horse', kg: 550 }, 10, { step: 1.1 });
  const tank = field();
  cross(tank, { by: 'tank', strip: true }, 10, { step: 0.3 });
  cross(tank, { by: 'tank', strip: true }, 12.8, { step: 0.3 }); // (its other track)
  const wm = width(man, 10), wh = width(horse, 10);
  assert.ok(wm > 0.35 && wm < 1.1, `a man's trail ${wm.toFixed(2)} m wide`);
  assert.ok(wh > wm + 0.1, `a horse's ${wh.toFixed(2)} m, wider than a man's`);
  assert.ok(brokenOf(tank).length > 2.5 * brokenOf(man).length, `a tank's tracks ${brokenOf(tank).length} stalks, a man ${brokenOf(man).length}`);
  for (const i of brokenOf(man)) {
    const s = cropAt(man, i);
    assert.ok(s.snap >= CORN.classes.person.snap[0] - 1e-6 && s.snap <= CORN.classes.person.snap[1] + 1e-6, `snapped at ${s.snap}`);
    // (fallen along the way: east, give or take its parting and scatter)
    assert.ok(Math.sin(s.dir) > 0.2, `fallen towards +x: dir ${s.dir}`);
    // (never into the ground: at most its tip on it)
    assert.ok(s.snap + (s.h - s.snap) * Math.cos(s.fall) >= 0, 'its tip above the ground');
  }
  // nothing springs back: the field has no recovery, and time passing changes nothing
  const before = brokenOf(man).length;
  man.time += 3600 * 24;
  assert.equal(brokenOf(man).length, before);
});

test('corn: eased through slowly it bends aside without breaking; passes add up, widening and flattening the trail', () => {
  const w = field();
  cross(w, { by: 'person' }, 10, { speed: 0.3, who: 'creeper' });
  assert.equal(brokenOf(w).length, 0, 'creeping: nothing broken');
  assert.equal(speedShare(CORN.break.ease), 0);
  const v = field();
  cross(v, { by: 'person' }, 10, { who: 'a' });
  const one = brokenOf(v);
  const f1 = one.reduce((s, i) => s + v.crops.fall[i], 0) / one.length, s1 = one.reduce((s, i) => s + v.crops.snap[i], 0) / one.length;
  for (const who of ['b', 'c', 'd', 'e']) {
    v.time += 60;
    cross(v, { by: 'person' }, 10, { who });
  }
  const many = brokenOf(v);
  assert.ok(many.length > one.length, `the edges give way: ${one.length} → ${many.length}`);
  const f2 = one.reduce((s, i) => s + v.crops.fall[i], 0) / one.length, s2 = one.reduce((s, i) => s + v.crops.snap[i], 0) / one.length;
  assert.ok(f2 > f1 && s2 < s1, `flatter (${f1.toFixed(2)} → ${f2.toFixed(2)} rad) and lower (${s1.toFixed(2)} → ${s2.toFixed(2)} m)`);
  // (one maker's steps within a pass count once)
  const u = field();
  cross(u, { by: 'person' }, 10, { who: 'same', step: 0.2 });
  const p = Math.max(...[...Array(u.crops.n).keys()].map((i) => u.crops.passes[i]));
  assert.equal(p, 1, 'one pass');
  // the classes
  assert.equal(cropClass('player'), CORN.classes.person);
  assert.equal(cropClass('car', null, true), CORN.classes.vehicle);
  assert.ok(cropClass('dog', 30).push < CORN.break.at, 'a dog does not break it');
  assert.ok(cropClass('horse', 550).r > CORN.classes.person.r);
});

test('corn: it slows and hides a walker (a broken trail less), and the snaps are heard', () => {
  const w = field();
  assert.ok(cropSlow(cropAround(w, [12, 1, 13])) < 0.95, 'slowed in the standing corn');
  const through = cropSight(w, [0, 2.7, 10], [12, 2.3, 10]);
  assert.ok(through < 0.05, `seen through 7 m of it: ${through}`);
  assert.equal(cropSight(w, [0, 6, 10], [12, 6, 10]), 1, 'over the tops: clear');
  assert.equal(cropSight(w, [0, 2, 40], [12, 2, 40]), 1, 'off the field: clear');
  cross(w, { by: 'person' }, 10);
  assert.ok(cropSight(w, [0, 2.7, 10], [12, 2.3, 10]) > through * 5, 'along his trail: more of him shows');
  assert.ok(cropSlow(cropAround(w, [12, 1, 10])) > cropSlow(cropAround(w, [12, 1, 13])), 'quicker on the trail');
  assert.ok(w.noises?.some((n) => n.kind === 'snap') && w.plantEvents?.some((e) => e.crop === 'corn'), 'the snaps heard');
});

test('corn: through the one contact image in a built world: a vegetation patch sown, a man walking, a tyre, the bend and slow of brushThrough', () => {
  const sim = createSimulation({ world: { size: [24, 6, 16], h: 0.25, ground: 'soil' }, weather: { windSpeed: 1 }, objects: [{ type: 'vegetation', params: { shape: 'rectangle', width: 16, depth: 10, trees: 'none', corn: 7.5, vegSeed: 3 }, x: 12, z: 8 }], noFire: true });
  const w = sim.world;
  assert.ok(w.crops?.n > 1000, `${w.crops?.n} stalks planted`);
  assert.ok(Math.abs(w.crops.y[0] - 0.25) < 0.3, 'on the ground');
  const st = {};
  let p = [3, w.crops.y[0], 8], slow = 1;
  for (let k = 0; k < 120; k++) {
    const q = [p[0] + 0.14, p[1], p[2]];
    footfall(w, st, q, Math.PI / 2, 0.14, 0.1, { by: 'person', src: 'man', weight: 90 });
    const b = brushThrough(w, { p: q, speed: 1.4, source: 'man', brush: st.brush }, 0.1);
    st.brush = b.state;
    slow = Math.min(slow, b.slow);
    p = q;
    w.time = (w.time ?? 0) + 0.1;
  }
  const n1 = brokenOf(w).length;
  assert.ok(n1 > 40, `${n1} broken by his feet's way`);
  assert.ok(slow < 0.9 && w.bends?.length, `slowed (${slow.toFixed(2)}), the corn parting round him`);
  stampMark(w, { kind: 'tyre', by: 'car', ax: 5, az: 11, bx: 6, bz: 11, r: 0.1, y: w.crops.y[0] });
  assert.ok(brokenOf(w).length > n1, 'a tyre’s patch breaks it too');
});

test('corn drawn: the full stalk, its stub, card and canopy; the broken in two pieces; the sway a shear about the foot', () => {
  const g = cornStalkGeometry(0);
  g.computeBoundingBox();
  const tris = g.attributes.position.count / 3;
  assert.ok(tris > 250 && tris < 800, `${tris} triangles a full stalk`);
  assert.ok(Math.abs(g.boundingBox.max.y - CORN.model.refH) < 0.1, 'its tassel at refH');
  assert.ok(g.boundingBox.max.x - g.boundingBox.min.x > 0.3, 'its leaves out from the stem');
  for (const h of [cornStubGeometry(), cornCardGeometry(), cornCanopyGeometry()]) assert.ok(h.attributes.position.count / 3 < 60, 'the lighter rungs cheap');
  const w = field();
  cross(w, { by: 'person' }, 10);
  const b = brokenOf(w)[0], s = [...Array(w.crops.n).keys()].find((i) => !(w.crops.snap[i] > 0));
  assert.deepEqual(stalkPieces(w.crops, b).map((p) => p.kind), ['stub', 'top']);
  assert.deepEqual(stalkPieces(w.crops, s).map((p) => p.kind), ['stalk']);
  const m = stalkPieces(w.crops, s)[0].m, out = new Float32Array(16);
  shearInto(out, 0, m, 0, 0.2, 0);
  assert.deepEqual([out[12], out[13], out[14]], [m[12], m[13], m[14]], 'its foot stays');
  const sw = swayOf(10, 10, { str: 0.8, dir: [1, 0], t: 1 }, [{ p: [10.3, 1, 10], r: 0.9, x: 0.3 }]);
  assert.ok(sw[0] < 0, 'pushed away from the walker west of it, against the wind');
  const cells = canopyCells(w.crops);
  assert.ok(cells.length > 20 && cells.every((c) => c.h > 0.15), 'the far rung’s cells');
  // the renderer on its own (node: no GL), its rungs filled
  globalThis.performance ??= { now: () => Date.now() };
  const R = new CornField(new THREE.Group(), { uTime: { value: 1 }, uWindStr: { value: 0.5 }, uWindDir: { value: new THREE.Vector2(1, 0) } });
  R.setQuality({ name: 'high' });
  R.setWorld(w);
  R.update([12, 2.7, -6], [0, 0, 1]);
  assert.ok(R.stats.near > 0 && R.stats.stubs > 0, JSON.stringify(R.stats));
  R.update([12, 2.7, -60], [0, 0, 1]);
  assert.ok(R.stats.far > 0 && R.stats.near === 0, 'far off: the canopy only ' + JSON.stringify(R.stats));
});
