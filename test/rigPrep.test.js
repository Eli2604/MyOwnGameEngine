// FEAT-181 (PLAN3 GS `p0Objects`): a model split into parts to prepare it for rigging, in the Objects editor;
// the acceptance test: the palm tree (photo → TRELLIS, in the project library), the tank and the ship from the
// movie, each taken through the editor from an object to a rigged item (a rig file, GR's format, its skeleton
// edited) to a group.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installFakeDom } from './fakeDom.js';

const doc = installFakeDom();
// (GLTFLoader reads a texture through self.URL: the frigate's flags are maps of her .glb)
globalThis.self ??= globalThis;
// (and decodes it as an ImageBitmap: its size only, no pixels wanted in node)
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1, close() {} });
// (the browser's storage: the kept rig files and the groups' library)
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
if (!globalThis.localStorage) globalThis.localStorage = mem();
if (globalThis.window && !globalThis.window.localStorage) globalThis.window.localStorage = globalThis.localStorage;

const { ModelStore } = await import('../src/objects/modelStore.js');
const { restoreFromProject } = await import('../src/objects/projectLibrary.js');
const { loadDesign, saveDesign } = await import('../src/objects/library.js');
const { piecesOf } = await import('../src/objects/pieces.js');
const { useOfPart, roleOfName, PART_USE_KEYS } = await import('../src/objects/partPhysics.js');
const RP = await import('../src/objects/rigPrep.js');
const { updateBone, addBone, setIK, removeBone, skeletonFromJoints, normalizeSkeleton, bonePlaces } = await import('../src/rig/rigSkeleton.js');
const { readRigFile, rigFileText, keptRigFile, rigFile, rigsOfObject, withRigEdits, compileJoints, jointsPose, forgetRigFile, BUILTIN_RIG_FILES } = await import('../src/rig/rigFiles.js');
const { normalizeGroup, memberList, groupVehicles, placeMembers, loadGroups, GROUP_KINDS } = await import('../src/ai/groups.js');
const { mountObjectsPanel } = await import('../src/objects/panel.js');
const { primitive, mergeMeshes, transformMesh } = await import('../src/objects/design.js');

const LIB = new URL('../public/library/objects/', import.meta.url);
/** The project's library read from disk, as the page fetches it. */
const diskFetch = async (url) => {
  const p = new URL(String(url).replace(/^library\/objects\//, ''), LIB);
  if (!fs.existsSync(p)) return { ok: false, status: 404 };
  const b = fs.readFileSync(p);
  return { ok: true, status: 200, json: async () => JSON.parse(b.toString()), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), text: async () => b.toString() };
};
/** The TRELLIS palm's mesh: its .glb's geometry (its WebP texture is not decoded in node: the editor's mesh without it). */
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
  const idx = acc(p.indices, Uint32Array);
  return { pos: acc(p.attributes.POSITION, Float32Array), idx, reg: new Uint8Array(idx.length / 3), regions: [{ name: 'mesh_0', color: '#ffffff', material: 'wood' }], col: null, uv: null, texture: null };
}
const bone = (S, n) => S.bones.find((b) => b.name === n);
/** A button of the panel clicked, and its list drawn again (drawList is async). */
const click = async (root, id) => {
  const b = root.querySelector(`[data-id="${id}"]`);
  assert.ok(b, `the button ${id}`);
  b.click();
  await new Promise((r) => setTimeout(r, 30));
};

