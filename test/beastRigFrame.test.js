// FEAT-215: the rigged deer (its 📦 library object placed as an animal, or opened in the Rig: render/fittedBeast.js)
// looked like two deer drawn over each other. Its rig (entry.json rig) was in its figure's frame while its object.glb
// is centred, 17 cm off along its length: the skeleton's legs swung ahead of the mesh's, the points of the legs out
// of their reach stayed with the chest and the hips (objects/rigFit.js rigWeights), and walking, half its legs went
// with the bones and half stood still. The same in the horse (32 cm), cattle, sheep, boar, fox and elephant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { readGlbMesh } from '../src/render/fileModels.js';
import { buildFittedBeast } from '../src/render/fittedBeast.js';
import { poseBeast, BEAST_SPECIES, beastObjectId } from '../src/render/beasts.js';
import { normalizeRig, rigWeights, turnY, RIG_BONES, fitQuadruped, feetOnly } from '../src/objects/rigFit.js';
import { gaitValue } from '../src/sim/hoofGait.js';
import { creatureLike } from '../src/objects/creatures.js';
import { rigOffMesh } from '../src/objects/fileCheck.js';

const LIB = new URL('../public/library/objects/', import.meta.url);
const entryOf = (id) => JSON.parse(readFileSync(new URL(`${id}/entry.json`, LIB), 'utf8'));
const meshOf = (id, E) => readGlbMesh(new Uint8Array(readFileSync(new URL(`${id}/${E.main ?? 'object.glb'}`, LIB))));
/** Every library object with a four-legged rig: its id. */
function quadrupeds() {
  const out = [];
  const walk = (u, rel) => {
    for (const n of readdirSync(u)) {
      const c = new URL(`${n}/`, u);
      if (!statSync(c).isDirectory()) continue;
      const id = rel ? `${rel}/${n}` : n;
      try {
        if (entryOf(id).rig?.kind === 'quadruped') out.push(id);
      } catch {
        walk(c, id);
      }
    }
  };
  walk(LIB, '');
  return out;
}

/**
 * The placed animal as render/fittedBeast.js draws it: its skeleton from the entry's rig, its object.glb skinned to it
 * by rigWeights (its skinMesh, without the browser's model store). → { F, mesh, index, weights }.
 */
function fitted(id) {
  const E = entryOf(id);
  const M = meshOf(id, E);
  const rig = normalizeRig(E.rig);
  const F = buildFittedBeast(E, rig.like, 1, { seed: 0.3 }, { skin: false });
  const pos = Float32Array.from(turnY(M.pos, rig.yaw).map((v) => v * rig.scale));
  const w = rigWeights(pos, rig);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(w.index, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w.weight, 4));
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
  mesh.bind(F.skeleton, new THREE.Matrix4());
  F.root.add(mesh);
  return { F, rig, mesh, index: Uint32Array.from(M.regions.flatMap((r) => [...r.index])), weights: w };
}
/** Its edges' lengths posed over at rest: the share stretched past 2× (a tear: a piece left behind). */
function torn(mesh, index) {
  const P = mesh.geometry.attributes.position, n = P.count, out = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i);
    mesh.applyBoneTransform(i, v);
    out[i * 3] = v.x;
    out[i * 3 + 1] = v.y;
    out[i * 3 + 2] = v.z;
  }
  let all = 0, bad = 0;
  for (let t = 0; t < index.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = index[t + e], b = index[t + ((e + 1) % 3)];
      const d0 = Math.hypot(P.getX(a) - P.getX(b), P.getY(a) - P.getY(b), P.getZ(a) - P.getZ(b));
      if (d0 < 1e-4) continue;
      all++;
      if (Math.hypot(out[a * 3] - out[b * 3], out[a * 3 + 1] - out[b * 3 + 1], out[a * 3 + 2] - out[b * 3 + 2]) > 2 * d0) bad++;
    }
  return bad / all;
}

test('every four-legged object’s rig lies on its mesh (objects/fileCheck.js rigOffMesh), a moved one is caught', () => {
  const ids = quadrupeds();
  for (const sp of BEAST_SPECIES) assert.ok(ids.includes(beastObjectId(sp)), `${sp}: rigged`);
  for (const id of ids) {
    const E = entryOf(id);
    assert.equal(rigOffMesh(E.rig, meshOf(id, E).pos), null, `${id}: its rig on its mesh`);
    // (its motion map's copy the same)
    if (E.motion?.rig?.bones) assert.deepEqual(E.motion.rig.bones, E.rig.bones, `${id}: its motion map's rig`);
  }
  // the rig as it was (the deer's figure's frame: 0.17 m ahead along +z): found
  const E = entryOf('creatures/animals/deer');
  const was = structuredClone(E.rig);
  for (const k of Object.keys(was.bones)) was.bones[k][2] += 0.1707;
  const off = rigOffMesh(was, meshOf('creatures/animals/deer', E).pos);
  assert.ok(off && Math.abs(off[2] - 0.17) < 0.02, `the old deer rig is 0.17 m off (${off})`);
});

