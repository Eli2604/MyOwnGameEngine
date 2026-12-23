// FEAT-175: weights painted on a skinned mesh (rig/skinWeights.js: made by nearness, the brush's add, subtract, smooth
// and normalize, the heat colour, kept in the rig file by the mesh's points), and the bat rigged with it: its own
// skeleton, IK chains and clips in public/examples/rigs/bat.rig.json, its mesh skinned to it (render/riggedObject.js
// 'skeleton'), its wings moved by its bones; the Rig's Skeleton & IK paints and saves them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { boneSegments, autoWeights, paintWeights, normalizeSkin, heatColours, heat, weightSummary, encodeWeights, decodeWeights, skinOf, distinctPoints, boneWeight } from '../src/rig/skinWeights.js';
import { normalizeSkeleton } from '../src/rig/rigSkeleton.js';
import { rigOf, rigsOfObject, keptRigFile } from '../src/rig/rigFiles.js';
import { readGlbMesh } from '../src/render/fileModels.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const sums = (skin) => {
  for (let v = 0; v < skin.n; v++) {
    const s = skin.weight[v * 4] + skin.weight[v * 4 + 1] + skin.weight[v * 4 + 2] + skin.weight[v * 4 + 3];
    if (Math.abs(s - 1) > 1e-5) return s;
  }
  return 1;
};
/** A bar of 21 × 3 points along x from 0 to 2 m, and a skeleton of two bones (a: 0..1, b: 1..2). */
const bar = () => {
  const pos = [];
  for (let i = 0; i <= 20; i++) for (const z of [-0.05, 0, 0.05]) pos.push(i * 0.1, 0, z);
  return new Float32Array(pos);
};
// (a bone's pivot in its parent's frame: WP-C, every skeleton; an old one in the object's frame converted when read)
const two = (frame) =>
  normalizeSkeleton(frame === 'object'
    ? { frame, bones: [{ name: 'a', pivot: [0, 0, 0], axis: 'z' }, { name: 'b', parent: 'a', pivot: [1, 0, 0], axis: 'z', tip: [1, 0, 0] }] }
    : { bones: [{ name: 'a', pivot: [0, 0, 0], axis: 'z' }, { name: 'b', parent: 'a', pivot: [1, 0, 0], axis: 'z', tip: [1, 0, 0] }] });

test('bones as segments (pivots in their parents’ frames; an old object-frame one converted); weights by nearness add up to 1, a bone’s middle its own', () => {
  for (const fr of ['parent', 'object']) {
    const S = boneSegments(two(fr));
    assert.deepEqual(S.map((s) => [s.name, s.a, s.b]), [['a', [0, 0, 0], [1, 0, 0]], ['b', [1, 0, 0], [2, 0, 0]]], fr);
    assert.ok(!('frame' in two(fr)), 'no frame field kept');
  }
  // (in the parent's frame a child's pivot adds up)
  const P = boneSegments(normalizeSkeleton({ bones: [{ name: 'r', pivot: [0, 1, 0] }, { name: 'c', parent: 'r', pivot: [0, 1, 0] }] }));
  assert.deepEqual(P[1].a, [0, 2, 0]);
  // (an old skeleton that says it is in the object's frame, handed in as it is: read the same)
  assert.deepEqual(boneSegments({ frame: 'object', bones: [{ name: 'r', pivot: [0, 1, 0] }, { name: 'c', parent: 'r', pivot: [0, 2, 0] }] })[1].a, [0, 2, 0]);
  const pos = bar();
  const skin = autoWeights(pos, boneSegments(two()));
  assert.equal(sums(skin), 1);
  assert.ok(boneWeight(skin, 3 * 3 + 1, 0) > 0.95, 'x = 0.3: bone a');
  assert.ok(boneWeight(skin, 17 * 3 + 1, 1) > 0.95, 'x = 1.7: bone b');
  const mid = boneWeight(skin, 10 * 3 + 1, 0);
  assert.ok(mid > 0.3 && mid < 0.7, `the joint shared (${mid})`);
  assert.deepEqual(weightSummary(skin, ['a', 'b']), { a: 33, b: 30 }, 'the joint’s points (a tie) to the first');
});

