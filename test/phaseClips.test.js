import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { buildAnimal, poseAnimal } = await import('../src/render/animals.js');
const { buildDog, poseDog } = await import('../src/render/dogs.js');
const { SPECIES } = await import('../src/files/creatures.js');
const BC = await import('../src/rig/beastClips.js');

// FEAT-208 (PLAN3 HM): a cyclic clip by keys (a gait) plays by the stride's phase, not the world's time, so its feet
// keep the built-in gait's footing at any speed; a clip replaces, is layered over or is added to the built-in pose by
// its weight (rig/beastClips.js playClip).

/** How fast its planted feet slide (m/s, the mean while a foot is at its lowest), moving forward (+z) at v. */
function slip(F, pose, v, secs = 4) {
  const feet = BC.ikHandles(F).filter((h) => h.chain && /foot/.test(h.label));
  const dt = 1 / 60, rec = feet.map(() => []), w = new THREE.Vector3();
  for (let t = 0; t < secs; t += dt) {
    pose(F, v, t, dt);
    F.root.updateMatrixWorld(true);
    feet.forEach((h, i) => rec[i].push(F.root.worldToLocal(h.end.getWorldPosition(w)).clone()));
  }
  // (its forward +z or -z: whichever its planted feet sweep against)
  const by = (fw) => {
    let sum = 0, n = 0;
    for (const r of rec) {
      const minY = Math.min(...r.map((p) => p.y));
      for (let k = 1; k < r.length; k++)
        if (r[k].y < minY + 0.01 && r[k - 1].y < minY + 0.01) (sum += Math.abs((r[k].z - r[k - 1].z) / dt + fw * v)), n++;
    }
    return sum / n;
  };
  return Math.min(by(1), by(-1));
}

const kinds = () => {
  const G = SPECIES.horse.gaits;
  return [
    ['horse', buildAnimal('horse'), (F, v, t, dt) => poseAnimal(F, { species: 'horse', anim: 'move', speed: v }, t, dt), G.walk, [0.6 * G.walk, G.walk, 0.95 * ((G.walk + G.trot) / 2)]],
    ['dog', buildDog('shepherd'), (F, v, t, dt) => poseDog(F, { anim: 'walk', speed: v }, t, dt), 1.2, [0.6, 1.2, 2.0]],
  ];
};

test('a gait clip plays by the stride: its feet keep the built-in footing at three speeds (by the clock they slide)', () => {
  for (const [name, F, pose, vBake, speeds] of kinds()) {
    // (the gait's own footing, without its feet planted by IK: the test below)
    F.footLock = false;
    const builtIn = speeds.map((v) => slip(F, pose, v));
    // (a key a frame: the dog's footing, since its feet are lifted on the way forward, turns on the frames between)
    const walk = BC.bakeClip(F, (id, t, dt) => pose(F, vBake, t, dt), 'walk', { gait: true, step: 1 / 60 });
    assert.equal(BC.syncOf(walk), 'phase', `${name}: a looped gait plays by its phase`);
    BC.saveClip(F.clipKey, { ...walk, sync: 'time' });
    const byTime = speeds.map((v) => slip(F, pose, v));
    BC.saveClip(F.clipKey, walk);
    const byPhase = speeds.map((v) => slip(F, pose, v));
    BC.removeClip(F.clipKey, 'walk');
    const r = (a) => a.map((x) => x.toFixed(3)).join(' ');
    const msg = `${name} at ${r(speeds)} m/s: built-in ${r(builtIn)}, by phase ${r(byPhase)}, by time ${r(byTime)} m/s`;
    // (by the phase: as the built-in at every speed, its slide in step with the speed)
    speeds.forEach((v, i) => assert.ok(Math.abs(byPhase[i] - builtIn[i]) <= 0.1 * builtIn[i] + 0.02 * v + 0.005, msg));
    // (by the clock it drifts off the built-in's footing away from the speed it was baked at)
    assert.ok(Math.abs(byTime[2] - builtIn[2]) > 2 * Math.abs(byPhase[2] - builtIn[2]), msg);
    console.log(msg);
  }
});

test('its feet planted: a foot-lock IK layer over the gait clip by phase (each foot held where it touched down)', () => {
  for (const [name, F, pose, vBake, speeds] of kinds()) {
    F.footLock = false;
    const free = speeds.map((v) => slip(F, pose, v));
    const walk = BC.bakeClip(F, (id, t, dt) => pose(F, vBake, t, dt), 'walk', { gait: true, step: 0.05 });
    BC.saveClip(F.clipKey, walk);
    F.footLock = true;
    F._fl = null;
    const locked = speeds.map((v) => slip(F, pose, v));
    BC.removeClip(F.clipKey, 'walk');
    const r = (a) => a.map((x) => x.toFixed(3)).join(' ');
    const msg = `${name} at ${r(speeds)} m/s: its gait ${r(free)}, its feet locked ${r(locked)} m/s`;
    console.log(msg);
    speeds.forEach((v, i) => assert.ok(locked[i] < 0.12 * v && locked[i] < 0.4 * free[i], msg));
  }
});

