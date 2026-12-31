// FEAT-165 (the motion map: the parts' forces, a rig file read in) and FEAT-169 (a mapped object in the Rig: listed
// beside the agents, animals and vehicles, its skeleton its rig file's, its mesh skinned to it, its parts swaying by
// their forces in the clip's wind or the Rig's weather). The palm (photo → TRELLIS, FEAT-181's rig file) in a gale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

installFakeDom();
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
if (!globalThis.localStorage) globalThis.localStorage = mem();

const MM = await import('../src/objects/motionMap.js');
const { mappedSkin, boneSegments } = await import('../src/objects/mappedSkin.js');
const rigs = await import('../src/rig/rigFiles.js');
const { rigTargetForEntry, rigListLabel } = await import('../src/rig/objects.js');
const { skillRows, clipMotion } = await import('../src/rig/standIn.js');
const { animationGroups } = await import('../src/editor/animations.js');
const { normalizeEntry } = await import('../src/objects/modelLibrary.js');
const { RIG_CLIPS } = await import('../src/objects/rigFit.js');
const { buildMappedFigure, poseMapped } = await import('../src/render/riggedObject.js');

const LIB = new URL('../public/library/objects/', import.meta.url);
const entryOf = (id) => JSON.parse(fs.readFileSync(new URL(`${id}/entry.json`, LIB), 'utf8'));
/** The TRELLIS palm's mesh (its .glb's geometry, as test/rigPrep.test.js reads it), stood on its base as the library places it (its entry's pivot: base). */
function palmMesh() {
  const b = fs.readFileSync(new URL('imported/palm-tree/Palm tree.glb', LIB));
  const L = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + L).toString()), bin = 20 + L + 8;
  const acc = (i, C) => {
    const A = J.accessors[i], V = J.bufferViews[A.bufferView];
    const n = A.count * { SCALAR: 1, VEC2: 2, VEC3: 3 }[A.type];
    const o = bin + (V.byteOffset ?? 0) + (A.byteOffset ?? 0);
    const T = A.componentType === 5126 ? Float32Array : Uint32Array;
    return C.from(new T(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + n * 4)));
  };
  const p = J.meshes[0].primitives[0];
  const pos = acc(p.attributes.POSITION, Float32Array);
  let y0 = Infinity;
  for (let i = 1; i < pos.length; i += 3) y0 = Math.min(y0, pos[i]);
  for (let i = 1; i < pos.length; i += 3) pos[i] -= y0;
  return { pos, idx: acc(p.indices, Uint32Array) };
}
const PALM = palmMesh();
const palmRig = () => rigs.rigRef('palm-tree#palmTree');

/** Run a part's sway for s seconds in a steady wind: its bend over time. */
function run(phys, speed, s = 6, dt = 1 / 60, gust = 0) {
  const st = {};
  const xs = [];
  for (let t = 0; t < s; t += dt) (MM.stepSway(st, [{ name: 'p', phys }], { speed, gust }, dt, t), xs.push(st.p.x));
  return xs;
}

