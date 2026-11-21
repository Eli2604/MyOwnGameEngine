import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { Frigate } from '../src/ship/frigateSim.js';
import { damageOf, damageState, repair, rigStruck, hullStruck, hullRammed } from '../src/ship/shipDamage.js';
import { abandonShip, BOATS } from '../src/ship/tactics.js';
import { FrigateDrawing } from '../src/render/frigate.js';
import { setHoles, setTorn, onHull, holesOf, HOLES } from '../src/render/frigateDamage.js';
import { halfBreadth } from '../src/ship/frigateLayout.js';

/** A frigate's damage on her own (no world): her ship and an F for shipDamage. */
function ship() {
  const s = new Frigate({ sails: 'set' });
  return { ship: s, level: 0, pr: { params: { seed: 3 } } };
}

let D0 = null;
/** One drawing for the drawing tests (it takes a while to build). */
const drawing = () => (D0 ??= new FrigateDrawing({ p: [0, 0, 0], params: {} }, null));

test('the damage is kept for the drawing: a mark for each shot hole, a ram’s breach, the kraken’s stove-in planks; mended, they go', () => {
  const F = ship();
  hullStruck(null, F, [-6, -1.2, 5.7], [0, 0, -1], 4e5);
  hullStruck(null, F, [8, 2.5, 5.7], [0, 0, -1], 4e5);
  hullRammed(null, F, [3, 0.4, -5.6], 3e6, 0.3);
  hullStruck(null, F, [-2, -1, -5.5], [0, 0, 1], 4e5, { hole: 0.5, kind: 'crush' });
  const D = damageOf(F);
  assert.deepEqual(D.marks.map((m) => m.kind), ['shot', 'shot', 'ram', 'crush']);
  assert.ok(D.marks[0].r > 0.1 && D.marks[0].r < 0.25, 'a ball’s hole');
  assert.ok(D.marks[2].r > 0.9, 'a ram’s breach, a metre and more');
  // (the kraken's breach lets the sea in as big as it is)
  assert.ok(D.leaks.some((L) => L.A === 0.5));
  assert.equal(damageState(F.ship).marks, 4);
  repair(F.ship, 'holes', 1);
  assert.equal(D.marks.length, 3, 'the lowest plugged');
  repair(F.ship, 'hull', 1);
  assert.equal(D.marks.length, 0, 'her side made good');
});

test('a sail in rags struck again is shot away: it cannot be set and hangs in tatters; a new suit bends a new one', () => {
  const F = ship();
  const s = F.ship;
  // (shot after shot through the main course's height on the mainmast's line, off the mast)
  for (let k = 0; k < 40 && !s.sails.mainCourse.shotAway; k++) rigStruck(null, F, [2.5, 12, 30], [2.5, 12, -30]);
  const q = s.sails.mainCourse;
  assert.ok(q.shotAway, `shot away (torn ${q.torn})`);
  assert.ok(q.lost && q.torn === 1);
  repair(s, 'sails', 1);
  assert.ok(!q.shotAway && !q.lost && q.torn === 0, 'a new sail bent');
});

test('drawn: shot holes and stove-in planking on her side, on her planking, two draw calls for all of them', () => {
  const d = drawing();
  const calls0 = d.drawCalls();
  const marks = [];
  for (let k = 0; k < 40; k++) marks.push({ q: [-18 + k, 0.5 + (k % 5), k % 2 ? 5.5 : -5.5], kind: 'shot', r: 0.16 });
  marks.push({ q: [3, 0.4, 5.6], kind: 'ram', r: 1.2 }, { q: [-4, -1, -5.5], kind: 'crush', r: 1.4 });
  setHoles(d, marks);
  assert.equal(d.holes.shot.count, 40);
  assert.equal(d.holes.stove.count, 2);
  assert.equal(d.drawCalls() - calls0, 2, 'batched: one instanced mesh each kind');
  // each where her planking is, facing out of her
  const M = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  for (let k = 0; k < 40; k++) {
    d.holes.shot.getMatrixAt(k, M);
    M.decompose(p, q, s);
    const hb = halfBreadth(p.x, p.y);
    assert.ok(Math.abs(Math.abs(p.z) - hb) < 0.12, `on her side (${p.z.toFixed(2)} vs ${hb.toFixed(2)})`);
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    assert.ok(n.z * Math.sign(p.z) > 0.8, 'facing out');
  }
  // (a ram at her stem: on the stem, facing forward)
  assert.ok(onHull([24, 1, 0]).n[0] === 1);
  // a hundred more: no more than the meshes hold, and only drawn again when they change
  assert.equal(setHoles(d, marks), false);
  setHoles(d, Array.from({ length: 400 }, (_, k) => ({ q: [k % 30 - 15, 1, 5.5], kind: 'shot' })));
  assert.equal(d.holes.shot.count, HOLES.max);
  setHoles(d, []);
  assert.equal(d.holes.shot.count + d.holes.stove.count, 0);
});

