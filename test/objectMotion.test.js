// An object of the library that moves: rigged as a four-legged animal (objects/rigFit.js), swaying in the
// wind (objects/wind.js); both kept on its entry (objects/modelLibrary.js), a rigged one placed as an animal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { leafColour, windWeights, normalizeWind, windSummary } from '../src/objects/wind.js';
import { fitQuadruped, rigWeights, rigSummary, turnY, headOf, normalizeRig, RIG_BONES, RIG_PARENT } from '../src/objects/rigFit.js';
import { normalizeEntry } from '../src/objects/modelLibrary.js';
import { rigAnimalParams } from '../src/models/importedObject.js';
const MODELS_ANIMAL = (await import('../src/models/fileModel.js')).fileModel('animal');

test('the wind: leaves by colour (green), at the top, by part; the trunk bends by its height; one weight per place', () => {
  assert.ok(leafColour(60, 140, 40) > 0.9, 'leaf green');
  assert.ok(leafColour(150, 170, 60) > 0.5, 'yellow-green');
  assert.equal(leafColour(120, 80, 50), 0, 'bark brown');
  assert.equal(leafColour(128, 128, 128), 0, 'grey');
  assert.equal(normalizeWind({ leaves: 'none' }), null);
  assert.deepEqual(normalizeWind({ leaves: 'colour', strength: 9 }), { leaves: 'colour', strength: 3, leafFrom: 0.45 });
  // a palm: a trunk (0–4 m) and a crown (4–5 m); two vertices at one place (a uv seam), one green, one brown
  const pos = Float32Array.from([0, 0, 0, 0, 2, 0, 0, 4.5, 1, 0, 4.5, 1, 0, 5, 0]);
  const colours = [[110, 80, 50], [110, 80, 50], [60, 150, 40], [110, 80, 50], [60, 150, 40]];
  const W = windWeights(pos, { y0: 0, y1: 5, colour: (k) => colours[k] }, { leaves: 'colour' });
  assert.equal(W[0], 0, 'its foot does not bend');
  assert.ok(W[2] > 0 && W[2] < W[8], 'the trunk bends more higher up');
  assert.equal(W[1], 0, 'the trunk is not leaves');
  assert.equal(W[5], W[7], 'the same place: the same weight (the mesh does not tear)');
  assert.ok(W[5] > 0.3 && W[9] > 0.9, 'the crown is leaves');
  const H = windWeights(pos, { y0: 0, y1: 5 }, { leaves: 'height', strength: 2 });
  assert.equal(H[1], 0, 'its foot: no leaves');
  assert.ok(Math.abs(H[9] - 2) < 1e-6, 'its strength in it');
  const P = windWeights(pos, { y0: 0, y1: 5, part: (k) => (k < 2 ? 'trunk' : k === 4 ? 'leaves' : undefined) }, { leaves: 'parts' });
  assert.ok(P[2] > 0 && P[3] === 0, 'a trunk part bends, no leaves');
  assert.equal(P[4] + P[5], 0, 'an unmarked part stands still');
  assert.equal(P[9], 1, 'a leaves part flutters');
  assert.equal(windSummary(P).vertices, 5);
});

/** A four-legged thing facing +x: a body, four legs, a neck up to a head, a tail hanging. */
function beast() {
  const pts = [];
  const box = (x0, x1, y0, y1, z0, z1, n) => {
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) for (let k = 0; k <= n; k++) pts.push(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * j) / n, z0 + ((z1 - z0) * k) / n);
  };
  box(-1, 1, 1, 1.6, -0.3, 0.3, 10);
  for (const x of [-0.7, 0.7]) for (const z of [-0.2, 0.2]) box(x - 0.08, x + 0.08, 0, 1.05, z - 0.08, z + 0.08, 6);
  for (let t = 0; t <= 1; t += 0.05) box(1 + 0.4 * t - 0.1, 1 + 0.4 * t + 0.1, 1.3 + 0.7 * t - 0.1, 1.3 + 0.7 * t + 0.1, -0.1, 0.1, 2);
  box(1.3, 1.8, 1.9, 2.15, -0.12, 0.12, 6);
  for (let t = 0; t <= 1; t += 0.05) box(-1 - 0.2 * t - 0.03, -1 - 0.2 * t + 0.03, 1.5 - 0.6 * t - 0.03, 1.5 - 0.6 * t + 0.03, -0.03, 0.03, 1);
  return Float32Array.from(pts);
}