test('the parts’ forces (FEAT-165): a gale bends more than a breeze, a stiffer part less, a heavier one slower, more damping settles sooner', () => {
  const trunk = { role: 'trunk' };
  const breeze = run(trunk, 5).at(-1), gale = run(trunk, 24).at(-1);
  assert.ok(gale > 0.05 && gale > breeze * 10, `a gale ${gale.toFixed(3)} rad, a breeze ${breeze.toFixed(4)}`);
  const stiff = run({ role: 'trunk', stiffness: 0.95 }, 24).at(-1);
  assert.ok(stiff < gale * 0.5, 'a stiffer trunk gives less');
  // (the time to half its bend: a heavy one slower)
  const half = (xs) => xs.findIndex((x) => x > xs.at(-1) / 2);
  assert.ok(half(run({ role: 'trunk', kg: 2000 }, 24)) > half(run({ role: 'trunk', kg: 20 }, 24)), 'a heavy trunk answers slower');
  // (its overshoot past where it settles)
  const over = (xs) => Math.max(...xs) / xs.at(-1);
  assert.ok(over(run({ role: 'trunk', damping: 0.9 }, 24)) < over(run({ role: 'trunk', damping: 0 }, 24)), 'more damping, less overshoot');
  assert.equal(run({ role: 'body' }, 24).at(-1), 0, 'a rigid part stands');
  // (leaves flutter on top; a trunk does not)
  const st = {};
  MM.stepSway(st, [{ name: 'leaves', phys: { role: 'leaves' } }, { name: 'trunk', phys: trunk }], { speed: 20 }, 0.3, 1.1);
  assert.notEqual(st.leaves.flutter, 0);
  assert.equal(st.trunk.flutter, 0);
  // (a hit: a push, then back)
  const h = {};
  MM.stepSway(h, [{ name: 'p', phys: trunk }], { speed: 0, push: { '*': 1.6 } }, 0.05, 0);
  assert.ok(h.p.x > 0.01);
  for (let t = 0; t < 20; t += 1 / 60) MM.stepSway(h, [{ name: 'p', phys: trunk }], { speed: 0 }, 1 / 60, t);
  assert.ok(Math.abs(h.p.x) < 0.01, 'it comes back');
  assert.ok(MM.gustAt(10, 0.6, 1.3) !== 10 && MM.gustAt(10, 0, 1.3) === 10);
});

test('a rig file read into the motion map (FEAT-165 ⇄ FEAT-181): the palm’s trunk bends, its fronds flutter; kept on its entry', () => {
  const E = entryOf('imported/palm-tree');
  assert.equal(MM.normalizeMotion(E).model, 'plant', 'its old wind read into the map');
  const R = palmRig();
  assert.ok(R, 'public/examples/rigs/palm-tree.rig.json');
  const f = MM.motionFromRig(E, R.rig, { ref: 'palm-tree#palmTree' });
  assert.equal(f.motion.model, 'plant');
  assert.equal(f.motion.rigFile, 'palm-tree#palmTree');
  const trunk = f.motion.parts.find((p) => p.name === 'Trunk');
  assert.equal(trunk.phys.role, 'trunk');
  assert.equal(trunk.phys.wind, 'bend');
  const fronds = f.motion.parts.filter((p) => /^Frond \d$/.test(p.name));
  assert.equal(fronds.length, 6);
  assert.ok(fronds.every((p) => p.phys.wind === 'flutter'));
  assert.deepEqual(f.wind, E.wind, 'its wind kept in step');
  // (kept whole by the library: the entry's normalizer keeps the map and its rig file)
  const N = normalizeEntry({ ...E, ...f });
  assert.equal(N.motion.rigFile, 'palm-tree#palmTree');
  assert.equal(N.motion.parts.length, 7);
  // (a part's forces set, by name: the map changed, the rest kept)
  const g = MM.setMotionPartPhys({ ...E, ...f }, 'Trunk', { role: 'trunk', stiffness: 0.9, damping: 0.5, kg: 300 });
  const t2 = g.motion.parts.find((p) => p.name === 'Trunk').phys;
  assert.deepEqual([t2.stiffness, t2.damping, t2.kg], [0.9, 0.5, 300]);
  assert.equal(g.motion.rigFile, 'palm-tree#palmTree');
  // (auto-suggest first: names and a plant's rules, the rig file read in)
  const a = MM.autoMotion(E, { rig: R.rig, ref: 'palm-tree#palmTree' });
  assert.equal(a.fields.motion.rigFile, 'palm-tree#palmTree');
  assert.ok(a.fields.motion.parts.length >= 7);
  // (the tank's and the frigate's pivots: a part on a pivot reads as a metal part, a sail as cloth)
  assert.equal(MM.motionPartOfRigPart({ name: 'Fore sails 1', use: 'cloth' }).phys.body, 'cloth');
  assert.equal(MM.motionPartOfRigPart({ name: 'Turret', use: 'pivot' }).phys.role, 'turret');
  assert.equal(MM.motionPartOfRigPart({ name: 'Main mast', use: 'bend' }).phys.role, 'mast');
});