test("the cat's gait: its stride and its paws' lift tuned (its rig file) so its feet can be planted", () => {
  // (before: its stride 0.9 × its shoulder, its paws lifted under 2 cm, swept back faster than it went: 1.3 × v free,
  // 0.6–1.1 × v locked; FEAT-208)
  const F = buildAnimal('cat');
  const pose = (F, v, t, dt) => poseAnimal(F, { species: 'cat', anim: 'move', speed: v }, t, dt);
  const speeds = [0.54, 0.9, 1.4, 1.8, 2.6];
  F.footLock = false;
  const free = speeds.map((v) => slip(F, pose, v));
  F.footLock = true;
  F._fl = null;
  const locked = speeds.map((v) => slip(F, pose, v));
  const r = (a) => a.map((x) => x.toFixed(3)).join(' ');
  const msg = `cat at ${r(speeds)} m/s: its gait ${r(free)}, its feet locked ${r(locked)} m/s`;
  console.log(msg);
  speeds.forEach((v, i) => assert.ok(locked[i] < 0.12 * v && free[i] < 0.25 * v, msg));
});

test('a clip replaces, is layered over or is added to the built-in pose by its weight', () => {
  const F = buildDog('shepherd');
  const pose = (anim) => poseDog(F, { anim, speed: 0 }, 0.3, 0);
  const q = (n) => BC.bonesOf(F)[n].quaternion.clone();
  pose('stand');
  const base = q('neck');
  const turned = [Math.sin(0.3), 0, 0, Math.cos(0.3)];
  const K = { id: 'sit', len: 1, loop: false, keys: [{ t: 0, q: { neck: turned } }] };
  const at = (o) => (BC.saveClip(F.clipKey, { ...K, ...o }), pose('sit'), q('neck'));
  const full = new THREE.Quaternion(...turned);
  // (replace: the clip's turn; layered at 0 the built-in's, at 1 the clip's, half way between at 0.5)
  assert.ok(at({}).angleTo(full) < 1e-3, 'replaced');
  BC.removeClip(F.clipKey, 'sit');
  pose('sit');
  const sitBase = q('neck');
  assert.ok(at({ blend: 'layer', weight: 0 }).angleTo(sitBase) < 1e-3, 'layered at 0: the built-in');
  assert.ok(at({ blend: 'layer', weight: 1 }).angleTo(full) < 1e-3, 'layered at 1: the clip');
  const half = at({ blend: 'layer', weight: 0.5 });
  assert.ok(Math.abs(half.angleTo(sitBase) - half.angleTo(full)) < 1e-3, 'layered at 0.5: half way');
  // (added: its change from its first key on top; a clip that holds its first key changes nothing)
  assert.ok(at({ blend: 'add', weight: 1 }).angleTo(sitBase) < 1e-3, 'added: no change from its first key, none');
  const nod = { id: 'sit', len: 1, loop: false, blend: 'add', weight: 0.5, keys: [{ t: 0, q: { neck: [0, 0, 0, 1] } }, { t: 0.2, q: { neck: [Math.sin(0.2), 0, 0, Math.cos(0.2)] } }] };
  BC.saveClip(F.clipKey, nod);
  poseDog(F, { anim: 'sit', speed: 0 }, 0.2, 0);
  assert.ok(Math.abs(q('neck').angleTo(sitBase) - 0.2) < 2e-3, `added at 0.5: half its 0.4 rad nod on top (${q('neck').angleTo(sitBase).toFixed(4)})`);
  // (kept through saving: its blend, weight and sync)
  const saved = BC.clipFor(F.clipKey, 'sit');
  assert.deepEqual([saved.blend, saved.weight, saved.sync], ['add', 0.5, undefined]);
  BC.removeClip(F.clipKey, 'sit');
  assert.ok(base.lengthSq() > 0);
});

test('a moving creature plays the clip saved under its gait (its act is "move")', () => {
  const F = buildAnimal('cat');
  const c = BC.normalizeClip({ id: 'walk', len: 1, loop: true, keys: [{ t: 0, q: { head: [Math.sin(0.4), 0, 0, Math.cos(0.4)] } }] });
  BC.saveClip(F.clipKey, c);
  poseAnimal(F, { species: 'cat', anim: 'move', speed: 0.5 }, 0.1, 1 / 60);
  assert.equal(F.gait, 'walk');
  assert.ok(BC.bonesOf(F).head.quaternion.angleTo(new THREE.Quaternion(Math.sin(0.4), 0, 0, Math.cos(0.4))) < 1e-3, 'its walk clip plays');
  BC.removeClip(F.clipKey, 'walk');
});
