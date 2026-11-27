import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, clipInfo, forgetCustom } from '../src/operator/rig.js';
import { overrideClip, overrideId, keyLocal, spanFor, saveAsClip, installCustom, normalizeLibrary, emptyLibrary, exportAll, importAll, saveCustom, loadCustom, isOverridden } from '../src/ai/customAnims.js';
import { CUSTOM, OVERRIDE } from '../src/ai/customReg.js';
import { evalKeys } from '../src/operator/animAdjust.js';

/**
 * Any clip edited in the Rig (rig/stage.js's transport and Clips folder): a built-in clip's
 * editable copy (ai/customAnims.js overrideClip) plays exactly as the built-in until it is keyed;
 * an edit keyed at a frame changes the pose there and leaves it as it was away from it (keyLocal:
 * the motion round it held, eased in and out); saved, the copy is played in the built-in's place
 * by every figure (operator/rig.js OVERRIDE), kept in the library (in the browser, in the export)
 * and reverted by taking it out; saved as, it is a new animation with a name and a group.
 */
function figure() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  return new OperatorFigure(A, { zones: false, loadout: 'rifle' });
}
const at = (f, u) => {
  f.setPhase(u);
  f.update(0);
  f.group.updateMatrixWorld(true);
  return f;
};
const wp = (f, b) => f.bones[b].getWorldPosition(new THREE.Vector3());
const store = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test('keyed locally: the edit at its frame, the curve as it was a span away, eased between', () => {
  const K = [];
  keyLocal(K, 0.5, [0.4, 0, 0], [0, 0, 0], 0.1);
  assert.deepEqual(K.map((k) => +k[0].toFixed(3)), [0.4, 0.5, 0.6], 'held either side');
  assert.ok(Math.abs(evalKeys(K, 0.5, false, [0, 0, 0])[0] - 0.4) < 1e-9);
  assert.ok(Math.abs(evalKeys(K, 0.2, false, [0, 0, 0])[0]) < 1e-9, 'unchanged away from it');
  assert.ok(Math.abs(evalKeys(K, 0.9, false, [0, 0, 0])[0]) < 1e-9);
  const mid = evalKeys(K, 0.45, false, [0, 0, 0])[0];
  assert.ok(mid > 0.05 && mid < 0.4, `eased in: ${mid.toFixed(3)}`);
  // a second edit near it: no more holds there, the key changed
  keyLocal(K, 0.52, [0.5, 0, 0], [0, 0, 0], 0.1);
  assert.equal(K.length, 4);
  // at the clip's ends: no hold outside it
  const E = [];
  keyLocal(E, 0.02, [1, 2, 3, 1], [1, 2, 3, 0], 0.1);
  assert.deepEqual(E.map((k) => +k[0].toFixed(2)), [0.02, 0.12]);
  assert.ok(Math.abs(evalKeys(E, 0.5, false, [0, 0, 0, 0])[3]) < 1e-9, 'a pin let go after its span');
  assert.equal(spanFor(0.85), 0.2, 'a short clip: a fifth of it');
  assert.ok(Math.abs(spanFor(2) - 0.125) < 1e-9, 'a quarter of a second');
  assert.equal(spanFor(10), 0.04);
});