test('what each part is for its rig: from its name, role and tags; set on the piece', () => {
  assert.deepEqual(PART_USE_KEYS, ['rigid', 'pivot', 'cloth', 'line', 'bend', 'flutter', 'hang', 'garment', 'gear']);
  const u = (name, extra = {}) => useOfPart({ name: `object / ${name}`, ...extra });
  // (a): a boat's sails cloth, its cords lines, its cannons on pivots
  assert.equal(u('Fore sails'), 'cloth');
  assert.equal(u('Shrouds'), 'line');
  assert.equal(u('Guns'), 'pivot');
  assert.equal(u('Gun carriages'), 'rigid', 'a gun’s carriage stays with the deck');
  assert.equal(u('Rudder and tiller'), 'pivot');
  assert.equal(u('Masts and bowsprit'), 'bend');
  // (b): a tree's trunk, leaves, fruit
  assert.equal(u('Trunk'), 'bend');
  assert.equal(u('Palm fronds'), 'flutter');
  assert.equal(u('Coconuts'), 'hang');
  // (c): a pirate's clothing and gear
  assert.equal(u('Coat', { tags: ['garment'] }), 'garment');
  assert.equal(u('Cutlass', { tags: ['gear'] }), 'gear');
  // (d): a car's wheels and chassis
  assert.equal(u('Wheel FL'), 'pivot');
  assert.equal(u('Chassis'), 'rigid');
  assert.equal(roleOfName('Chassis'), 'chassis');
  assert.equal(u('Tracks', { phys: { role: 'wheel' } }), 'rigid', 'a track goes with the hull');
  // its own wins
  assert.equal(u('Trunk', { rig: { use: 'rigid' } }), 'rigid');
});

test('separating: a piece into its connected parts; a merged plant by its shape', () => {
  // a car of one region: a chassis box and four wheels, separated into five parts
  let m = primitive('box', { size: 1 });
  for (const [x, z] of [[-0.4, -0.6], [0.4, -0.6], [-0.4, 0.6], [0.4, 0.6]]) {
    const w = primitive('cylinder', { size: 0.3 });
    transformMesh(w, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, -0.5, z, 1]);
    m = mergeMeshes(m, w);
  }
  m.reg.fill(0);
  m.regions = [{ name: 'Car', color: '#888888', material: 'steel' }];
  const one = piecesOf({ name: 'Car' }, m);
  const r = RP.separatePiece(m, one, 0);
  assert.equal(r.made.length, 5, r.made.join(', '));
  assert.equal(r.pieces.length, 5);
  assert.ok(r.pieces.every((p) => p.faces.length), 'each its faces');
  // the TRELLIS palm: one merged mesh, its trunk and its fronds
  const P = palmMesh();
  const t0 = Date.now();
  const S = RP.separatePlant(P, { fronds: 6 });
  const ms = Date.now() - t0;
  assert.equal(S.pieces[0].name, 'Trunk');
  assert.equal(S.pieces.length, 7, S.pieces.map((p) => p.name).join(', '));
  const trunk = S.pieces[0].faces.length, nt = P.idx.length / 3;
  assert.ok(trunk > 1000 && trunk < nt * 0.1, `the trunk a thin share (${trunk} of ${nt})`);
  assert.equal(S.pieces.reduce((s, p) => s + p.faces.length, 0), nt, 'every face in one piece');
  const h = S.crown[1] - S.trunk.base[1];
  assert.ok(h > 0.3 && h < 0.7, `the crown at ${h.toFixed(2)} m up a ${(0.93).toFixed(2)} m palm`);
  assert.ok(ms < 3000, `${ms} ms`);
});

