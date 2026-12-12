// An object of the library that moves: rigged as a four-legged animal (objects/rigFit.js), swaying in the
// wind (objects/wind.js); both kept on its entry (models/modelLibrary.js), a rigged one placed as an animal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { leafColour, windWeights, normalizeWind, windSummary } from '../src/objects/wind.js';
import { fitQuadruped, rigWeights, rigSummary, turnY, headOf, normalizeRig, RIG_BONES, RIG_PARENT } from '../src/objects/rigFit.js';
import { normalizeEntry } from '../src/models/modelLibrary.js';
import { rigAnimalParams } from '../src/models/imported.js';
import MODELS_ANIMAL from '../src/models/animal.js';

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
  assert.deepEqual(normalizePhys({ role: 'Leaves' }), { role: 'leaves', wind: 'flutter', stiffness: 0.1, hit: 'weak' });
  assert.deepEqual(normalizePhys({ role: 'trunk', stiffness: 2, hit: 'armour' }), { role: 'trunk', wind: 'bend', stiffness: 1, hit: 'armour' });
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