test('a skeleton fitted to a four-legged mesh: its head found, its feet in their quarters, its vertices with their bones', () => {
  const pos = beast();
  assert.equal(headOf(pos), '+x');
  const rig = fitQuadruped(pos, { height: 4.3 });
  assert.equal(rig.forward, '+x');
  assert.ok(Math.abs(rig.height - 4.3) < 1e-3, 'its size as asked');
  assert.ok(rig.scale > 1.9 && rig.scale < 2.1);
  assert.deepEqual(Object.keys(rig.bones), RIG_BONES, 'every bone render/beasts.js poses');
  const B = rig.bones;
  // (its bones' frame: x its left, z its head)
  assert.ok(B.LF3[0] > 0 && B.RF3[0] < 0 && B.LH3[0] > 0 && B.RH3[0] < 0, 'left and right');
  assert.ok(B.LF3[2] > B.body[2] && B.LH3[2] < B.body[2], 'fore and hind');
  assert.ok(B.LF3[1] < B.LF2[1] && B.LF2[1] < B.LF1[1] && B.LF1[1] < B.LF0[1], 'a leg from its top to its hoof');
  assert.ok(B.head[2] > B.neck[2] && B.head[1] > B.chest[1], 'its head ahead and up');
  assert.ok(B.tail3[1] < B.tail0[1] && B.tail0[2] < B.hips[2], 'its tail behind, hanging');
  for (const b of RIG_BONES) if (RIG_PARENT[b]) assert.ok(RIG_BONES.indexOf(RIG_PARENT[b]) < RIG_BONES.indexOf(b), `${b}: its parent before it`);
  // the vertices with their bones
  const P = turnY(pos, rig.yaw).map((v) => v * rig.scale);
  const w = rigWeights(P, rig);
  const n = P.length / 3;
  for (let k = 0; k < n; k++) {
    const s = w.weight[k * 4] + w.weight[k * 4 + 1] + w.weight[k * 4 + 2] + w.weight[k * 4 + 3];
    assert.ok(Math.abs(s - 1) < 1e-4, 'its weights sum to 1');
  }
  const near = (x, y, z) => {
    let best = 0, bd = Infinity;
    for (let k = 0; k < n; k++) {
      const d = (P[k * 3] - x) ** 2 + (P[k * 3 + 1] - y) ** 2 + (P[k * 3 + 2] - z) ** 2;
      if (d < bd) (bd = d), (best = k);
    }
    return RIG_BONES[w.index[best * 4]];
  };
  assert.match(near(B.LF3[0], 0.1, B.LF3[2]), /^LF[23]$/, 'a front left hoof: its leg');
  assert.match(near(B.RH3[0], 0.1, B.RH3[2]), /^RH[23]$/, 'a hind right hoof: its leg');
  assert.match(near(0, B.body[1] + 0.4, B.body[2]), /^(body|hips|chest)$/, 'the back: the body');
  assert.match(near(0, 4.2, B.head[2] + 0.3), /^(head|neck2)$/, 'the head');
  const share = rigSummary(w);
  assert.ok(share.legs > 0.1 && share.body > 0.2 && share.tail > 0, JSON.stringify(share));
});

