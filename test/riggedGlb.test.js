// A rigged object of the library as a standard skinned .glb with its moves (objects/riggedGlb.js): its joints by bone,
// inverse bind matrices, weights summing to 1, an animation a move (built-in baked at 30 fps, a keyed one in its
// place, a new one), the engine's extras; read back by three.js's GLTFLoader and re-imported into 📦 Objects with
// its rig, parts and keyed moves as they were. And the Rig's human figure with its clips (operator/figureGlb.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { ModelStore, memoryBackend } = await import('../src/objects/modelStore.js');
const { saveDesign, loadDesign } = await import('../src/objects/library.js');
const { fitQuadruped, RIG_BONES, normalizeRig } = await import('../src/objects/rigFit.js');
const { writeRiggedGlb, riggedImport, rigJoints, RIGGED_FORMAT, ROOT_JOINT } = await import('../src/objects/riggedGlb.js');
const { readGlb, writeGlb } = await import('../src/objects/glb.js');
const { normalizeEntry } = await import('../src/objects/modelLibrary.js');
const BC = await import('../src/rig/beastClips.js');
const { buildFittedBeast } = await import('../src/render/fittedBeast.js');

/** A four-legged thing of boxes facing +x, off the origin (its frame not its bones'): a hide and its hooves. */
function beastMesh() {
  const pos = [], idx = [], reg = [];
  const box = (x0, x1, y0, y1, z0, z1, r, n = 4) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0, n, n, n);
    g.translate((x0 + x1) / 2 + 3, (y0 + y1) / 2, (z0 + z1) / 2 - 2);
    const o = pos.length / 3;
    pos.push(...g.getAttribute('position').array);
    const I = g.index.array;
    for (let k = 0; k < I.length; k++) idx.push(I[k] + o);
    for (let t = 0; t < I.length / 3; t++) reg.push(r);
  };
  box(-1, 1, 1, 1.6, -0.3, 0.3, 0, 6);
  for (const x of [-0.7, 0.7]) for (const z of [-0.2, 0.2]) box(x - 0.08, x + 0.08, 0.12, 1.05, z - 0.08, z + 0.08, 0), box(x - 0.09, x + 0.09, 0, 0.12, z - 0.09, z + 0.09, 1, 2);
  box(0.95, 1.35, 1.3, 1.95, -0.1, 0.1, 0);
  box(1.3, 1.8, 1.9, 2.15, -0.12, 0.12, 0);
  box(-1.25, -0.98, 0.9, 1.5, -0.03, 0.03, 0, 3);
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), regions: [{ name: 'Hide', color: '#a08050', material: 'skin' }, { name: 'Hooves', color: '#202020', material: 'bone', phys: { role: 'rigid' } }] };
}

/** A rigged designed object in a store (its rig fitted to it where the world places it). */
async function riggedObject() {
  const store = new ModelStore(memoryBackend());
  const E0 = await saveDesign(store, beastMesh(), { name: 'Camel' });
  const D = await loadDesign(store, E0.id);
  // (where the world places it: its base's centre at the origin)
  const p = D.mesh.pos, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < p.length; k += 3) for (let a = 0; a < 3; a++) (mn[a] = Math.min(mn[a], p[k + a])), (mx[a] = Math.max(mx[a], p[k + a]));
  const placed = p.map((v, k) => v - (k % 3 === 1 ? mn[1] : (mn[k % 3] + mx[k % 3]) / 2));
  const rig = fitQuadruped(placed, { height: 2.2, like: 'horse' });
  const E = await store.save(normalizeEntry({ ...D.entry, rig, kind: 'creature', wind: { leaves: 'height', strength: 1, leafFrom: 0.5 }, parts: D.entry.parts.map((q, k) => (k === 0 ? { ...q, wind: 'trunk' } : q)) }));
  return { store, E, mesh: D.mesh, placed };
}

const parse = (glb) => new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');