test('the brush: add, subtract (to its parent when it held alone), smooth, normalize; the heat colour', () => {
  const pos = bar();
  const skin = autoWeights(pos, boneSegments(two()));
  const v = 5 * 3 + 1; // (x = 0.5: bone a's)
  assert.ok(boneWeight(skin, v, 1) < 0.05);
  const n = paintWeights(skin, pos, { bone: 1, center: [0.5, 0, 0], radius: 0.25, strength: 0.6, mode: 'add' });
  assert.ok(n >= 9 && n <= 15, `${n} vertices under the brush`);
  const w1 = boneWeight(skin, v, 1);
  assert.ok(w1 > 0.55, `b raised at the centre (${w1})`);
  assert.ok(boneWeight(skin, 9 * 3 + 1, 1) < 0.5, 'less toward the rim');
  assert.ok(boneWeight(skin, 0 * 3 + 1, 1) < 0.01, 'nothing outside it');
  assert.equal(sums(skin), 1);
  paintWeights(skin, pos, { bone: 1, center: [0.5, 0, 0], radius: 0.25, strength: 1, mode: 'subtract', falloff: 'constant' });
  assert.ok(boneWeight(skin, v, 1) < 1e-6, 'taken off again');
  assert.equal(sums(skin), 1);
  // (held alone: what it gives up goes to its fallback)
  const lone = autoWeights(pos, boneSegments(two()));
  for (let k = 0; k < lone.n; k++) lone.index.set([1, 0, 0, 0], k * 4), lone.weight.set([1, 0, 0, 0], k * 4);
  paintWeights(lone, pos, { bone: 1, center: [2, 0, 0], radius: 0.15, strength: 0.5, mode: 'subtract', falloff: 'constant', fallback: 0 });
  assert.ok(Math.abs(boneWeight(lone, 20 * 3 + 1, 0) - 0.5) < 1e-6, 'half to its parent');
  // smooth: a hard edge blended
  const hard = autoWeights(pos, boneSegments(two()));
  for (let k = 0; k < hard.n; k++) hard.index.set([pos[k * 3] < 1 ? 0 : 1, 0, 0, 0], k * 4), hard.weight.set([1, 0, 0, 0], k * 4);
  paintWeights(hard, pos, { center: [1, 0, 0], radius: 0.35, strength: 1, mode: 'smooth', falloff: 'constant' });
  const e = boneWeight(hard, 9 * 3 + 1, 0);
  assert.ok(e > 0.3 && e < 0.7, `the edge blended (${e})`);
  assert.equal(sums(hard), 1);
  // normalize: weights that do not add up made to
  hard.weight.set([0.2, 0.2, 0, 0], 0);
  hard.index.set([0, 1, 0, 0], 0);
  normalizeSkin(hard);
  assert.deepEqual([...hard.weight.subarray(0, 2)].map((x) => +x.toFixed(3)), [0.5, 0.5]);
  // heat: blue to red
  assert.deepEqual(heat(0).map((x) => +x.toFixed(2)), [0.05, 0.1, 0.6]);
  assert.deepEqual(heat(1).map((x) => +x.toFixed(2)), [1, 0.1, 0.05]);
  const C = heatColours(skin, 0);
  assert.equal(C.length, skin.n * 3);
  assert.ok(C[0] > 0.9 && C[2] < 0.1, 'bone a at x = 0: red');
});