test('kept on its entry: its rig and its wind (made whole); placed, a rigged one is an animal with it as its body', () => {
  const rig = fitQuadruped(beast());
  const E = normalizeEntry({ id: 'camel-1', name: 'Camel', rig: JSON.parse(JSON.stringify(rig)), wind: { leaves: 'height' }, parts: [{ name: 'crown', material: 'wood', wind: 'leaves' }, { name: 'x', wind: 'sideways' }] });
  assert.equal(E.rig.kind, 'quadruped');
  assert.deepEqual(E.rig.bones.LF3, rig.bones.LF3);
  assert.deepEqual(E.wind, { leaves: 'height', strength: 1, leafFrom: 0.45 });
  assert.equal(E.parts[0].wind, 'leaves');
  assert.equal(E.parts[1].wind, undefined, 'not a kind of wind');
  assert.equal(normalizeEntry({ id: 'a', rig: { kind: 'quadruped', bones: { body: [0, 0, 0] } } }).rig, undefined, 'a rig short of bones is dropped');
  assert.equal(normalizeRig(null), null);
  const p = rigAnimalParams(E);
  assert.deepEqual(p, { species: 'horse', body: 'camel-1', count: 1, range: 15, size: 1 });
  assert.equal(rigAnimalParams({ id: 'x' }), null);
  // the animal object carries it (render/fittedBeast.js draws it)
  const built = MODELS_ANIMAL.build({ ...Object.fromEntries(Object.entries(MODELS_ANIMAL.params).map(([k, v]) => [k, v.value])), ...p });
  const an = built.animals ?? built.agents ?? [];
  assert.ok(an.length >= 1 && an[0].meshId === 'camel-1', 'its body: the object');
});

test('a part’s physics (FEAT-165): its role gives its forces, changed after; kept on the entry; the wind follows its parts', async () => {
  const { normalizePhys, partWindOf, roleOfName, movesByParts, OBJECT_KINDS, ROLE_DEFAULTS } = await import('../src/objects/partPhysics.js');
  const leaves = normalizePhys({ role: 'Leaves' });
  assert.equal(leaves.role, 'leaves', 'its role, lower-case');
  assert.equal(leaves.wind, 'flutter');
  assert.equal(leaves.stiffness, 0.1);
  assert.equal(leaves.hit, 'weak');
  assert.equal(leaves.body, 'cloth', 'leaves are a cloth body');
  const trunkPhys = normalizePhys({ role: 'trunk', stiffness: 2, hit: 'armour' });
  assert.equal(trunkPhys.wind, 'bend');
  assert.equal(trunkPhys.stiffness, 1, 'stiffness clamped to 1');
  assert.equal(trunkPhys.hit, 'armour');
  assert.equal(normalizePhys({}), null, 'nothing set: none');
  assert.equal(normalizePhys({ wind: 'sideways', hit: 'odd' }), null);
  for (const k of Object.keys(OBJECT_KINDS)) for (const r of OBJECT_KINDS[k].roles) assert.ok(ROLE_DEFAULTS[r], `${k}: ${r} has defaults`);
  assert.deepEqual(partWindOf({ phys: { role: 'leaves' } }), { wind: 'leaves', give: 1 - 0.85 * 0.1 });
  assert.equal(partWindOf({ phys: { role: 'glass' } }), undefined, 'glass stands still');
  assert.deepEqual(partWindOf({ wind: 'trunk' }), { wind: 'trunk', give: 1 }, 'an older part’s wind');
  assert.equal(roleOfName('Palm_Fronds'), 'leaves');
  assert.equal(roleOfName('windscreen'), 'glass');
  assert.equal(roleOfName('mesh_0'), null);
  const E = normalizeEntry({ id: 'p', name: 'Palm', kind: 'plant', parts: [{ name: 'object / Trunk', material: 'wood', phys: { role: 'trunk' } }, { name: 'object / Fronds', material: 'wood', phys: { role: 'leaves', stiffness: 0.3 } }] });
  assert.equal(E.kind, 'plant');
  assert.equal(E.parts[1].phys.stiffness, 0.3);
  assert.ok(movesByParts(E));
  assert.equal(normalizeEntry({ id: 'q', kind: 'spaceship' }).kind, undefined);
  // the wind by its parts: a stiffer trunk bends less, its fronds flutter
  const pos = Float32Array.from([0, 4, 0, 0, 4.5, 1]);
  const soft = windWeights(pos, { y0: 0, y1: 5, part: (k) => (k ? { wind: 'leaves', give: 0.9 } : { wind: 'trunk', give: 0.2 }) }, { leaves: 'parts' });
  const loose = windWeights(pos, { y0: 0, y1: 5, part: (k) => (k ? 'leaves' : 'trunk') }, { leaves: 'parts' });
  assert.ok(soft[0] < loose[0] * 0.3, 'a stiff trunk bends less');
  assert.ok(Math.abs(soft[3] - 0.9) < 1e-6, 'leaves by their give');
});