test('a rigged object as a skinned .glb: its joints by bone, their inverse binds, weights summing to 1, its moves, its extras', async () => {
  const { E, mesh } = await riggedObject();
  // a move of its own by keys (a rear held up) and its walk keyed in place of the built-in
  const key = 'entry:' + E.id;
  const up = [Math.sin(-0.3), 0, 0, Math.cos(-0.3)];
  BC.saveClip(key, { id: 'bow', label: 'Bow', len: 1, loop: false, keys: [{ t: 0, q: {} }, { t: 0.5, q: { neck: up, head: up }, body: [0, -0.1, 0], lift: 0.05 }, { t: 1, q: {} }] });
  BC.saveClip(key, { id: 'walk', label: 'Walk (mine)', len: 1.2, keys: [{ t: 0, q: { LF0: up } }, { t: 0.6, q: { RF0: up } }] });
  const out = await writeRiggedGlb(E, mesh);
  assert.deepEqual(out.joints, [...RIG_BONES, ROOT_JOINT]);
  const { json, bin } = readGlb(out.glb);
  assert.equal(json.asset.version, '2.0');
  // the skin: every joint a node named by its bone, the root joint holding them, its inverse bind matrices
  const S = json.skins[0];
  assert.equal(S.joints.length, RIG_BONES.length + 1);
  assert.deepEqual(S.joints.map((n) => json.nodes[n].name), [...RIG_BONES, ROOT_JOINT]);
  assert.equal(json.nodes[S.skeleton].name, ROOT_JOINT);
  assert.equal(json.nodes[0].skin, 0, 'the mesh node skinned');
  const acc = (i) => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView];
    const C = { 5126: Float32Array, 5123: Uint16Array }[a.componentType];
    const per = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    return new C(bin.buffer.slice(bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + a.count * per * C.BYTES_PER_ELEMENT));
  };
  const ibm = acc(S.inverseBindMatrices);
  const file = normalizeRig(json.scenes[0].extras.fireSim.rig);
  RIG_BONES.forEach((b, k) => {
    for (let a = 0; a < 3; a++) assert.ok(Math.abs(ibm[k * 16 + 12 + a] + file.bones[b][a]) < 1e-5, `${b}: its inverse bind at its rest`);
  });
  // the joints' rest: each one's translation from its parent adds up to where the rig has it
  const J = rigJoints(file);
  for (const [k, j] of J.entries()) if (j.name !== ROOT_JOINT) assert.ok(json.nodes[S.joints[k]].translation.every((v, a) => Math.abs(v - j.translation[a]) < 1e-6));
  // its weights: four a vertex, summing to 1, on joints there are
  const prim = json.meshes[0].primitives[0];
  const W = acc(prim.attributes.WEIGHTS_0), JI = acc(prim.attributes.JOINTS_0);
  assert.equal(W.length / 4, json.accessors[prim.attributes.POSITION].count);
  for (let k = 0; k < W.length; k += 4) {
    assert.ok(Math.abs(W[k] + W[k + 1] + W[k + 2] + W[k + 3] - 1) < 1e-5, 'weights sum to 1');
    for (let j = 0; j < 4; j++) assert.ok(JI[k + j] < S.joints.length);
  }
  // in its bones' frame: its head (+x in its own) along +z
  const P = acc(prim.attributes.POSITION);
  let zMax = -Infinity, xSpan = [Infinity, -Infinity];
  for (let k = 0; k < P.length; k += 3) (zMax = Math.max(zMax, P[k + 2])), (xSpan[0] = Math.min(xSpan[0], P[k])), (xSpan[1] = Math.max(xSpan[1], P[k]));
  assert.ok(zMax > 1.5 && xSpan[1] - xSpan[0] < 1.2, `turned to its bones' frame (z to ${zMax.toFixed(2)}, ${(xSpan[1] - xSpan[0]).toFixed(2)} wide)`);
  // the materials as the plain export writes them, the sim material and the part's physics in extras
  assert.deepEqual(json.materials.map((m) => m.extras.simMaterial), ['skin', 'bone']);
  assert.equal(json.materials[1].extras.phys.role, 'rigid');
  assert.equal(json.materials[0].extras.wind, 'trunk');
  // its moves: the built-in ones baked (walk: the keyed one in its place), and its own
  const names = json.animations.map((a) => a.name);
  for (const id of ['stand', 'walk', 'trot', 'canter', 'run', 'graze', 'lie', 'jump', 'rear', 'dead', 'bow']) assert.ok(names.includes(id), `${id} among ${names.join(', ')}`);
  const anim = (id) => json.animations.find((a) => a.name === id);
  assert.equal(anim('walk').extras.fireSim.keyed, true);
  assert.equal(anim('trot').extras.fireSim.keyed, false);
  const dur = (id) => json.accessors[anim(id).samplers[0].input].max[0];
  assert.ok(Math.abs(dur('walk') - 1.2) < 1e-4 && Math.abs(dur('bow') - 1) < 1e-4 && Math.abs(dur('jump') - 1.6) < 1e-4 && Math.abs(dur('rear') - 3) < 1e-4, 'each its own length');
  assert.ok(dur('trot') > 0.2 && dur('trot') < 3, `a trot over one stride (${dur('trot').toFixed(2)} s)`);
  assert.equal(json.accessors[anim('rear').samplers[0].input].count, 91, '30 frames a second, its end too');
  const paths = (id) => anim(id).channels.map((c) => `${json.nodes[c.target.node].name}.${c.target.path}`);
  assert.ok(paths('trot').includes('LF1.rotation') && paths('trot').includes('tail0.rotation'), 'its legs and tail turn in a trot');
  assert.ok(paths('bow').includes('neck.rotation') && paths('bow').includes('body.translation') && paths('bow').includes('root.translation'), 'its own move: the neck, the body moved, the root lifted');
  assert.ok(paths('dead').includes('root.rotation'), 'down: laid on its side by the root');
  for (const a of json.animations) for (const c of a.channels.filter((q) => q.target.path === 'rotation')) {
    const q = acc(a.samplers[c.sampler].output);
    for (let k = 0; k < q.length; k += 4) assert.ok(Math.abs(Math.hypot(q[k], q[k + 1], q[k + 2], q[k + 3]) - 1) < 1e-4, 'unit quaternions');
  }
  // the extras: the rig in the file's frame, where it came from, its parts, its keyed clips
  const X = json.scenes[0].extras.fireSim;
  assert.equal(X.format, RIGGED_FORMAT);
  assert.equal(X.rig.yaw, 0);
  assert.equal(X.from.forward, E.rig.forward);
  assert.deepEqual(Object.keys(X.clips).sort(), ['bow', 'walk']);
  assert.deepEqual(X.wind, E.wind);
  assert.equal(X.kind, 'creature');
});

