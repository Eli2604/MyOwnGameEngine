import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { trackHooves, beastFoot, marksOf } from '../src/sim/groundMarks.js';
import { hoofSteps, hoofFeetOf, HOOF_LEGS, contactOn } from '../src/sim/hoofGait.js';
import { gaitOf } from '../src/sim/animals.js';
import { SPECIES, footOfSpecies } from '../src/files/creatures.js';
import { buildBeast, beastFiguresReady } from '../src/render/beasts.js';
import { poseAnimal } from '../src/render/animals.js';
import { beastFeet } from '../scripts/beastFeet.mjs';
import TRACKS from '../src/files/rules/beastTracks.json' with { type: 'json' };

// FEAT-323: "the tracks they leave are not in line with their way of walking (a few cm's off and sometimes appear
// before the foot presses the ground)": a hoofed beast's print under its drawn hoof, made as that hoof lands.

test("the feet in beastTracks.json are as the figures are drawn (node scripts/beastFeet.mjs to write them again)", async () => {
  assert.deepEqual(TRACKS.beasts, await beastFeet());
});

const _v = new THREE.Vector3();
/**
 * A beast walked along a line at speed v for a few strides, its prints made by the simulation (sim/hoofGait.js,
 * trackHooves) and its figure drawn each frame (render/animals.js poseAnimal: its gait, its feet planted by footLock).
 * → { prints: [{ id, k (frame), x, z }], feet: per leg per frame { x, y, z, lock } }
 */
async function walk(sp, v, { size = 1, yaw = Math.PI / 2 + 0.3, frames = 400, dt = 1 / 60 } = {}) {
  await beastFiguresReady([sp]);
  const sim = createSimulation({ world: { size: [80, 4, 40], h: 0.2, ground: 'soil' }, weather: { ambient: 15, windSpeed: 0 }, objects: [], noFire: true });
  const w = sim.world;
  for (let i = 0; i < w.N; i++) if (w.mat[i]) w.moist[i] = 0.45;
  const S = SPECIES[sp];
  const a = { species: sp, p: [8, 0.2, 8], yaw, speed: v, anim: 'move', seed: 0.37, size };
  const o = { by: sp, weight: S.kg * size ** 3, legs: 4, foot: beastFoot(footOfSpecies(S, size)) };
  const F = buildBeast(sp, undefined, size, a);
  const L = hoofFeetOf(sp).legs;
  const M = marksOf(w);
  const prints = [], feet = Object.fromEntries(HOOF_LEGS.map((id) => [id, []]));
  const gait = gaitOf(sp, v);
  for (let k = 0; k < frames; k++) {
    a.p[0] += Math.sin(yaw) * v * dt;
    a.p[2] += Math.cos(yaw) * v * dt;
    // the simulation: its stride on, its hooves' prints
    const downs = hoofSteps(a, sp, gait, v, dt);
    const n = M.prints?.length ?? 0;
    trackHooves(w, a, dt, downs, o);
    const made = M.prints.slice(n);
    assert.equal(made.length, downs.length, 'a print for each hoof landing on soft soil');
    made.forEach((pr, i) => prints.push({ id: downs[i].id, k, x: pr.x, z: pr.z }));
    // the figure drawn
    F.footLock = true;
    F.root.position.set(a.p[0], a.p[1], a.p[2]);
    F.root.rotation.set(0, yaw, 0, 'YXZ');
    poseAnimal(F, a, k * dt, dt);
    F.root.updateMatrixWorld(true);
    for (const id of HOOF_LEGS) {
      const l = L[id];
      // (the sole's middle: from the hoof's bone as the figure has it)
      F.b[id + '3'].localToWorld(_v.set(l.sole[0] - l.end[0], l.sole[1] - l.end[1], l.sole[2] - l.end[2]));
      const f = F._fl?.feet.find((f) => f.h.id === id);
      // (held: planted, its leg reaching it; past its reach the body has gone on and it is drawn short of it)
      feet[id].push({ x: _v.x, y: _v.y - a.p[1], z: _v.z, lock: !!f?.lock, held: !!f?.lock && f.miss < 0.02 * f.len });
    }
  }
  return { prints, feet, a };
}

/**
 * Each print against its hoof: the frame its foot is planted (footLock), on the ground then, and where it stands
 * planted while its leg reaches it (most of its time down: tol m).
 */
function check(sp, R, tol) {
  const { prints, feet } = R;
  assert.ok(prints.length >= 12, `${sp}: prints ${prints.length}`);
  for (const id of HOOF_LEGS) assert.ok(prints.some((p) => p.id === id), `${sp}: a print of ${id}`);
  let worst = 0;
  for (const pr of prints) {
    const F = feet[pr.id];
    // (when: planted in the frame its print is made, not before; lifted before it lands again)
    assert.ok(F[pr.k].lock, `${sp} ${pr.id}: its hoof planted as its print is made (frame ${pr.k})`);
    if (pr.k > 0) assert.ok(!F[pr.k - 1].lock, `${sp} ${pr.id}: its print not made after it landed (frame ${pr.k})`);
    assert.ok(F[pr.k].y < 0.05, `${sp} ${pr.id}: its sole ${F[pr.k].y.toFixed(3)} m up as its print is made`);
    // (where: under the planted hoof, all the time it is held)
    let j = pr.k;
    for (; j < F.length && F[j].held; j++) {
      const d = Math.hypot(F[j].x - pr.x, F[j].z - pr.z);
      worst = Math.max(worst, d);
      assert.ok(d < tol, `${sp} ${pr.id}: print ${d.toFixed(3)} m from its planted hoof (frame ${j})`);
    }
    if (j < F.length) assert.ok(j - pr.k >= 8, `${sp} ${pr.id}: held ${j - pr.k} frames`);
  }
  return worst;
}

test('a horse walking and trotting: each print under its hoof, made as the hoof lands', async () => {
  for (const v of [1.6, 3.6]) check(`horse at ${v} m/s`, await walk('horse', v), 0.03);
});

test('an elephant walking and ambling (a big one): each print under its foot, made as the foot lands', async () => {
  for (const [v, size] of [[1.4, 1], [2.6, 1.15]]) check(`elephant at ${v} m/s`, await walk('elephant', v, { size }), 0.04);
});

test('a hoof lands within its time down, the stride its gait\'s, every hoofed species', () => {
  for (const sp of Object.keys(TRACKS.beasts))
    for (const g of ['walk', 'trot', 'canter', 'gallop', 'amble']) for (const id of HOOF_LEGS) {
      const { on, off } = contactOn(sp, g, id);
      assert.ok(on >= 0 && on < off * 0.5, `${sp} ${g} ${id}: lands at ${on.toFixed(3)} of ${off}`);
    }
});