test('kept in the rig file by the mesh’s points: read back onto the same mesh in another order, split, moved a hair', () => {
  const pos = bar();
  const skin = autoWeights(pos, boneSegments(two()));
  paintWeights(skin, pos, { bone: 1, center: [0.4, 0, 0], radius: 0.3, strength: 0.7 });
  const W = encodeWeights(skin, ['a', 'b'], { pos });
  assert.equal(W.count, 63);
  assert.deepEqual(W.bones, ['a', 'b']);
  // (the same mesh: its vertices reversed and each one split in two, moved 20 µm)
  const n = pos.length / 3;
  const pos2 = new Float32Array(n * 6);
  for (let v = 0; v < n; v++) for (let c = 0; c < 2; c++) for (let k = 0; k < 3; k++) pos2[((n - 1 - v) * 2 + c) * 3 + k] = pos[v * 3 + k] + 2e-5;
  const D = decodeWeights(JSON.parse(JSON.stringify(W)), ['a', 'b'], { pos: pos2 });
  assert.equal(D.missed, 0);
  for (let v = 0; v < n; v++) for (const c of [0, 1]) assert.ok(Math.abs(boneWeight(D.skin, (n - 1 - v) * 2 + c, 1) - boneWeight(skin, v, 1)) < 0.006);
  // a bone renamed since: its weight goes to the others
  const R = decodeWeights(W, ['a', 'c'], { pos });
  assert.equal(sums(R.skin), 1);
  assert.ok(boneWeight(R.skin, 4 * 3 + 1, 0) > 0.99);
  // a vertex far from every kept point: by nearness (skinOf)
  const far = new Float32Array([...pos, 1.5, 3, 0]);
  const K = skinOf(far, two(), ['a', 'b'], W);
  assert.ok(K.fromFile > 0.98 && K.fromFile < 1);
  assert.equal(sums(K.skin), 1);
  assert.equal(distinctPoints(pos2).count, 63);
});

test('the bat rigged by its own skeleton: its file, its wings’ bones and IK, its clips, its painted weights moving its mesh', async () => {
  const R = rigOf('bat');
  assert.equal(R.object, 'creatures/animals/bat');
  const S = normalizeSkeleton(R.skeleton);
  for (const b of ['body', 'head', 'shoulderL', 'armL', 'elbowL', 'handL', 'shoulderR', 'armR', 'elbowR', 'handR']) assert.ok(S.bones.some((x) => x.name === b), b);
  assert.deepEqual(S.ik.map((c) => c.id), ['wingL', 'wingR', 'look']);
  assert.ok(R.weights.count > 500 && R.weights.data && R.weights.points, 'its weights kept');
  assert.deepEqual(Object.keys(R.clips).sort(), ['flap', 'fold', 'glide', 'spread', 'stand']);
  assert.equal(rigsOfObject('creatures/animals/bat')[0].file, 'bat');
  // the Rig opens it on a stand-in of its own skeleton
  const entry = JSON.parse(readFileSync(new URL('../public/library/objects/creatures/animals/bat/entry.json', import.meta.url), 'utf8'));
  const { rigTargetForEntry, rigListLabel } = await import('../src/rig/objects.js');
  const T = rigTargetForEntry(entry);
  assert.equal(T.standIn.kind, 'rigged');
  assert.equal(T.standIn.rigged.kind, 'skeleton');
  assert.equal(T.standIn.rigged.file, 'bat#bat');
  assert.ok(T.standIn.rigged.clips.flap.len > 0);
  assert.match(rigListLabel(entry), /own skeleton \(11 bones\)/);
  const { animationGroups } = await import('../src/editor/animations.js');
  assert.ok(animationGroups(T.standIn).flatMap((g) => g.clips).some((c) => c.id === 'flap'), 'its clips listed');
  // its mesh (its file's) skinned to it: the weights the file's, painted
  const m = readGlbMesh(new Uint8Array(readFileSync(new URL('../public/library/objects/creatures/animals/bat/object.glb', import.meta.url))));
  const placed = new THREE.Group();
  for (const r of m.regions) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    g.setIndex(new THREE.BufferAttribute(r.index, 1));
    placed.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial()));
  }
  const { buildRiggedFigure, poseRigged, poseJoints, skeletonRigFor } = await import('../src/render/riggedObject.js');
  assert.equal(skeletonRigFor(entry).kind, 'skeleton');
  const F = buildRiggedFigure(entry, { placed, size: 1 });
  await F.ready;
  assert.equal(F.rigKind, 'skeleton');
  assert.equal(F.skinFromFile, 1, 'every vertex’s weights the file’s');
  assert.equal(F.skinMeshes.length, m.regions.length);
  assert.equal(F.chains.length, 3);
  const head = weightSummary(F.skin, F.boneNames);
  assert.ok(head.armL > 50 && head.armR > 50 && head.body > 200, JSON.stringify(head));
  // the left wing's tip: where its hand holds it
  const tipV = (() => {
    let best = -1, bx = -1;
    for (let v = 0; v < m.pos.length / 3; v++) if (m.pos[v * 3] > bx) (bx = m.pos[v * 3]), (best = v);
    return best;
  })();
  const sm = F.skinMeshes[0];
  const at = () => {
    F.root.updateMatrixWorld(true);
    sm.skeleton.update();
    return sm.applyBoneTransform(tipV, new THREE.Vector3().fromBufferAttribute(sm.geometry.getAttribute('position'), tipV));
  };
  const rest = at().clone();
  poseJoints(F, { shoulderL: -1.35 });
  const out = at().clone();
  assert.ok(out.x > rest.x + 0.02, `spread: its wing swept out (${rest.x.toFixed(3)} → ${out.x.toFixed(3)})`);
  poseJoints(F, { shoulderL: -1.35, armL: 0.7 });
  assert.ok(at().y > out.y + 0.015, 'flapped up');
  poseJoints(F, { armL: 5 });
  assert.ok(Math.abs(F.b.armL.quaternion.z - Math.sin(0.9 / 2)) < 1e-6, 'held at its limit');
  poseRigged(F, 'flap', 0.3);
  assert.ok(F.b.armL.quaternion.z < 0, 'the downstroke at half its beat');
  // the right wing untouched by the left's bones
  poseJoints(F, {});
  let moved = 0;
  const P0 = [];
  for (let v = 0; v < m.pos.length / 3; v++) if (m.pos[v * 3] < -0.02) P0.push([v, sm.applyBoneTransform(v, new THREE.Vector3(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]))]);
  poseJoints(F, { shoulderL: -1.35, armL: 0.7 });
  sm.skeleton.update();
  for (const [v, p] of P0) if (sm.applyBoneTransform(v, new THREE.Vector3(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2])).distanceTo(p) > 1e-4) moved++;
  assert.equal(moved, 0, 'its right side still');
});