test('read by three.js: a skinned mesh on its skeleton, its clips; a pose of the file the figure’s pose in the world', async () => {
  const { E, mesh } = await riggedObject();
  const out = await writeRiggedGlb(E, mesh, { moves: ['walk', 'graze'], keyed: {} });
  const gltf = await parse(out.glb);
  let sm = null;
  gltf.scene.traverse((o) => o.isSkinnedMesh && (sm ??= o));
  assert.ok(sm, 'a SkinnedMesh');
  assert.equal(sm.skeleton.bones.length, RIG_BONES.length + 1);
  assert.deepEqual(gltf.animations.map((a) => a.name), ['walk', 'graze']);
  // the walk at a third of its stride: the file's left fore hoof where the engine's figure has it
  const F = buildFittedBeast(E, 'horse', 1, { seed: 0 }, { skin: false });
  const [walk] = await (await import('../src/objects/riggedGlb.js')).builtInMoves(E, { ids: ['walk'] });
  const t = walk.len / 3;
  BC.applyPose(F, BC.sampleClip(walk, t), F.root);
  F.root.updateMatrixWorld(true);
  const mixer = new THREE.AnimationMixer(gltf.scene);
  mixer.clipAction(gltf.animations[0]).play();
  mixer.setTime(t);
  gltf.scene.updateMatrixWorld(true);
  for (const b of ['LF3', 'RH3', 'head', 'tail3']) {
    const a = gltf.scene.getObjectByName(b).getWorldPosition(new THREE.Vector3());
    const w = F.b[b].getWorldPosition(new THREE.Vector3());
    assert.ok(a.distanceTo(w) < 0.02, `${b}: ${a.toArray().map((v) => v.toFixed(3))} as the figure's ${w.toArray().map((v) => v.toFixed(3))}`);
  }
  // a vertex skinned at rest stays where it is (the binds are the rest)
  mixer.stopAllAction();
  for (const b of sm.skeleton.bones) b.quaternion.identity();
  gltf.scene.updateMatrixWorld(true);
  sm.skeleton.update();
  const v = new THREE.Vector3(), r = new THREE.Vector3();
  for (const k of [0, 50, 500]) {
    r.fromBufferAttribute(sm.geometry.getAttribute('position'), k);
    sm.getVertexPosition(k, v);
    assert.ok(v.distanceTo(r) < 1e-4, 'at rest: as it is');
  }
});