test('the motion map (FEAT-165): one field reads rig, wind and parts; the old fields stay in step', async () => {
  const { normalizeMotion, motionFields, motionWindOf, motionPartWind, setPartPhys, suggestParts, fillPartsPhys, hasMotion, MOTION_MODELS } = await import('../src/objects/motionMap.js');
  const { normalizePhys } = await import('../src/objects/partPhysics.js');
  for (const [k, m] of Object.entries(MOTION_MODELS)) assert.ok(m.label && m.note, `${k}: a label and a note`);
  assert.equal(normalizeMotion({ id: 'plain', parts: [{ name: 'mesh_0' }] }), null, 'a plain part: no motion');
  assert.equal(hasMotion({ id: 'plain' }), false);
  const E = normalizeEntry({ id: 'palm-2', name: 'Palm', kind: 'plant', wind: { leaves: 'height' }, parts: [{ name: 'object / Trunk', material: 'wood', phys: { role: 'trunk', stiffness: 0.4 } }, { name: 'object / Fronds', material: 'wood', wind: 'leaves' }, { name: 'object / Pot', material: 'ceramic' }] });
  assert.ok(E.motion, 'its motion is kept');
  assert.equal(E.motion.model, 'plant');
  assert.deepEqual(E.motion.wind, E.wind);
  assert.deepEqual(E.motion.parts.map((p) => p.name).sort(), ['Fronds', 'Trunk'], 'its mapped parts');
  assert.equal(E.motion.parts.find((p) => p.name === 'Fronds').phys.role, 'leaves', 'an old part wind (leaves) reads in as a leaves role');
  assert.equal(E.motion.parts.find((p) => p.name === 'Trunk').phys.role, 'trunk');
  assert.deepEqual(motionWindOf(E), E.wind);
  assert.ok(motionPartWind(E).Fronds, 'its Fronds move');
  assert.equal(motionPartWind(E).Trunk.give < 1, true, 'a stiff trunk gives less');
  // a rig reads in: its model by the rig's kind
  const rigE = normalizeEntry({ id: 'camel-2', name: 'Camel', rig: JSON.parse(JSON.stringify(fitQuadruped(beast()))) });
  assert.equal(rigE.motion.model, 'quadruped');
  assert.equal(rigE.motion.rig.kind, 'quadruped');
  assert.deepEqual(rigE.motion.rig.bones.LF3, rigE.rig.bones.LF3);
  // an explicit motion model wins; a bad one falls back to what the entry says
  assert.equal(normalizeMotion({ motion: { model: 'soft' }, parts: [{ name: 'x', phys: { role: 'body' } }] }).model, 'soft');
  assert.equal(normalizeMotion({ motion: { model: 'jelly' }, kind: 'plant' }).model, 'plant');
  // the wind by its parts only (no own wind)
  const byParts = normalizeEntry({ id: 'bush', parts: [{ name: 'object / Leaves', phys: { role: 'leaves' } }] });
  assert.ok(byParts.motion && byParts.motion.parts.length);
  assert.deepEqual(motionWindOf(byParts), { leaves: 'parts', strength: 1, leafFrom: 0.45 });
  // motionFields keeps the old fields and the parts in step
  const F = motionFields(E, { model: 'cloth' });
  assert.equal(F.motion.model, 'cloth');
  assert.deepEqual(F.wind, E.wind);
  assert.equal(F.parts.find((p) => p.name.includes('Trunk')).phys.stiffness, 0.4);
  // setPartPhys: one place writes a part's physics
  assert.deepEqual(setPartPhys({ name: 'x', wind: 'leaves' }, { role: 'leaves' }).phys, normalizePhys({ role: 'leaves' }));
  assert.equal(setPartPhys({ name: 'x', phys: { role: 'leaves' } }, 'none').phys, undefined);
  assert.equal(setPartPhys({ name: 'x' }, 'trunk').phys.role, 'trunk');
  // auto-suggest by name, then an explicit map wins; fill writes the entry
  const raw = normalizeEntry({ id: 'tree', parts: [{ name: 'object / Trunk', material: 'wood' }, { name: 'object / Leaves', material: 'wood' }, { name: 'object / mesh_0', material: 'stone' }] });
  const s = suggestParts(raw);
  assert.equal(s.find((q) => q.name === 'Trunk').phys.role, 'trunk');
  assert.equal(s.find((q) => q.name === 'Leaves').phys.role, 'leaves');
  assert.equal(s.find((q) => q.name === 'mesh_0').phys, null);
  const filled = fillPartsPhys(raw, { 'mesh_0': { role: 'body', stiffness: 0.5 } });
  assert.deepEqual(filled.filled.sort(), ['Leaves', 'Trunk', 'mesh_0']);
  assert.equal(filled.entry.parts.find((p) => p.name.includes('mesh_0')).phys.stiffness, 0.5);
  assert.equal(filled.entry.motion.model, 'plant', 'a trunk and leaves: a plant');
  assert.equal(filled.fields.parts.length, 3);
});