test('FEAT-181 acceptance: the palm (photo → TRELLIS), through the Objects editor to a rig file and a group', async () => {
  const S = new ModelStore();
  const E = await saveDesign(S, palmMesh(), { name: 'Palm tree', source: 'photo' });
  const box = doc.createElement('div');
  doc.body.append(box);
  const files = [];
  const Pn = mountObjectsPanel(box, { store: S, objectId: E.id, download: (name, data) => files.push({ name, data }) });
  await Pn.ready;
  const list = Pn.el.list;
  // separated by its shape (the editor's button), each part said what it is
  await click(list, 'objPlantSplit');
  const pieces = piecesOf(Pn.doc().entry, Pn.doc().mesh);
  assert.deepEqual(pieces.map((p) => p.name), ['Trunk', 'Frond 1', 'Frond 2', 'Frond 3', 'Frond 4', 'Frond 5', 'Frond 6']);
  assert.equal(useOfPart(pieces[0]), 'bend');
  assert.ok(pieces.slice(1).every((p) => useOfPart(p) === 'flutter'));
  const uses = list.querySelectorAll('[data-id="objPieceUse"]');
  assert.equal(uses.length, 7, 'a use for each piece');
  // a rig prepared, its file saved (kept in this browser; WP-SAVEUNIFORM: not downloaded by itself, ⇩ Export hands it over)
  await click(list, 'objRigPrep');
  const prep = Pn.doc().rigPrep;
  const trunk = prep.parts.find((p) => p.name === 'Trunk');
  assert.equal(trunk.bones.length, 4, 'the trunk a chain of four');
  assert.equal(prep.skeleton.ik.length, 1, 'an IK chain up it');
  for (const f of prep.parts.filter((p) => p.use === 'flutter')) assert.equal(bone(prep.skeleton, f.bone).parent, trunk.bones.at(-1), `${f.name} hangs from the trunk’s top`);
  const nFiles = files.length;
  await click(list, 'objRigSave');
  assert.equal(files.length, nFiles, 'no automatic download');
  await click(list, 'objRigExport');
  assert.equal(files.at(-1).name, 'palm-tree.rig.json');
  const file = readRigFile(files.at(-1).data);
  assert.deepEqual(keptRigFile('palm-tree'), file, 'kept in this browser');
  const rig = Object.values(file.rigs)[0];
  assert.equal(rig.object, E.id);
  assert.ok(rig.animations.some((a) => a.clip === 'sway'));
  // the skeleton edited (the Rig's Skeleton & IK: rig/rigSkeleton.js), back into the file as its joints
  let sk = updateBone(rig.skeleton, 'frond1', { min: -0.5, max: 0.5, label: 'Frond over the path' });
  sk = addBone(sk, { name: 'coconuts', parent: 'trunk_3', pivot: bone(sk, 'trunk_3').pivot, axis: 'x', min: -0.4, max: 0.4, drive: 'pose.coconuts' });
  sk = setIK(sk, { id: 'ik-frond1', end: 'frond1' });
  const edited = RP.rigFileOfObject({ ...prep, object: E.id, skeleton: sk });
  const back = readRigFile(rigFileText(edited));
  const R = Object.values(back.rigs)[0];
  assert.equal(R.joints.frond1.min, -0.5);
  assert.equal(R.joints.coconuts.parent, 'trunk_3');
  assert.ok(R.skeleton.ik.some((c) => c.end === 'frond1' && c.chain.includes('trunk_3')));
  assert.equal(skeletonFromJoints(R.joints).bones.length, sk.bones.length, 'its joints read back as the skeleton');
  // (the drivers compile its joints and pose them from the item's pose: rig/rigFiles.js)
  const nodes = Object.fromEntries(Object.keys(R.joints).map((n) => [n, { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } }]));
  const J = compileJoints(R.joints, nodes);
  assert.equal(J.length, Object.keys(R.joints).length - 1, 'every bone but the root driven');
  jointsPose(J, { pose: { frond1: 0.3, trunk_1: 2 } });
  assert.equal(nodes.frond1.rotation[R.joints.frond1.axis], 0.3);
  assert.equal(nodes.trunk_1.rotation[R.joints.trunk_1.axis], 0.35, 'held at its limit');
  // into a group
  await click(list, 'objRigGroup');
  const g = loadGroups().find((q) => q.name === 'Palm tree group');
  assert.ok(g, 'in the groups’ library');
  assert.equal(g.kind, 'objects');
  assert.equal(g.members[0].object, E.id);
  assert.equal(g.members[0].rig, `palm-tree#${Object.keys(file.rigs)[0]}`);
  const kids = groupVehicles(g);
  assert.equal(kids.length, 3);
  assert.ok(kids.every((k) => k.type === 'imported' && k.params.id === E.id && k.params.rig === g.members[0].rig));
  assert.ok(new Set(kids.map((k) => `${k.x},${k.z}`)).size === 3, 'in a line, apart');
});