test('the rigged deer walking is one deer: its legs on its leg bones, no piece of it left behind (FEAT-215)', () => {
  const { F, rig, mesh, index, weights } = fitted('creatures/animals/deer');
  // (every point of its legs, well under its belly, goes with a leg: none with its chest or hips)
  const P = mesh.geometry.attributes.position;
  let low = 0, legs = 0;
  for (let i = 0; i < P.count; i++) {
    if (P.getY(i) > 0.6 * rig.belly) continue;
    low++;
    if (/^[LR][FH]\d$/.test(RIG_BONES[weights.index[i * 4]])) legs++;
  }
  assert.ok(low > 500 && legs === low, `its legs' points on its legs: ${legs} of ${low}`);
  // walking, trotting, galloping: its skin whole (the old rig: 1.6–2.2 % of its edges torn, stretched to 24–34×)
  for (const speed of [1.4, 5, 10])
    for (const t of [0.4, 1.3, 2.2]) {
      poseBeast(F, { species: 'deer', anim: 'move', speed, seed: 0.3 }, t, 0.3);
      F.root.updateMatrixWorld(true);
      F.skeleton.update();
      const s = torn(mesh, index);
      assert.ok(s < 0.003, `deer at ${speed} m/s, t ${t}: ${(s * 100).toFixed(2)} % of its edges torn`);
    }
});

test('the other beasts placed from the library walk whole too (horse, cattle, sheep, boar, fox, elephant)', () => {
  for (const sp of BEAST_SPECIES.filter((s) => s !== 'deer')) {
    const { F, mesh, index } = fitted(beastObjectId(sp));
    for (const speed of [1.4, 5]) {
      poseBeast(F, { species: F.species, anim: 'move', speed, seed: 0.3 }, 1.3, 0.3);
      F.root.updateMatrixWorld(true);
      F.skeleton.update();
      const s = torn(mesh, index);
      // (the elephant: its fit's front feet were ahead of its legs, the trunk's tip on the ground counted as a foot, so its fore
      // legs' backs went with its chest: 1.3 %; now its feet under its legs (WP-BEASTFIT) and moving as an elephant: 0.1–0.2 %.
      // The others 0.1–0.4 %, 1–2.5 % before. The cattle at a trot: 0.60 % from its float file, right at the old 0.6 % line;
      // 0.64 % from the model pipeline's quantised one, FEAT-330, its points within 0.04 mm: a few points at a bone's border
      // going the other way. The line now 0.7 %: WP-FIX5)
      assert.ok(s < 0.007, `${sp} at ${speed} m/s: ${(s * 100).toFixed(2)} % of its edges torn`);
    }
  }
});

// WP-BEASTFIT (FEAT-215's left): the elephant's fitted feet under its legs, and a placed boar and elephant moving as themselves.
test('the elephant’s fitted feet are under its legs, its trunk’s tip not a foot (objects/rigFit.js fitQuadruped, feetOnly)', () => {
  const id = beastObjectId('elephant');
  const E = entryOf(id);
  const pos = meshOf(id, E).pos;
  const R = normalizeRig(E.rig);
  const P = turnY(pos, R.yaw);
  const n = P.length / 3;
  // (each leg's column of the mesh at its shin, a fifth to two fifths of its belly's height: its extent's middle seen from above)
  for (const L of ['LF', 'RF', 'LH', 'RH']) {
    const f = R.bones[L + '3'];
    const xs = [], zs = [];
    for (let k = 0; k < n; k++) {
      const y = P[k * 3 + 1];
      if (y < 0.2 * R.belly || y > 0.4 * R.belly) continue;
      if (Math.hypot(P[k * 3] - f[0], P[k * 3 + 2] - f[2]) < 0.12 * R.length) xs.push(P[k * 3]), zs.push(P[k * 3 + 2]);
    }
    assert.ok(xs.length > 20, `${L}: its leg's points (${xs.length})`);
    const mid = (a) => (Math.min(...a) + Math.max(...a)) / 2;
    const dx = f[0] - mid(xs), dz = f[2] - mid(zs);
    assert.ok(Math.hypot(dx, dz) < 0.05, `${L}: its foot ${(dz * 100).toFixed(1)} cm ahead of its leg, ${(dx * 100).toFixed(1)} cm aside`);
  }
  // (the fit kept is the fit made now; the trunk's tip, the low points well ahead of the fore feet, is not of its feet)
  const fit = fitQuadruped(pos, { forward: R.forward, like: R.like });
  for (const b of RIG_BONES) assert.ok(Math.hypot(...fit.bones[b].map((v, c) => v - R.bones[b][c])) < 0.01, `${b}: as fitted`);
  let y0 = Infinity, y1 = -Infinity;
  for (let k = 0; k < n; k++) (y0 = Math.min(y0, P[k * 3 + 1])), (y1 = Math.max(y1, P[k * 3 + 1]));
  const low = [];
  for (let k = 0; k < n; k++) if (P[k * 3 + 1] < y0 + 0.08 * (y1 - y0)) low.push(k);
  const feet = new Set(feetOnly(low, (k) => P[k * 3], (k) => P[k * 3 + 2], R.length));
  const tip = low.filter((k) => P[k * 3 + 2] > R.bones.LF3[2] + 0.4);
  assert.ok(tip.length > 10, `the trunk's tip on the ground (${tip.length} points)`);
  assert.equal(tip.filter((k) => feet.has(k)).length, 0, 'none of the trunk’s tip a foot');
  assert.ok(feet.size > 0.9 * (low.length - tip.length), 'its soles kept');
});