test('imported back into 📦 Objects: its rig, parts, wind and kind as they were, its moves by keys kept for it', async () => {
  const { E, mesh } = await riggedObject();
  BC.saveClip('entry:' + E.id, { id: 'nod', label: 'Nod', len: 0.8, keys: [{ t: 0, q: {} }, { t: 0.4, q: { head: [0.2, 0, 0, 0.98] } }] });
  const out = await writeRiggedGlb(E, mesh, { moves: ['stand'] });
  assert.ok(riggedImport(out.glb), 'ours');
  assert.equal(riggedImport(writeGlb(mesh)), null, 'a plain .glb is not');
  const store2 = new ModelStore(memoryBackend());
  const [{ entry: R, root }] = await store2.importFiles([{ name: 'Camel.glb', data: out.glb }]);
  assert.notEqual(R.id, E.id);
  assert.equal(R.name, 'Camel');
  // the rig: the same bones, in the file's frame (no turn, no scale), it fits the mesh as kept
  assert.ok(R.rig, 'rigged');
  assert.equal(R.rig.yaw, 0);
  assert.equal(R.rig.scale, 1);
  assert.equal(R.rig.like, 'horse');
  const file = riggedImport(out.glb).fields.rig;
  for (const b of RIG_BONES) assert.deepEqual(R.rig.bones[b], file.bones[b]);
  assert.deepEqual(R.transform, { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' });
  assert.equal(R.kind, 'creature');
  assert.deepEqual(R.wind, E.wind);
  assert.deepEqual(R.parts.map((p) => p.material), ['skin', 'bone']);
  assert.equal(R.parts[1].phys.role, 'rigid');
  assert.equal(R.parts[0].wind, 'trunk');
  // a plain mesh to place (no skeleton to go stale); the shape from it
  let skinned = 0;
  root.traverse((o) => o.isSkinnedMesh && skinned++);
  assert.equal(skinned, 0);
  assert.ok(R.shape?.n?.every((v) => v > 0), 'its shape in cells');
  // its keyed move kept for it under its new id
  assert.ok(BC.clipFor('entry:' + R.id, 'nod'), 'its own move again');
  // and exported again from it: the same rig, the same moves
  const D2 = await loadDesign(store2, R.id);
  const out2 = await writeRiggedGlb(R, D2.mesh, { moves: ['stand'] });
  const X2 = readGlb(out2.glb).json.scenes[0].extras.fireSim;
  for (const b of RIG_BONES) assert.ok(X2.rig.bones[b].every((v, a) => Math.abs(v - file.bones[b][a]) < 1e-6), `${b} where it was`);
  assert.deepEqual(X2.moves.map((m) => m.id), ['stand', 'nod']);
});

test('an object not rigged: refused with what to do', async () => {
  await assert.rejects(writeRiggedGlb({ name: 'Crate', parts: [] }, { pos: new Float32Array(9), idx: new Uint32Array(3), reg: new Uint8Array(1), regions: [{}] }), /not rigged/);
});

test('the Rig’s human figure as a .glb: his skin on his bones, his clips sampled as he plays them', async () => {
  // (the exporter reads its blobs with FileReader: a browser's; here one over Blob.arrayBuffer)
  globalThis.FileReader ??= class {
    readAsArrayBuffer(b) {
      b.arrayBuffer().then((r) => ((this.result = r), this.onloadend?.({ target: this })));
    }
    readAsDataURL(b) {
      b.arrayBuffer().then((r) => ((this.result = `data:${b.type || 'application/octet-stream'};base64,${Buffer.from(r).toString('base64')}`), this.onloadend?.({ target: this })));
    }
  };
  const { operatorClips, OperatorFigure, solve, pose0, weaponKit, BONES } = await import('../src/operator/rig.js');
  const { writeFigureGlb } = await import('../src/operator/figureGlb.js');
  // (his body a box on his hips and one on his left foot, skinned as his assets are)
  const geo = (bone = 1) => {
    const g = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    const n = g.getAttribute('position').count;
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4).map((_, k) => (k % 4 ? 0 : bone)), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).map((_, k) => (k % 4 ? 0 : 1)), 4));
    return g;
  };
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo(), geo(BONES.findIndex((b) => b[0] === 'footL'))], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  const fig = new OperatorFigure(A, { zones: false, loadout: 'rifle' });
  fig.group.position.set(4, 0, -2);
  fig.play('idle', { fade: 0 });
  fig.update(0);
  const out = await writeFigureGlb(fig, { names: ['idle', 'walk', 'run', 'nope'] });
  assert.deepEqual(fig.group.position.toArray(), [4, 0, -2], 'his place on the stage kept');
  assert.equal(fig.shown, 'idle', 'his clip on the stage as it was');
  assert.deepEqual(out.clips.map((c) => c.name), ['idle', 'walk', 'run'], 'a clip he has not: left out');
  const { json } = readGlb(out.glb);
  const S = json.skins[0];
  assert.equal(S.joints.length, BONES.length);
  assert.deepEqual(S.joints.map((n) => json.nodes[n].name), BONES.map((b) => b[0]));
  assert.ok(json.accessors[S.inverseBindMatrices].count === BONES.length);
  assert.equal(json.scenes[0].nodes.length, 1);
  assert.equal(json.nodes[json.scenes[0].nodes[0]].translation, undefined, 'at the origin');
  const walk = json.animations.find((a) => a.name === 'walk');
  const len = json.accessors[walk.samplers[0].input].max[0];
  assert.ok(Math.abs(len - A.clips.walk.duration) < 1e-3, `its own length (${len})`);
  const targets = new Set(walk.channels.map((c) => `${json.nodes[c.target.node].name}.${c.target.path}`));
  assert.ok(targets.has('thighL.rotation') && targets.has('hips.translation'), 'his legs turn, his hips move');
  // read by three.js: a skinned mesh on his skeleton, the walk moving his foot
  const gltf = await parse(out.glb);
  let sm = null;
  gltf.scene.traverse((o) => o.isSkinnedMesh && (sm ??= o));
  assert.equal(sm.skeleton.bones.length, BONES.length);
  const mixer = new THREE.AnimationMixer(gltf.scene);
  mixer.clipAction(gltf.animations.find((a) => a.name === 'walk')).play();
  const foot = gltf.scene.getObjectByName('footL');
  mixer.setTime(0);
  gltf.scene.updateMatrixWorld(true);
  const p0 = foot.getWorldPosition(new THREE.Vector3());
  mixer.setTime(len / 2);
  gltf.scene.updateMatrixWorld(true);
  assert.ok(foot.getWorldPosition(new THREE.Vector3()).distanceTo(p0) > 0.1, 'his foot steps');
});