test('mapping by a rule (FEAT-165): colour, a height band, a material', async () => {
  const { normalizeMotionRule, partMatchesRule, partColour, partHeightFrac, applyMotionRules, plantRules } = await import('../src/objects/motionMap.js');
  assert.equal(normalizeMotionRule({ by: 'size', role: 'leaves' }), null);
  assert.equal(normalizeMotionRule({ by: 'colour' }), null, 'no role: no rule');
  const col = normalizeMotionRule({ by: 'colour', role: 'leaves' });
  assert.equal(col.threshold, 0.5);
  // colour: green is leaves, brown is not
  assert.deepEqual(partColour({ color: '#3c9628' }), [60, 150, 40]);
  assert.ok(partMatchesRule({ name: 'a', color: '#3c9628' }, col));
  assert.equal(partMatchesRule({ name: 'b', color: '#8a6842' }, col), false);
  assert.equal(partMatchesRule({ name: 'c' }, col), false, 'no colour: no match');
  // a band of its height: from/to are shares of its height
  const top = normalizeMotionRule({ by: 'height', from: 0.6, to: 1, role: 'leaves' });
  assert.equal(partHeightFrac({ name: 'a', y: 4, y0: 0, y1: 5 }), 0.8);
  assert.ok(partMatchesRule({ name: 'a', y: 4, y0: 0, y1: 5 }, top));
  assert.equal(partMatchesRule({ name: 'a', y: 2, y0: 0, y1: 5 }, top), false);
  assert.equal(partMatchesRule({ name: 'a' }, top), false, 'no height known: no match');
  const stats = { Crown: { y0: 3, y1: 5 } };
  assert.ok(partMatchesRule({ name: 'object / Crown' }, { by: 'height', from: 0.6, role: 'leaves' }, { y0: 0, y1: 5, stats }));
  // a material part
  const glass = normalizeMotionRule({ by: 'material', material: 'Glass', role: 'glass' });
  assert.ok(partMatchesRule({ name: 'a', material: 'glass' }, glass));
  assert.equal(partMatchesRule({ name: 'a', material: 'wood' }, glass), false);
  // applied: a mapped part keeps its phys; force takes it over
  const E = normalizeEntry({ id: 'tree2', parts: [{ name: 'object / Crown', color: '#3c9628', material: 'wood' }, { name: 'object / Trunk', color: '#8a6842', material: 'wood' }, { name: 'object / Pane', color: '#cfe8f2', material: 'glass' }, { name: 'object / Stone', material: 'stone', phys: { role: 'body' } }] });
  const rules = [...plantRules, glass];
  const out = applyMotionRules(E, rules);
  assert.deepEqual(out.mapped, ['Crown', 'Pane']);
  assert.equal(out.entry.parts.find((p) => p.name.includes('Crown')).phys.role, 'leaves');
  assert.equal(out.entry.parts.find((p) => p.name.includes('Pane')).phys.role, 'glass');
  assert.equal(out.entry.parts.find((p) => p.name.includes('Trunk')).phys, undefined, 'brown trunk: no rule matches');
  assert.equal(out.entry.motion.model, 'plant', 'green leaves: a plant');
  const forced = applyMotionRules(E, [{ by: 'material', material: 'stone', role: 'wall', force: true }]);
  assert.equal(forced.entry.parts.find((p) => p.name.includes('Stone')).phys.role, 'wall', 'force takes its phys over');
});