test('the Rig’s Skeleton & IK paints the weights (a brush on the stage) and saves them into the rig file', async () => {
  installFakeDom();
  const { mountRigWorkbenchPanel } = await import('../src/rig/rigWorkbenchPanel.js');
  const storage = memStorage();
  // (the stage's brush, as rig/weightPaint.js has it, over a bar)
  const pos = bar();
  const skin = autoWeights(pos, boneSegments(two()));
  const opt = { bone: 0, mode: 'add', radius: 0.1, strength: 0.5, falloff: 'smooth' };
  let painting = false;
  const W = {
    ready: true,
    get painting() {
      return painting;
    },
    get options() {
      return { ...opt };
    },
    bones: () => ['a', 'b'],
    set: (o) => Object.assign(opt, o),
    paint: (on) => (painting = on),
    dab: (q) => paintWeights(skin, pos, { ...opt, ...q, radius: opt.radius * 2 }),
    normalizeAll: () => normalizeSkin(skin),
    byNearness: () => true,
    encode: () => encodeWeights(skin, ['a', 'b'], { pos }),
    summary: () => ({ bones: weightSummary(skin, ['a', 'b']), fromFile: 0, vertices: skin.n }),
  };
  const P = mountRigWorkbenchPanel({ storage, itemId: 'creatures/animals/bat', weights: () => W });
  P.show('skeleton', 'creatures/animals/bat');
  assert.equal(P.skeleton().bones.length, 11, 'its file’s own skeleton');
  P.render();
  const find = (n, k, v) => (n.getAttribute?.(k) === v ? n : [...(n.children ?? [])].reduce((a, c) => a ?? find(c, k, v), null));
  assert.ok(find(P.panel, 'data-id', 'wbWeights'), 'the brush’s row');
  P.setWeights({ paint: true, bone: 1, mode: 'add', strength: 0.8 });
  assert.equal(painting, true);
  assert.equal(opt.bone, 1);
  assert.ok(W.dab({ center: [0.5, 0, 0] }) > 0);
  const f = await P.keepWeights({ download: false });
  assert.equal(f.rigs.bat.weights.count, 63);
  assert.ok(keptRigFile('bat', storage).rigs.bat.weights.data, 'kept in this browser with the file');
  assert.equal(P.curRig().weights.bones[1], 'b');
});