/** A library object through the editor's steps (as the panel does them): its pieces, separated, prepared, its file, its group. */
async function throughTheEditor(id, separate = []) {
  const S = new ModelStore();
  await restoreFromProject(S, id, { fetch: diskFetch, base: 'library/objects/' });
  const D = await loadDesign(S, id);
  let pieces = piecesOf(D.entry, D.mesh);
  const made = {};
  for (const n of separate) {
    const r = RP.separatePiece(D.mesh, pieces, n);
    made[n] = r.made.length;
    pieces = r.pieces;
  }
  const prep = RP.prepareRig(D.entry, D.mesh, pieces);
  const lines = RP.standingRigging(prep);
  const file = readRigFile(rigFileText(RP.rigFileOfObject(prep)));
  const rid = Object.keys(file.rigs)[0];
  const group = RP.groupOfRig(prep, { file: id, rig: rid, count: 2 });
  return { D, pieces, made, prep, lines, file, rig: file.rigs[rid], group };
}

test('FEAT-181 acceptance: the tank from the movie, its turret and gun on pivots, to a rig file and a platoon', async () => {
  const T = await throughTheEditor('vehicles/military/tank');
  const S = T.rig.skeleton;
  const turret = bone(S, 'turret'), gun = bone(S, 'gun');
  assert.ok(turret && gun, S.bones.map((b) => b.name).join(', '));
  assert.equal(turret.axis, 'y', 'the turret traverses');
  assert.equal(gun.parent, 'turret', 'the gun on the turret');
  // (as its hand-made rig file has them: rig/tankMesh.js's tank.rig.json)
  const hand = BUILTIN_RIG_FILES.tank.rigs.tank.joints;
  assert.equal(gun.axis, hand.gun.axis, 'the gun elevates about the same axis as the hand-made rig’s');
  assert.equal(hand.gun.parent, 'turret');
  // (its pivot in its parent's frame, WP-C: from the turret's, as the hand-made rig's joints are)
  assert.ok(gun.pivot[1] > 0, 'its trunnions above the turret ring');
  assert.ok(bonePlaces(S).gun[1] > bonePlaces(S).turret[1], 'in the object too');
  assert.deepEqual(T.rig.joints.gun.pivot, gun.pivot, 'its joints the skeleton’s, in the same frame');
  assert.ok(T.prep.parts.find((p) => p.name === 'Tracks').use === 'rigid' && T.prep.parts.find((p) => p.name === 'Armour').bone === 'body');
  assert.equal(T.rig.joints.gun.parent, 'turret');
  assert.ok(T.rig.animations.some((a) => a.clip === 'traverse') && T.rig.animations.some((a) => a.clip === 'elevate'));
  assert.equal(T.lines.length, 0, 'no masts: no rigging');
  // the platoon
  assert.equal(memberList(T.group).length, 2);
  assert.equal(groupVehicles(T.group)[0].params.id, 'vehicles/military/tank');
});