test('faces picked for a part (FEAT-165): given to its piece, taken from the piece that had them', async () => {
  const { assignFacesToPart, facesOfMotionPart, normalizeMotion } = await import('../src/objects/motionMap.js');
  const E = normalizeEntry({ id: 'palm3', parts: [{ name: 'object / Trunk', material: 'wood' }, { name: 'object / Fronds', material: 'wood' }], pieces: [{ id: 'p0', name: 'Trunk', regions: [], faces: [1, 2], phys: { role: 'trunk' } }, { id: 'p1', name: 'Fronds', regions: [], faces: [3], phys: { role: 'leaves' } }] });
  // its pieces' physics read into its motion map
  const M = normalizeMotion(E);
  assert.equal(M.model, 'plant');
  assert.deepEqual(M.parts.map((p) => p.name).sort(), ['Fronds', 'Trunk']);
  const r = assignFacesToPart(E, 'Fronds', [2, 4, 4, -1]);
  assert.deepEqual(r.faces, [2, 3, 4], 'its faces now, sorted and in range');
  const trunk = r.entry.pieces.find((p) => p.name === 'Trunk');
  assert.deepEqual(trunk.faces, [1], 'face 2 taken from Trunk');
  assert.deepEqual(facesOfMotionPart(r.entry, 'object / Fronds'), [2, 3, 4]);
  const r2 = assignFacesToPart(E, 'Trunk', [9]);
  assert.deepEqual(facesOfMotionPart(r2.entry, 'Trunk'), [1, 2, 9]);
  // a part with no piece keeps its faces on the part
  const noPiece = normalizeEntry({ id: 'bush2', parts: [{ name: 'object / Leaves', material: 'cotton' }] });
  const r3 = assignFacesToPart(noPiece, 'Leaves', [0, 1]);
  assert.deepEqual(assignFacesToPart(E, 'Leaves', [0, 1]).faces, [0, 1]);
  assert.deepEqual(facesOfMotionPart(r3.entry, 'Leaves'), [0, 1]);
  assert.equal(r3.piece, null);
});