test('a mapped object in the Rig (FEAT-169): listed beside the rigged ones, its clips, its rows; the tank and the frigate as they were', () => {
  const palm = entryOf('imported/palm-tree');
  assert.ok(MM.mappedInRig(palm), 'a plant');
  const T = rigTargetForEntry(palm);
  assert.equal(T.standIn.kind, 'rigged');
  assert.equal(T.standIn.rigged.kind, 'mapped');
  assert.equal(T.standIn.rigged.model, 'plant');
  assert.equal(T.standIn.rigged.rigFile, 'palm-tree#palmTree', 'its rig file found by its object');
  assert.match(rigListLabel(palm), /^mapped: plant/);
  const clips = animationGroups(T.standIn)[0].clips.map((c) => c.id);
  assert.deepEqual(clips, Object.keys(RIG_CLIPS.mapped));
  assert.ok(clips.includes('gale') && clips.includes('weather'));
  assert.deepEqual(clipMotion(T.standIn, 'gale'), { anim: 'gale', speed: 0 });
  const rows = skillRows(T.standIn);
  assert.equal(rows.find((r) => r.label === 'Motion map').value, 'plant');
  assert.equal(rows.find((r) => r.label === 'Skeleton').value, 'palm-tree#palmTree');
  // (not listed: a building, a fitted rig (listed as before), nothing mapped)
  assert.equal(MM.mappedInRig({ kind: 'building', motion: { model: 'plant' } }), false);
  assert.equal(MM.mappedInRig({ name: 'box' }), false);
  assert.equal(rigTargetForEntry({ id: 'x', name: 'Box', kind: 'thing', motion: { model: 'rigid' } }), null, 'a rigid thing with nothing on it is not');
  assert.equal(rigTargetForEntry({ id: 'x', name: 'Jelly', motion: { model: 'soft' } }).standIn.rigged.model, 'soft');
  for (const id of ['vehicles/military/tank', 'ships/ships/frigate']) {
    const E = entryOf(id);
    const R = rigTargetForEntry(E);
    assert.equal(R.standIn.rigged.kind, 'pivots', `${id}: on its pivots, as before`);
    assert.equal(MM.mappedInRig(E), false);
  }
  // (the clips' winds: the Rig's weather for 'weather')
  assert.deepEqual(MM.mappedWind('gale'), { speed: 24, dir: 0, gust: 0.6 });
  assert.equal(MM.mappedWind('weather', { speed: 18, dir: 1 }).speed, 18);
  assert.equal(MM.mappedWind('stand', { speed: 18, dir: 1 }).speed, 0);
});