test('drawn: a torn sail has holes cut in it (its frayed edges darker, the shreds below them flapping); shot away, tatters; mended, whole again', () => {
  const d = drawing();
  const id = 'mainTopsail';
  const s = d.sails[id];
  const I = d.sailMesh.geometry.index.array;
  // more holes the more it is torn
  assert.ok(holesOf(15, 13, 0.2, 5).cut.reduce((a, b) => a + b, 0) < holesOf(15, 13, 0.8, 5).cut.reduce((a, b) => a + b, 0));
  setTorn(d, id, 0.6, false);
  assert.ok(s.cut > 10 && s.cut < s.cells * 0.6, `${s.cut} of ${s.cells} cells cut`);
  assert.ok(s.flaps.length > 0, 'shreds');
  // (a cut cell's triangles: nothing, all on one vertex)
  let degenerate = 0;
  for (let c = 0; c < s.cells; c++) {
    const o = s.idx0 + c * 6;
    if (I[o] === I[o + 1] && I[o + 1] === I[o + 2]) degenerate++;
  }
  assert.equal(degenerate, s.cut);
  const C = d.sailMesh.geometry.attributes.color;
  let dark = 0;
  for (let k = 0; k < s.nu * s.nv; k++) if (C.getX(s.start + k) < 0.8) dark++;
  assert.ok(dark > 0, 'the edges frayed darker');
  // the shreds move (two moments: not the same)
  d.time = 1;
  d.setSail(id, s.last);
  const P = d.sailMesh.geometry.attributes.position.array;
  const k0 = (s.start + s.flaps[0].k) * 3;
  const a = [P[k0], P[k0 + 1], P[k0 + 2]];
  d.time = 1.2;
  d.stirTorn();
  assert.ok(Math.hypot(P[k0] - a[0], P[k0 + 1] - a[1], P[k0 + 2] - a[2]) > 1e-3, 'flapping');
  // shot away: the head row kept, ribbons hanging down from it, most of the cloth gone
  setTorn(d, id, 1, true);
  assert.ok(s.away && s.ribbons.length > 2);
  assert.ok(s.cut > s.cells * 0.4, `${s.cut} cells gone`);
  const head = P[(s.start + 4) * 3 + 1], row4 = P[(s.start + 4 * s.nu + 4) * 3 + 1];
  assert.ok(head - row4 > 2, `hanging from the yard (${(head - row4).toFixed(1)} m down)`);
  // mended: whole again
  setTorn(d, id, 0, false);
  assert.equal(s.cut, 0);
  assert.deepEqual(Array.from(I.slice(s.idx0, s.idx0 + s.cells * 6)), Array.from(d._sailIdx.slice(s.idx0, s.idx0 + s.cells * 6)));
  assert.equal(s.flaps.length, 0);
});

test('abandoning her: the launch leaves her booms and is drawn where it floats, as built (no bowl)', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.seaBattle));
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  const w = sim.world;
  const F = w.frigates[0];
  const root = new THREE.Group();
  const d = new FrigateDrawing(F.pr, w);
  root.add(d.group);
  d.update(0.05);
  assert.ok(!d.launchAway);
  abandonShip(sim, F);
  for (let k = 0; k < (BOATS.launch + 2) / sim.dt && !F.abandoned.boats[0].afloat; k++) sim.step(sim.dt);
  assert.ok(F.abandoned.boats[0].afloat, 'the launch in the water');
  d.update(0.05);
  assert.ok(d.launchAway, 'off her booms');
  // its parts in her hull's meshes: nothing left of them there
  const part = d.hull.parts.list.find((p) => p.name === 'launch');
  const [a, n] = part.range;
  const A = part.mesh.geometry.attributes.position.array;
  let sum = 0;
  for (let k = a * 3; k < (a + n) * 3; k++) sum += Math.abs(A[k]);
  assert.equal(sum, 0);
  // drawn where it floats; the bowl not drawn
  const LM = d._launchModel;
  assert.ok(LM?.visible && LM.parent, 'the launch drawn');
  const Bt = F.abandoned.boats[0];
  assert.ok(Math.hypot(LM.position.x - Bt.p[0], LM.position.z - Bt.p[2]) < 0.01);
  assert.equal(d._fx.boats.count, 0, 'no bowl');
});