test('FEAT-181 acceptance: the ship from the movie — her guns each on a pivot, her sails cloth, her cords lines — to a rig file and a squadron', async () => {
  const F = await throughTheEditor('ships/ships/frigate', ['Guns', 'Masts and bowsprit', 'Fore yards', 'Main yards', 'Mizzen yards', 'Fore sails', 'Main sails', 'Staysails and jibs']);
  assert.ok(F.made.Guns >= 30, `her guns separated (${F.made.Guns})`);
  assert.ok(F.made['Masts and bowsprit'] >= 3, `her masts (${F.made['Masts and bowsprit']})`);
  const P = F.prep.parts;
  const guns = P.filter((p) => p.pivot === 'gun');
  assert.equal(guns.length, F.made.Guns, 'each gun its own pivot');
  for (const g of guns) {
    const b = bone(F.rig.skeleton, g.bone);
    assert.ok(b.min < 0 && b.max > 0 && b.axis !== 'y', `${g.name} elevates (${b.axis})`);
  }
  const sails = P.filter((p) => p.use === 'cloth');
  assert.ok(sails.length >= 8, `her sails cloth (${sails.length})`);
  for (const s of sails.filter((p) => /sail \d/i.test(p.name))) assert.ok(/yard|mast/i.test(s.pinTo), `${s.name} pinned to ${s.pinTo}`);
  const flags = P.filter((p) => /ensign|pennant/i.test(p.name));
  assert.ok(flags.every((p) => p.use === 'cloth'), 'her flags cloth');
  const rudder = P.find((p) => p.pivot === 'rudder');
  assert.equal(bone(F.rig.skeleton, rudder.bone).axis, 'y');
  // her cords: the shrouds and stays as lines, each end tied to a bone
  assert.ok(F.lines.length >= 9, `${F.lines.length} lines`);
  assert.equal(F.lines.filter((l) => /shroud/.test(l.name)).length, (F.lines.length / 3) * 2, 'two shrouds and a stay a mast');
  for (const l of F.lines) for (const e of l.ends) assert.ok(bone(F.rig.skeleton, e.bone), `${l.name}: tied to ${e.bone}`);
  assert.ok(F.rig.parts.filter((p) => p.use === 'line').length === F.lines.length, 'in the file');
  // the masts bend, an IK chain up each
  assert.ok(F.rig.skeleton.ik.length >= 3);
  // the rig file is GR's: its joints what the skeleton is; edited and laid over (withRigEdits)
  const rid = Object.keys(F.file.rigs)[0];
  const sk = updateBone(F.rig.skeleton, guns[0].bone, { max: 0.2 });
  const over = withRigEdits(F.file, { [rid]: { skeleton: sk } });
  assert.equal(bone(normalizeSkeleton(over.rigs[rid].skeleton), guns[0].bone).max, 0.2);
  const gone = removeBone(F.rig.skeleton, guns[0].bone);
  assert.equal(gone.bones.length, F.rig.skeleton.bones.length - 1);
  // a squadron
  const kids = groupVehicles(F.group);
  assert.equal(kids.length, 2);
  assert.ok(Math.abs(kids[0].x - kids[1].x) + Math.abs(kids[0].z - kids[1].z) > 40, 'spaced by her length');
});

test('groups of rigged objects: the kind, members kept, placed in formation', () => {
  assert.ok(GROUP_KINDS.objects);
  const g = normalizeGroup({ kind: 'objects', name: 'Grove', members: [{ object: 'imported/palm-tree', rig: 'palm-tree#palmTree', count: 5 }, { species: 'cow', count: 2 }] });
  assert.equal(g.members[0].object, 'imported/palm-tree');
  assert.equal(g.members[0].count, 5);
  const L = placeMembers(g);
  assert.equal(L.filter((m) => m.as === 'object').length, 5);
  assert.ok(L.filter((m) => m.as === 'object').every((m) => m.slot));
  assert.equal(groupVehicles(g).filter((k) => k.type === 'imported').length, 5);
});

test('the palm’s example rig file: the TRELLIS palm’s, bundled and found by its object', () => {
  forgetRigFile('palm-tree'); // (the copy the test above kept in this browser: the built-in again)
  const F = rigFile('palm-tree');
  assert.ok(F, 'public/examples/rigs/palm-tree.rig.json');
  const R = Object.values(F.rigs)[0];
  assert.equal(R.object, 'imported/palm-tree');
  assert.ok(rigsOfObject('imported/palm-tree').length >= 1);
  assert.ok(R.skeleton.bones.length >= 9 && R.joints.trunk_0);
  assert.ok(fs.existsSync(new URL('../public/examples/groups/palm-grove.group.json', import.meta.url)));
});