test('the copy of a built-in plays exactly as it until keyed; keyed at a frame, it changes there and not far from it', () => {
  const f = figure();
  const id = 'vaultStep';
  const info = clipInfo(id);
  const c = overrideClip(id, info, 'Vault (step-over)');
  assert.equal(c.base, id);
  assert.equal(c.of, id);
  assert.equal(c.id, overrideId(id));
  assert.ok(Math.abs(c.length - info.duration) < 1e-9 && c.loop === false);
  const sample = () => [0.2, 0.5, 0.8].map((u) => at(f, u) && wp(f, 'footR').clone());
  f.play(id, { fade: 0, restart: true });
  const before = sample();
  // in use, no keys: the same pose
  OVERRIDE[id] = c;
  f.play(id, { fade: 0, restart: true });
  const same = sample();
  same.forEach((p, i) => assert.ok(p.distanceTo(before[i]) < 1e-4, `unkeyed copy at ${[0.2, 0.5, 0.8][i]}: ${p.distanceTo(before[i])}`));
  // the right thigh turned at 0.5 (a local key): the foot moves there, not at 0.2 or 0.8
  keyLocal((c.bones.thighR = { amp: 1, keys: [] }).keys, 0.5, [-0.5, 0, 0], [0, 0, 0], spanFor(c.length), c.loop);
  forgetCustom(c);
  f.play(id, { fade: 0, restart: true });
  const after = sample();
  assert.ok(after[1].distanceTo(before[1]) > 0.1, `the foot moved at the edit: ${after[1].distanceTo(before[1]).toFixed(3)}`);
  assert.ok(after[0].distanceTo(before[0]) < 1e-3 && after[2].distanceTo(before[2]) < 1e-3, 'not away from it');
  // a foot pinned at a frame: on its point there (figure space), the clip's own away from it
  const pin = [-0.1, 0.9, 0.3];
  keyLocal((c.ik.footR = { keys: [] }).keys, 0.5, [...pin, 1], [...pin, 0], spanFor(c.length), c.loop);
  forgetCustom(c);
  f.play(id, { fade: 0, restart: true });
  at(f, 0.5);
  const p = f.group.worldToLocal(wp(f, 'footR'));
  assert.ok(p.distanceTo(new THREE.Vector3(...pin)) < 0.03, `pinned: ${p.toArray().map((v) => v.toFixed(2))}`);
  at(f, 0.2);
  assert.ok(wp(f, 'footR').distanceTo(before[0]) < 1e-3, 'the pin let go away from its frame');
  delete OVERRIDE[id];
});

test('saved: in the library (the browser, the export), installed in the built-in\'s place for every figure; reverted: as made', () => {
  const id = 'vaultSide';
  const lib = emptyLibrary();
  const c = overrideClip(id, clipInfo(id), 'Vault (side)');
  keyLocal((c.bones.chest = { amp: 1, keys: [] }).keys, 0.4, [0.3, 0, 0], [0, 0, 0], 0.1);
  lib.overrides[id] = c;
  const S = store();
  assert.ok(saveCustom(lib, S));
  const back = loadCustom(S);
  assert.ok(back.overrides[id], 'kept in the browser');
  assert.equal(back.overrides[id].base, id);
  assert.equal(back.overrides[id].bones.chest.keys.length, c.bones.chest.keys.length);
  // and in the export (with the agents and the archetypes' adjustments)
  const J = importAll(exportAll({ custom: lib }));
  assert.ok(J.custom.overrides[id]);
  // a broken entry (a custom id, nothing) is left out
  assert.deepEqual(Object.keys(normalizeLibrary({ overrides: { c_x: c, idle: null } }).overrides), []);
  installCustom(back);
  assert.ok(isOverridden(id) && OVERRIDE[id].bones.chest);
  assert.equal(CUSTOM[overrideId(id)], undefined, 'not a custom clip of its own');
  // two figures: both play the copy under the built-in's name
  const f1 = figure(), f2 = figure();
  for (const f of [f1, f2]) f.play(id, { fade: 0, restart: true });
  const q1 = at(f1, 0.4).bones.chest.quaternion.clone(), q2 = at(f2, 0.4).bones.chest.quaternion.clone();
  assert.ok(q1.angleTo(q2) < 1e-6);
  delete back.overrides[id];
  installCustom(back);
  assert.ok(!isOverridden(id), 'reverted');
  f1.play(id, { fade: 0, restart: true });
  assert.ok(at(f1, 0.4).bones.chest.quaternion.angleTo(q1) > 0.2, 'as made again');
  installCustom(emptyLibrary());
});

test('saved as: a new animation with its name and group, keyed over the built-in', () => {
  const lib = emptyLibrary();
  const c = overrideClip('mantle', clipInfo('mantle'), 'Mantle');
  keyLocal((c.root = []), 0.5, [0, 0.1, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], 0.1);
  const nid = saveAsClip(lib, c, { name: 'High mantle', group: 'Moving' });
  assert.equal(nid, 'c_highMantle');
  const n = lib.clips[nid];
  assert.equal(n.label, 'High mantle');
  assert.equal(n.group, 'Moving');
  assert.equal(n.base, 'mantle', 'played over the built-in');
  assert.equal(n.of, undefined, 'not an override');
  assert.equal(n.root.length, c.root.length);
  assert.equal(saveAsClip(lib, c, { name: 'High mantle', group: 'Moving' }), 'c_highMantle2', 'a name taken: a number after it');
  installCustom(lib);
  assert.ok(CUSTOM[nid]);
  const f = figure();
  f.play(nid, { fade: 0, restart: true });
  assert.equal(f.shown, nid);
  installCustom(emptyLibrary());
});