test('painted vertex groups and weights (FEAT-165): paint a vertex, move it from the group that had it; a dragged joint written back', async () => {
  const { normalizeMotion, normalizeVertexGroup, vertexGroupOf, paintVertexGroup, normalizePaintedWeight, paintWeight, paintedWeightOf, paintedWeights, jointHandles, setBonePos, moveJoint, softSpecOf, clothSpecOf, softNetOf, specsOfMotionParts, setPartNetSpec } = await import('../src/objects/motionMap.js');
  // vertex groups: runs merged, a painted vertex taken from the group that had it
  assert.deepEqual(normalizeVertexGroup({ part: ' A ', runs: [[4, 2], [2, 2], [9, 3]] }), { part: 'A', runs: [[2, 4], [9, 3]] });
  assert.equal(normalizeVertexGroup({ part: 'A', runs: [] }), null);
  let E = { motion: { model: 'rigid', parts: [{ name: 'A', phys: { role: 'body' } }] } };
  let out = paintVertexGroup(E, 'A', [2, 0, 1]);
  assert.deepEqual(vertexGroupOf(out.entry, 'A'), [0, 1, 2]);
  out = paintVertexGroup(out.entry, 'B', [1, 2]);
  assert.deepEqual(vertexGroupOf(out.entry, 'A'), [0], 'vertex 1 and 2 taken from A');
  assert.deepEqual(vertexGroupOf(out.entry, 'B'), [1, 2]);
  assert.equal(normalizeMotion(out.entry).vertices.length, 2);
  // painted weights: a pivots rig, its bones body/arm; the override takes its vertex
  const rig = { kind: 'pivots', body: [0, 0, 0], pivots: [{ name: 'arm', at: [1, 0, 0] }] };
  const rigE = { motion: { model: 'creature', rig, parts: [{ name: 'A', phys: { role: 'body' } }] } };
  const base = { index: new Uint16Array([0, 1, 0, 0]), weight: new Float32Array([0.7, 0.3, 0, 0]) };
  assert.deepEqual(normalizePaintedWeight({ vertex: 0, bone: 'arm', weight: 0.6 }), { vertex: 0, bone: 'arm', weight: 0.6 });
  out = paintWeight(rigE, 0, 'arm', 0.6);
  assert.equal(paintedWeightOf(out.entry, 0, 'arm', base), 0.6);
  const W = paintedWeights(out.entry, base);
  assert.equal(W.weight[0], 1, 'its painted share: a painted vertex takes its overrides alone, summed to 1');
  assert.equal(paintedWeights(rigE, base), base, 'no paint: the fit kept');
  // joint handles: its bones as handles, a dragged joint written back on rig and motion.rig
  assert.deepEqual(jointHandles(rigE).map((h) => h.name), ['body', 'arm']);
  assert.deepEqual(setBonePos(rig, 'arm', [2, 0, 0]).pivots[0].at, [2, 0, 0]);
  assert.equal(setBonePos(rig, 'nope', [2, 0, 0]), null);
  const moved = moveJoint(rigE, 'arm', [2, 0, 0]);
  assert.deepEqual(moved.rig.pivots[0].at, [2, 0, 0]);
  assert.deepEqual(moved.entry.motion.rig.pivots[0].at, [2, 0, 0]);
  assert.deepEqual(moved.entry.rig.pivots[0].at, [2, 0, 0]);
  // soft and cloth parts: a net spec from the part's box; specs for a built
  const soft = softSpecOf({ name: 'jelly', phys: { body: 'soft', role: 'body' }, box: { min: [0, 0, 0], max: [1, 1, 1] } });
  assert.equal(soft.part, 'jelly');
  assert.equal(soft.kind, 'ball');
  assert.deepEqual(soft.at, [0.5, 0.5, 0.5]);
  const cloth = clothSpecOf({ name: 'flag', phys: { body: 'cloth', role: 'body' }, box: { min: [0, 0, 0], max: [2, 1, 0.1] } });
  assert.equal(cloth.material, 'cotton');
  assert.equal(cloth.width, 2);
  assert.equal(cloth.height, 1);
  assert.equal(cloth.origin[1], 1, 'hung from its top');
  assert.equal(softNetOf({ phys: { body: 'soft', role: 'body' } }), 'soft');
  assert.equal(softNetOf({ phys: { role: 'body' } }, 'soft'), 'soft');
  const partsE = {
    motion: { model: 'rigid', parts: [{ name: 'jelly', phys: { body: 'soft', role: 'body' } }, { name: 'flag', phys: { body: 'cloth', role: 'body' } }, { name: 'rock', phys: { role: 'body' } }] },
    parts: [
      { name: 'jelly', phys: { body: 'soft', role: 'body' }, box: { min: [0, 0, 0], max: [1, 1, 1] } },
      { name: 'flag', phys: { body: 'cloth', role: 'body' }, box: { min: [0, 0, 0], max: [2, 1, 0.1] } },
      { name: 'rock', phys: { role: 'body' } },
    ],
  };
  const specs = specsOfMotionParts(partsE);
  assert.equal(specs.softs.length, 1, 'one soft net');
  assert.equal(specs.cloths.length, 1, 'one cloth net');
  const set = setPartNetSpec(partsE, 'jelly', { kind: 'jelly', at: [9, 9, 9], size: 2 }, 'soft');
  assert.deepEqual(set.spec.at, [9, 9, 9]);
  assert.equal(specsOfMotionParts(set.entry).softs[0].kind, 'jelly', 'its saved spec wins over its box');
});