/**
 * A fitted beast moving at v for 4 s: its cadence (strides a second), its stride and its head's height (× its shoulder), its
 * body's rise and fall (× shoulder) and most pitch (rad: a canter's rocking), its fore knees' most fold (rad).
 */
function gaitOfFitted(id, species, v) {
  const E = entryOf(id);
  const rig = normalizeRig(E.rig);
  const F = buildFittedBeast(E, species, 1, { seed: 0.3 }, { skin: false });
  F.phase = 0;
  const dt = 1 / 60, N = 240;
  let head = 0, lo = Infinity, hi = -Infinity, knee = 0, rock = 0, cycles = 0, last = 0;
  const p = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    poseBeast(F, { species, anim: 'move', speed: v, seed: 0.3 }, i * dt, dt);
    if (F.phase < last) cycles++;
    last = F.phase;
    F.root.updateMatrixWorld(true);
    head += p.setFromMatrixPosition(F.b.head.matrixWorld).y / N;
    const by = p.setFromMatrixPosition(F.b.body.matrixWorld).y;
    (lo = Math.min(lo, by)), (hi = Math.max(hi, by));
    rock = Math.max(rock, Math.abs(F.b.body.rotation.x));
    knee = Math.max(knee, Math.abs(F.b.LF2.rotation.x), Math.abs(F.b.RF2.rotation.x));
  }
  return { cadence: (cycles + F.phase) / (N * dt), head: head / rig.shoulder, bob: (hi - lo) / rig.shoulder, rock, knee, stride: v / ((cycles + F.phase) / (N * dt)) / rig.shoulder };
}

test('a placed boar and elephant move as themselves, not as a sheep and a cow (rigs/animals.rig.json hoofed: boar.*, elephant.*)', () => {
  // (their library objects' rigs and the like a creature made an object gets)
  assert.equal(entryOf(beastObjectId('boar')).rig.like, 'boar');
  assert.equal(entryOf(beastObjectId('elephant')).rig.like, 'elephant');
  assert.equal(normalizeRig(entryOf(beastObjectId('elephant')).rig).like, 'elephant');
  assert.deepEqual(['sp:boar', 'sp:elephant', 'sp:goat', 'sp:fox'].map(creatureLike), ['boar', 'elephant', 'goat', 'fox']);
  // the boar's short quick trot, its head low: at 2.6 m/s (a trot for both) more strides a second, each shorter, its head lower
  const boar = gaitOfFitted(beastObjectId('boar'), 'boar', 2.6), asSheep = gaitOfFitted(beastObjectId('boar'), 'sheep', 2.6);
  assert.ok(gaitValue('boar', 'trotStride') < gaitValue('sheep', 'trotStride'));
  assert.ok(boar.stride < 0.85 * asSheep.stride, `its stride ${boar.stride.toFixed(2)} vs a sheep's ${asSheep.stride.toFixed(2)} shoulders`);
  assert.ok(boar.cadence > 1.2 * asSheep.cadence, `its cadence ${boar.cadence.toFixed(2)} vs ${asSheep.cadence.toFixed(2)} strides/s`);
  assert.ok(boar.head < asSheep.head - 0.04, `its head ${boar.head.toFixed(3)} vs ${asSheep.head.toFixed(3)} shoulders up`);
  // the elephant: a walk at 3 m/s (a cow trots), an amble at 5 (a cow canters): its legs straighter, its body steadier, its strides shorter
  for (const v of [3, 5]) {
    const el = gaitOfFitted(beastObjectId('elephant'), 'elephant', v), asCow = gaitOfFitted(beastObjectId('elephant'), 'cattle', v);
    assert.ok(el.knee < 0.6 * asCow.knee, `${v} m/s: its knees fold ${el.knee.toFixed(2)} vs a cow's ${asCow.knee.toFixed(2)} rad`);
    // (a cow's trot bounces its body, its canter rocks it; an elephant's walk and amble barely)
    assert.ok(el.bob + el.rock < 0.6 * (asCow.bob + asCow.rock), `${v} m/s: its body rises and falls ${el.bob.toFixed(3)} vs ${asCow.bob.toFixed(3)} shoulders, pitches ${el.rock.toFixed(3)} vs ${asCow.rock.toFixed(3)} rad`);
    assert.ok(el.stride < 0.9 * asCow.stride, `${v} m/s: its stride ${el.stride.toFixed(2)} vs ${asCow.stride.toFixed(2)} shoulders`);
    assert.ok(Math.abs(el.cadence - asCow.cadence) > 0.05 * asCow.cadence, `${v} m/s: its cadence ${el.cadence.toFixed(2)} vs ${asCow.cadence.toFixed(2)}`);
  }
});