test('its skeleton and skin (FEAT-169): the palm’s rig file’s bones, its trunk on its chain and each frond on its bone; one from its shape', () => {
  const R = palmRig();
  const sway = MM.boneSway(R.rig.skeleton, MM.motionFromRig(entryOf('imported/palm-tree'), R.rig).motion);
  for (const k of [0, 1, 2, 3]) assert.deepEqual([sway[`trunk_${k}`].part, sway[`trunk_${k}`].share], ['Trunk', 0.25]);
  assert.equal(sway.frond3.part, 'Frond 3');
  assert.equal(sway.body, undefined, 'its root stands');
  const segs = boneSegments(R.rig.skeleton);
  assert.equal(segs.find((s) => s.name === 'trunk_0').next, 'trunk_1');
  assert.equal(segs.find((s) => s.name === 'trunk_1').prev, 'trunk_0');
  const t0 = performance.now();
  const W = mappedSkin(PALM, R.rig.skeleton, { parts: R.rig.parts, plant: true });
  const ms = performance.now() - t0;
  assert.equal(W.by, 'plant');
  const n = PALM.pos.length / 3;
  for (const b of ['trunk_0', 'trunk_3', 'frond1', 'frond2', 'frond3', 'frond4', 'frond5', 'frond6']) assert.ok((W.byBone[b] ?? 0) > 50, `${b}: ${W.byBone[b]} vertices`);
  for (let v = 0; v < n; v += 997) {
    const s = W.weight[v * 4] + W.weight[v * 4 + 1] + W.weight[v * 4 + 2] + W.weight[v * 4 + 3];
    assert.ok(Math.abs(s - 1) < 1e-5, 'its weights sum to one');
  }
  console.log(`  the palm skinned: ${n.toLocaleString()} vertices in ${ms.toFixed(0)} ms`, W.byBone);
  // (no rig file: a trunk and a crown made from its shape)
  const made = MM.mappedSkeleton(entryOf('imported/palm-tree'));
  assert.deepEqual(made.bones.map((b) => b.name), ['body', 'trunk_0', 'trunk_1', 'trunk_2', 'trunk_3', 'crown']);
  const W2 = mappedSkin(PALM, made, { plant: true });
  assert.ok(W2.byBone.crown > 1000 && W2.byBone.trunk_0 > 50);
  // (a weight painted where the fit is wrong: the vertex's whole share)
  const W3 = mappedSkin(PALM, made, { plant: true, painted: [{ vertex: 0, bone: 'crown', weight: 0.75 }, { vertex: 0, bone: 'trunk_1', weight: 0.25 }] });
  assert.deepEqual([W3.index[0], W3.index[1], W3.weight[0], W3.weight[1]], [5, 2, 0.75, 0.25]);
  assert.deepEqual(MM.mappedSkeleton({ motion: { model: 'soft' }, shape: { min: [0, 0, 0], max: [1, 2, 1] } }).bones.map((b) => b.name), ['body', 'top']);
});

test('the palm in a gale on the Rig’s stage (FEAT-169): its crown downwind, in the Rig’s weather too; held still in still air', async () => {
  const palm = entryOf('imported/palm-tree');
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(PALM.pos, 3));
  geo.setIndex(new THREE.BufferAttribute(PALM.idx, 1));
  const placed = new THREE.Group().add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial()));
  let weather = { speed: 0, dir: 0 };
  const F = buildMappedFigure(palm, { fit: 3.6, placed, rigs, weather: () => weather });
  await F.ready;
  assert.equal(F.skeletonFrom, 'palm-tree#palmTree');
  assert.equal(F.merged.length, 1);
  assert.ok(F.chains.length >= 1, 'its trunk’s IK chain (🦴 Keys drags its tip)');
  const tip = () => F.b.frond1.getWorldPosition(new THREE.Vector3());
  const rest = tip();
  const play = (anim, s) => { for (let t = 0; t < s; t += 1 / 30) poseMapped(F, anim, t, 1 / 30); };
  play('stand', 2);
  assert.ok(tip().distanceTo(rest) < 1e-6, 'still air: it stands');
  play('gale', 4);
  const g = tip().sub(rest);
  assert.ok(g.x > 0.1 && Math.abs(g.z) < g.x, `a gale towards +x: its crown ${g.x.toFixed(2)} m downwind`);
  // (the Rig's weather: towards +z)
  weather = { speed: 24, dir: Math.PI / 2 };
  play('weather', 6);
  const w = tip().sub(rest);
  assert.ok(w.z > 0.1 && Math.abs(w.x) < w.z, `the Rig’s wind towards +z: ${w.z.toFixed(2)} m`);
  // (a stiffer trunk set in the Rig: less)
  const stiff = F.swayParts.find((p) => p.name === 'Trunk');
  stiff.params = MM.swayParams({ role: 'trunk', stiffness: 1 });
  play('weather', 6);
  assert.ok(tip().sub(rest).z < w.z, 'a stiffer trunk bends less');
});
