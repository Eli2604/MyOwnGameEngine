// FEAT-204 (PLAN3 HD, `garmentTransfer`): a piece taken off one figure and worn by another. The pirate (as a picture
// makes a figure: one standing shell, split into pieces) has his hat, jacket and boots saved as 📦 objects tagged as
// garments (their kind, what they cover, his frame, their levels of detail); the soldier wears them: the hat rigid at
// his head's point, the jacket and boots fitted to his body (moved bone by bone from the pirate's pose, by their offset
// over his skin) and skinned to his bones; what they replace hidden; his stains, the LOD ladder and his ragdoll's bones
// carry them; kept in his kit, read back; the assistant finds "the pirate's hat".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { garmentTagFor, normalizeGarment, kindByPlace, findGarment, garmentSlot, slotOfTemplate, boxOf, GARMENT_KINDS } from '../src/objects/garmentTag.js';
import { fitGarment, rigidFit, sourceFrame, mapPoint, sourceJoints, BIND, vertexNormals, splitFitted } from '../src/sim/garmentFit.js';
import { bodyDistance, BONE_NAMES, LiveCloth } from '../src/sim/clothDrape.js';
import { OBJECT_EXAMPLES } from '../src/objects/examples.js';
import { readObjectDesign } from '../src/objects/fileObjects.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { saveDesign, promotePiece, loadDesign, loadLodMesh, figureBox, GARMENT_LEVELS } from '../src/objects/library.js';
import { piecesOf } from '../src/objects/pieces.js';
import { toGeometry, cloneMesh } from '../src/objects/design.js';
import { normalizeEntry, registerEntries, unregisterEntry, getEntry } from '../src/objects/modelLibrary.js';
import { setWornLoader } from '../src/operator/wornObjects.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, P, BI, BARE } from '../src/operator/rig.js';
import { kitLadder } from '../src/operator/kitGear.js';
import { GARMENT_STATS, clearGarmentFits } from '../src/operator/garmentWear.js';
import { applyClothCuts } from '../src/operator/clothFigure.js';
import { attachTraces } from '../src/operator/traceFig.js';
import { fullKit } from '../src/ai/loadout.js';
import { normalizeGear, normalizeGarments, MAX_GARMENTS, KIT_ITEMS, kitItemOf, setKitItem } from '../src/ai/agentKit.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { layersPreset } from '../src/sim/bodyLayers.js';
import { studioPlans } from '../src/editor/assistantStudio.js';

/** A region of a design mesh as its own { pos, idx } (the piece's faces, compacted). */
function regionMesh(m, names) {
  const ks = names.map((n) => m.regions.findIndex((r) => r.name === n));
  const used = new Map(), pos = [], idx = [];
  for (let t = 0; t < m.idx.length / 3; t++) {
    if (!ks.includes(m.reg[t])) continue;
    for (let j = 0; j < 3; j++) {
      const v = m.idx[t * 3 + j];
      if (!used.has(v)) used.set(v, pos.length / 3), pos.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]);
      idx.push(used.get(v));
    }
  }
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
}
// (the pirate's file is his source, FEAT-200, PLAN3 HN: read as his design mesh, a copy each time)
const PIRATE_FILE = (await readObjectDesign('creatures/humans/pirate')).mesh;
const pirateMesh = () => cloneMesh(PIRATE_FILE);
const PIRATE = pirateMesh();
const FIG_BOX = boxOf(regionMesh(PIRATE, PIRATE.regions.map((r) => r.name).filter((n) => n !== 'Hat')).pos);
const segDist = (p, a, b) => {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2)));
  return Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t, p[2] - a[2] - ab[2] * t);
};

test('a piece tagged as a garment: its kind by its name, else by its place on the figure; kept on its entry', () => {
  const t = (n) => garmentTagFor(n)?.kind ?? null;
  assert.equal(t('Hat'), 'headwear');
  assert.equal(t('Tricorne hat'), 'headwear');
  assert.equal(t('Jacket'), 'top');
  assert.equal(t('Waistcoat'), 'vest', 'a waistcoat is not a coat');
  assert.equal(t('Shirt collar'), 'shirt');
  assert.equal(t('Trousers'), 'trousers');
  assert.equal(t('Boots'), 'footwear');
  assert.equal(t('Gloves'), 'handwear');
  assert.equal(t('Belt'), 'belt');
  assert.equal(t('Sword'), null, 'a sword is gear, not a garment');
  // by its place: a piece named "Region 4" at the top of him a hat, at his soles footwear
  assert.equal(kindByPlace([[-0.2, 1.8, -0.2], [0.2, 1.95, 0.2]], FIG_BOX), 'headwear');
  assert.equal(kindByPlace([[-0.2, 0, -0.1], [0.2, 0.45, 0.2]], FIG_BOX), 'footwear');
  assert.equal(kindByPlace([[-0.45, 0.65, -0.2], [0.45, 1.58, 0.2]], FIG_BOX), 'top');
  const g = garmentTagFor('Jacket', [[-0.4, 0.6, -0.2], [0.4, 1.6, 0.2]], FIG_BOX, { from: 'pirate', piece: 'Jacket' });
  assert.deepEqual(g.covers, ['torso', 'arms']);
  assert.equal(g.fit, 'cloth');
  assert.equal(g.cloth, 'wool');
  assert.equal(g.source.from, 'pirate');
  assert.equal(garmentTagFor('Hat').fit, 'rigid');
  assert.equal(garmentTagFor('Boots').cloth, 'leather');
  // kept whole, and on a library entry (read back from JSON as a file is)
  assert.deepEqual(normalizeGarment(JSON.parse(JSON.stringify(g))), g);
  assert.equal(normalizeGarment({ kind: 'nope' }), null);
  assert.deepEqual(normalizeEntry({ name: 'Jacket', garment: g }).garment, g);
  assert.equal(normalizeEntry({ name: 'Crate' }).garment, undefined);
  // what it replaces: a jacket his coat, boots his boots
  assert.equal(garmentSlot('top'), slotOfTemplate('coat'));
  assert.equal(garmentSlot('footwear'), slotOfTemplate('boots'));
  assert.notEqual(garmentSlot('top'), slotOfTemplate('shirt'), 'a jacket goes over his shirt');
});

test('the source figure: his height and arms from his box; his wrist goes to the soldier\'s (his rifle-holding bind pose)', () => {
  const g = garmentTagFor('Jacket', null, FIG_BOX);
  const F = sourceFrame(g);
  assert.ok(Math.abs(F.s - 1.86 / 1.755) < 0.01, `his height: ${F.s}`);
  assert.ok(F.angle > 8 && F.angle < 22, `his arms out at ${F.angle.toFixed(1)}° (built at 14°)`);
  // his own joints (units) map onto the bind pose's
  const J = sourceJoints(F.angle);
  const segs = [];
  // (through the module's own path: fitGarment's segments)
  for (const side of ['L', 'R']) {
    const D = fitGarment({ pos: Float32Array.from(J['W' + side].map((v, k) => v * F.s + F.base[k])), idx: new Uint32Array(0) }, g);
    const p = [...D.pos];
    // (a single point at his wrist: the soldier's wrist, pushed out of his skin a little)
    assert.ok(Math.hypot(p[0] - BIND['W' + side][0], p[1] - BIND['W' + side][1], p[2] - BIND['W' + side][2]) < 0.09, `${side} wrist → ${p.map((v) => v.toFixed(2))}`);
  }
  void segs;
  void mapPoint;
});

test('the pirate\'s jacket fitted to the soldier: out of his skin, taken in to its ease, its sleeves round his bent arms, skinned to his bones', () => {
  const jacket = regionMesh(PIRATE, ['Jacket']);
  const g = garmentTagFor('Jacket', boxOf(jacket.pos), FIG_BOX);
  const D = fitGarment(jacket, g);
  assert.equal(D.n, jacket.pos.length / 3);
  let inside = 0, far = 0;
  for (let i = 0; i < D.n; i++) {
    const d = bodyDistance([D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2]]);
    if (d < -0.005) inside++;
    if (d > 0.12) far++;
  }
  assert.ok(inside < D.n * 0.01, `inside his skin: ${inside} of ${D.n}`);
  assert.ok(far < D.n * 0.06, `far off him (only the loose skirts): ${far}`);
  // the sleeves: the source's sleeve vertices (round his hanging arms) now round the soldier's forearms
  const F = sourceFrame(g);
  const J = sourceJoints(F.angle);
  let sleeve = 0, near = 0, onArm = 0;
  const armBones = new Set(['upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR'].map((b) => BONE_NAMES.indexOf(b)));
  for (let i = 0; i < D.n; i++) {
    const q = [0, 1, 2].map((k) => (jacket.pos[i * 3 + k] - F.base[k]) / F.s);
    const side = q[0] > 0 ? 'L' : 'R';
    if (segDist(q, J['E' + side], J['W' + side]) > 0.1 || Math.abs(q[0]) < 0.28) continue;
    sleeve++;
    const p = [D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2]];
    if (Math.min(segDist(p, BIND['S' + side], BIND['E' + side]), segDist(p, BIND['E' + side], BIND['W' + side])) < 0.12) near++;
    let w = 0;
    for (let k = 0; k < 4; k++) if (armBones.has(D.si[i * 4 + k])) w += D.sw[i * 4 + k];
    if (w > 0.8) onArm++;
  }
  assert.ok(sleeve > 50, `his forearms' sleeves: ${sleeve} vertices`);
  assert.ok(near > sleeve * 0.9, `round the soldier's arms: ${near} of ${sleeve}`);
  assert.ok(onArm > sleeve * 0.9, `skinned to his arms: ${onArm} of ${sleeve}`);
  // the weights sum to 1; its coat's skirts loose (live), its normals unit
  for (let i = 0; i < D.n; i += 37) assert.ok(Math.abs(D.sw[i * 4] + D.sw[i * 4 + 1] + D.sw[i * 4 + 2] + D.sw[i * 4 + 3] - 1) < 1e-4);
  assert.ok([...D.live].some((x) => x > 0), 'its skirts hang loose');
  assert.ok(Math.abs(Math.hypot(D.nrm[0], D.nrm[1], D.nrm[2]) - 1) < 1e-4);
  // a blade's cut and a live net take it (sim/clothDrape.js LiveCloth)
  const L = new LiveCloth(D);
  assert.ok(L.E.length > 0);
  // cut back into parts (a library object's materials): each its own, their triangles kept
  const parts = splitFitted(D, [[0, 100], [100, D.n - 100]]);
  assert.equal(parts[0].n + parts[1].n, D.n);
  assert.ok(parts.every((p) => p.idx.every((v) => v < p.n)));
  // the boots: their soles wholly his feet's (rigid where stiff), out of his legs
  const boots = regionMesh(PIRATE, ['Boots']);
  const B = fitGarment(boots, garmentTagFor('Boots', boxOf(boots.pos), FIG_BOX));
  const feet = new Set(['footL', 'footR'].map((b) => BONE_NAMES.indexOf(b)));
  for (let i = 0; i < B.n; i++) if (B.pos[i * 3 + 1] < 0.08) assert.ok(feet.has(B.si[i * 4]) && B.sw[i * 4] === 1);
  assert.ok(B.stats.inside < B.n * 0.05);
  // the trousers (breeches): on his legs' bones, down past his knees into the boots' tops (no gap between them)
  const tr = regionMesh(PIRATE, ['Trousers']);
  const Tg = garmentTagFor('Trousers', boxOf(tr.pos), FIG_BOX);
  assert.equal(Tg.kind, 'trousers');
  const T = fitGarment(tr, Tg);
  const legs = new Set(['hips', 'pelvis', 'thighL', 'thighR', 'shinL', 'shinR'].map((b) => BONE_NAMES.indexOf(b)).filter((k) => k >= 0));
  let onLegs = 0;
  for (let i = 0; i < T.n; i++) if (legs.has(T.si[i * 4])) onLegs++;
  assert.ok(onLegs > T.n * 0.95, `on his legs: ${onLegs} of ${T.n}`);
  assert.ok(T.stats.inside < T.n * 0.05);
  const tb = boxOf(T.pos), bb = boxOf(B.pos);
  assert.ok(tb[0][1] < bb[1][1] - 0.02, `the breeches (to ${tb[0][1].toFixed(2)} m) into the boots (to ${bb[1][1].toFixed(2)} m)`);
  assert.ok(tb[0][1] < 0.52, 'past his knees');
});

test('the pirate\'s hat rigid at the head\'s point: his head\'s place on it kept, lifted off a crown it would sink into', () => {
  const hat = regionMesh(PIRATE, ['Hat']);
  const g = garmentTagFor('Hat', boxOf(hat.pos), FIG_BOX);
  const R = rigidFit(hat.pos, vertexNormals(hat.pos, hat.idx), g);
  const b = boxOf(R.pos);
  assert.ok(b[0][1] > -0.03 && b[0][1] < 0.05, `its brim at the crown's seat: ${b[0][1].toFixed(3)}`);
  assert.ok(Math.abs((b[0][0] + b[1][0]) / 2) < 0.01, 'centred');
  assert.ok(b[1][0] - b[0][0] > 0.35 && b[1][0] - b[0][0] < 0.5, 'its brim\'s span, scaled to him');
  // a hat that sat too low on the other figure is lifted out of his head
  const low = garmentTagFor('Hat', boxOf(hat.pos), [[FIG_BOX[0][0], FIG_BOX[0][1], FIG_BOX[0][2]], [FIG_BOX[1][0], FIG_BOX[1][1] + 0.12, FIG_BOX[1][2]]]);
  assert.ok(rigidFit(hat.pos, vertexNormals(hat.pos, hat.idx), low).lift > 0.01);
});

/* ---------------------------------------------------------------- the editor's save, the soldier wearing them */
function skinnedBox(at, bone, region = 0, s = 0.05) {
  const g = new THREE.BoxGeometry(s, s, s).translate(at[0], at[1], at[2]);
  const n = g.attributes.position.count;
  g.setAttribute('aId', new THREE.BufferAttribute(new Float32Array(n).fill(region), 1));
  g.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  g.setAttribute('aG', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) (si[i * 4] = bone), (sw[i * 4] = 1);
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}
function assets() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const body = mergeGeometries([skinnedBox(P.ER, BI.foreArmR, 0, 0.08), skinnedBox(P.EL, BI.foreArmL, 0, 0.08), skinnedBox([0, 1.3, 0], BI.chest, 17, 0.3)]);
  const hands = mergeGeometries([skinnedBox(P.WR, BI.handR), skinnedBox(P.WL, BI.handL)]);
  const face = skinnedBox([0, 1.65, 0.05], BI.head, 1, 0.1);
  const rifle = new THREE.BoxGeometry(1, 0.06, 0.04).translate(0.49, 0.045, 0);
  return Object.assign({
    person: [body, geo(), face, hands], carrier: geo(), sling: geo(), rifle, mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
}
/** The pirate saved in a store and his hat, jacket and boots saved from him as garments (📦 Objects › Pieces › 👕). */
async function savedPirate() {
  const store = new ModelStore();
  const E = await saveDesign(store, pirateMesh(), { name: 'Pirate', source: 'photo', tags: ['figure'] });
  const out = {};
  for (const p of ['Hat', 'Jacket', 'Boots', 'Trousers']) out[p] = (await promotePiece(store, E.id, p, { garment: true })).child;
  return { store, E, out };
}
const toObject = (m) => {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(toGeometry(m, { crease: 35 }), m.regions.map((r) => new THREE.MeshStandardMaterial({ color: r.color, name: r.name }))));
  return root;
};

test('saved from the pirate in Objects: each piece an object tagged as a garment, with his frame and its levels of detail', async () => {
  const { store, E, out } = await savedPirate();
  assert.equal(out.Hat.garment.kind, 'headwear');
  assert.equal(out.Jacket.garment.kind, 'top');
  assert.equal(out.Boots.garment.kind, 'footwear');
  assert.equal(out.Trousers.garment.kind, 'trousers');
  for (const c of Object.values(out)) {
    assert.ok(c.tags.includes('garment') && c.tags.includes(c.garment.kind), c.tags.join());
    assert.equal(c.parentId, E.id);
    assert.equal(c.garment.source.from, E.id);
    assert.equal(c.lod?.levels?.length, GARMENT_LEVELS.levels.length, `${c.name}: its levels`);
    assert.ok((await store.files(c.id)).some((f) => f.name === 'lod1.glb'));
  }
  // his frame without his hat: his height is his own
  const H = out.Jacket.garment.source.box[1][1] - out.Jacket.garment.source.box[0][1];
  assert.ok(Math.abs(H - 1.86) < 0.02, `his height ${H.toFixed(3)}`);
  // the same frame for a piece saved after his boots left his pieces (his feet still his)
  for (const c of Object.values(out)) assert.ok(Math.abs(c.garment.source.box[0][1]) < 0.01 && Math.abs(c.garment.source.box[1][1] - 1.86) < 0.02, `${c.name}: ${JSON.stringify(c.garment.source.box)}`);
  const D = await loadDesign(store, E.id);
  assert.ok(Math.abs(figureBox(D.mesh, piecesOf(await store.get(E.id), D.mesh))[1][1] - 1.86) < 0.02);
  // the figure is an object of the library (its file its source, listed by its index.json)
  assert.ok(OBJECT_EXAMPLES.some((x) => x.id === 'creatures/humans/pirate'));
  // the parent keeps its other pieces
  assert.ok(!(await store.get(E.id)).pieces?.some((p) => p.name === 'Hat'));
});

test('the soldier wears the pirate\'s hat, jacket and boots: fitted, skinned to his bones, what they replace hidden, his stains, the LOD ladder, kept in his kit', async () => {
  const { store, out } = await savedPirate();
  registerEntries(Object.values(out));
  clearGarmentFits();
  setWornLoader(async (id, level) => {
    const e = await store.get(id);
    return toObject(level ? (await loadLodMesh(store, e, level - 1)).mesh ?? (await loadLodMesh(store, e, level - 1)) : (await loadDesign(store, id)).mesh);
  });
  try {
    const gear = { garments: Object.values(out).map((e) => ({ object: e.id, name: e.name })) };
    const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
    fig.setLoadout(fullKit(undefined, { primary: 'none', gear }));
    const done = (f) => (f.kitGear?.garments?.length ?? 0) === 4 && f.kitGear.revs.includes('f;');
    for (let i = 0; i < 100 && !done(fig); i++) await new Promise((r) => setTimeout(r, 10));
    const K = fig.kitGear;
    assert.equal(K.garments.length, 4, K.revs);
    const cloth = K.garments.filter((g) => g.fit === 'cloth');
    assert.deepEqual(cloth.map((g) => g.kind).sort(), ['footwear', 'top', 'trousers']);
    // skinned to his skeleton, his bones not the pirate's
    for (const g of cloth) for (const m of g.near) {
      assert.ok(m.isSkinnedMesh && m.skeleton === fig.skel);
      assert.ok(m.geometry.attributes.skinIndex && m.geometry.attributes.aCl && m.geometry.attributes.aWxR, 'his cloth\'s attributes');
    }
    // the hat merged into his kit's skinned mesh at his head
    assert.ok(K.parts.some((m) => m.isSkinnedMesh && m.name === 'kit'));
    // what they replace: his carrier under the jacket, his helmet under the hat (kept hidden each frame)
    fig.parts.carrier.visible = true;
    if (fig.parts.helmet) fig.parts.helmet.visible = true;
    fig.rung = 0;
    kitLadder(fig);
    assert.equal(fig.parts.carrier.visible, false);
    if (fig.parts.helmet) assert.equal(fig.parts.helmet.visible, false);
    assert.ok(K.coverHead);
    // his own drawn clothes cut where they cover him (not a stand-off: his boots' toes, his knees, his sleeves)
    const cov = fig.mat.userData.uCover.value, cov2 = fig.mat.userData.uCover2.value;
    assert.ok(cov.x > 0.3 && cov.x < 0.6, `his feet under the boots, to ${cov.x.toFixed(2)} m`);
    assert.ok(cov.y > 0.3 && cov.y < cov.x && cov.z > 0.8 && cov.z < 1.05, `his legs under the breeches ${cov.y.toFixed(2)}–${cov.z.toFixed(2)} m, into the boots`);
    assert.ok(cov2.x > 0.4 && cov2.x < 0.7 && cov2.y > 1.3 && cov2.y < 1.55, `his uniform under the coat ${cov2.x.toFixed(2)}–${cov2.y.toFixed(2)} m`);
    // his stains (FEAT-197): the garments' cloth reads his trace map
    assert.ok(cloth.every((g) => g.mats.every((m) => K.traceMats.includes(m.userData.cloth))));
    attachTraces(fig);
    assert.equal(cloth[0].mats[0].userData.cloth.uTrOn.value.x, 1, 'bound to his map');
    // his weather on them
    fig.mat.userData.uWx.value[2 * 4] = 0.8;
    kitLadder(fig);
    assert.ok(cloth.find((g) => g.kind === 'top').mats[0].userData.cloth.uWx.value.x > 0.7, 'wet where he is wet');
    // the LOD ladder: near the full fit, past the near rung its far level
    fig.rung = 2;
    kitLadder(fig);
    assert.ok(cloth.every((g) => g.near.every((m) => !m.visible) && g.far.length && g.far.every((m) => m.visible)));
    const nearV = cloth[0].near[0].geometry.attributes.position.count, farV = cloth[0].far[0].geometry.attributes.position.count;
    assert.ok(farV < nearV * 0.7, `the far level lighter: ${farV} of ${nearV}`);
    fig.rung = 0;
    kitLadder(fig);
    // his bones carry them (the ragdoll's, FEAT-203: it sets his bones): a sleeve's vertex follows his forearm
    const jm = cloth.find((g) => g.kind === 'top').near[0];
    const A = jm.geometry.attributes.position;
    let vi = -1, best = Infinity;
    const W = new THREE.Vector3();
    fig.bones.handL.getWorldPosition(W);
    fig.group.updateMatrixWorld(true);
    for (let i = 0; i < A.count; i++) {
      const p = new THREE.Vector3();
      jm.getVertexPosition(i, p);
      jm.localToWorld(p);
      const d = p.distanceTo(W);
      if (d < best) (best = d), (vi = i);
    }
    assert.ok(best < 0.15, `a cuff by his left hand (${best.toFixed(3)} m)`);
    const before = new THREE.Vector3();
    jm.getVertexPosition(vi, before);
    jm.localToWorld(before);
    fig.bones.upperArmL.rotateZ(1.2);
    fig.group.updateMatrixWorld(true);
    jm.skeleton.update();
    const after = new THREE.Vector3();
    jm.getVertexPosition(vi, after);
    jm.localToWorld(after);
    assert.ok(after.distanceTo(before) > 0.2, `the cuff moved with his arm (${after.distanceTo(before).toFixed(2)} m)`);
    fig.bones.upperArmL.rotateZ(-1.2);
    // a blade cuts it as his own clothes
    const e = { clothCutN: 1, clothCuts: [{ a0: [-1, 1.2, 0.3], b0: [1, 1.2, 0.3], a1: [-1, 1.25, 0.3], b1: [1, 1.25, 0.3] }] };
    assert.ok(applyClothCuts(fig, e) >= 1, 'the jacket cut');
    // a second soldier of the same build: the same fit shared
    const shared0 = GARMENT_STATS.shared;
    const fig2 = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
    fig2.setLoadout(fullKit(undefined, { primary: 'none', gear }));
    assert.ok(GARMENT_STATS.shared > shared0, 'his fits shared');
    // kept in his kit, as his file keeps it, and read back
    const Ag = normalizeAgent({ name: 'Soldier', kit: fullKit(undefined, { primary: 'none', gear }) });
    const back = normalizeAgent(JSON.parse(JSON.stringify(Ag)));
    assert.deepEqual(back.kit.gear.garments, gear.garments);
    assert.deepEqual(normalizeGear({ garments: [...gear.garments, ...gear.garments] }).garments, gear.garments, 'one each');
    assert.equal(normalizeGarments(Array.from({ length: 20 }, (_, i) => ({ object: 'g' + i }))).length, MAX_GARMENTS);
    // taken off: his carrier back
    fig.setLoadout(fullKit(undefined, { primary: 'none' }));
    assert.ok(!fig.kitGear?.garments?.length);
    assert.equal(fig.mat.userData.uCover.value.x + fig.mat.userData.uCover2.value.y, 0, 'nothing cut');
  } finally {
    setWornLoader(null);
    for (const e of Object.values(out)) unregisterEntry(e.id);
  }
});

test('the assistant: "give the soldier the pirate\'s hat" finds the garment and puts it in his kit (wearGarment)', async () => {
  const { out, E } = await savedPirate();
  const list = [E, ...Object.values(out), { id: 'kit/headgear/hat', name: 'Hat', tags: ['garment'] }];
  assert.equal(findGarment(list, "the pirate's hat")?.id, out.Hat.id, 'his hat, not the kit\'s');
  assert.equal(findGarment(list, 'pirate jacket')?.id, out.Jacket.id);
  assert.equal(findGarment(list, out.Boots.id)?.id, out.Boots.id);
  assert.equal(findGarment(list, 'the dragon\'s saddle'), null);
  registerEntries([E, ...Object.values(out)]);
  try {
    const T = { lib: [normalizeAgent({ name: 'Soldier', kit: fullKit(undefined, { primary: 'none' }) })] };
    const api = { ed: {} };
    const r = await studioPlans.wearGarment.call(api, { name: 'Soldier', object: "the pirate's hat" }, T);
    assert.match(r.summary, /Soldier wears Hat \(headwear: at his head/);
    // (a pirate's hat: this one, or one saved from a pirate before in this run)
    const hat = getEntry(r.result.object);
    assert.equal(hat.garment.kind, 'headwear');
    assert.equal(getEntry(hat.parentId)?.name ?? 'Pirate', 'Pirate');
    assert.deepEqual(T.lib[0].kit.gear.garments, [{ object: hat.id, name: 'Hat' }]);
    await studioPlans.wearGarment.call(api, { name: 'Soldier', object: 'pirate boots' }, T);
    assert.equal(T.lib[0].kit.gear.garments.length, 2);
    await assert.rejects(studioPlans.wearGarment.call(api, { name: 'Soldier', object: "the pirate's hat" }, T), /already/);
    await studioPlans.wearGarment.call(api, { name: 'Soldier', object: "the pirate's hat", remove: true }, T);
    assert.equal(T.lib[0].kit.gear.garments.length, 1);
    assert.equal(getEntry(T.lib[0].kit.gear.garments[0].object).garment.kind, 'footwear');
    void GARMENT_KINDS;
  } finally {
    for (const e of [E, ...Object.values(out)]) unregisterEntry(e.id);
  }
});

test('his glasses and his pack on and off: a toggle each in kit.gear, the assistant ("take off his glasses", "drop the backpack"), his figure', async () => {
  assert.equal(kitItemOf('his sunglasses'), 'glasses');
  assert.equal(kitItemOf('the backpack'), 'pack');
  assert.equal(kitItemOf('rucksack'), 'pack');
  assert.equal(kitItemOf('helmet'), null);
  let k = fullKit(undefined, { primary: 'none', pack: 'rucksack' });
  assert.ok(KIT_ITEMS.glasses.on(k) && KIT_ITEMS.pack.on(k));
  k = setKitItem(k, 'glasses', false);
  assert.equal(k.gear.face, 'none');
  k = setKitItem(k, 'pack', false);
  assert.equal(k.pack, 'none');
  assert.equal(normalizeGear(k.gear).packWas, 'rucksack', 'the pack he had kept');
  assert.ok(!KIT_ITEMS.glasses.on(k) && !KIT_ITEMS.pack.on(k));
  k = setKitItem(setKitItem(k, 'glasses', true), 'pack', true);
  assert.equal(k.pack, 'rucksack', 'his rucksack back, not the assault pack');
  assert.ok(!k.gear?.face && !k.gear?.packWas);
  // (a face chosen stays when he puts his glasses back on)
  assert.equal(setKitItem({ gear: { face: 'glasses' } }, 'glasses', true).gear.face, 'glasses');
  // the assistant
  const T = { lib: [normalizeAgent({ name: 'Soldier', kit: fullKit(undefined, { primary: 'none' }) })] };
  const api = { ed: {} };
  let r = await studioPlans.kitItem.call(api, { name: 'Soldier', item: 'his glasses', on: false }, T);
  assert.match(r.summary, /Soldier takes off his glasses/);
  assert.equal(T.lib[0].kit.gear.face, 'none');
  r = await studioPlans.kitItem.call(api, { name: 'Soldier', item: 'the backpack' }, T);
  assert.match(r.summary, /takes off his backpack/);
  assert.equal(T.lib[0].kit.pack, 'none');
  r = await studioPlans.kitItem.call(api, { name: 'Soldier', item: 'backpack', on: false }, T);
  assert.match(r.summary, /off already/);
  await assert.rejects(studioPlans.kitItem.call(api, { name: 'Soldier', item: 'helmet' }, T), /No kit piece/);
  // his figure: no pack on his back, no glasses at his eyes; back on: both
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig.setLoadout(fullKit(undefined, T.lib[0].kit));
  kitLadder(fig);
  assert.equal(fig.parts.pack.visible, false);
  assert.ok(!fig.glasses);
  fig.setLoadout(fullKit(undefined, setKitItem(setKitItem(T.lib[0].kit, 'pack', true), 'glasses', true)));
  kitLadder(fig);
  assert.equal(fig.parts.pack.visible, true);
  // his headset and his scarf: baked in his sculpt, off by his head and body drawn bare (the seaman's set)
  assert.equal(kitItemOf('his headset'), 'headset');
  assert.equal(kitItemOf('the shemagh'), 'scarf');
  let h = setKitItem(setKitItem({}, 'headset', false), 'scarf', false);
  assert.deepEqual(normalizeGear(h.gear), { headset: false, scarf: false });
  assert.ok(!KIT_ITEMS.headset.on(h) && !KIT_ITEMS.scarf.on(h));
  r = await studioPlans.kitItem.call(api, { name: 'Soldier', item: 'headset', on: false }, T);
  assert.match(r.summary, /takes off his headset/);
  assert.equal(T.lib[0].kit.gear.headset, false);
  const bare = [0, 1, 2, 3].map(() => new THREE.BufferGeometry());
  const was = BARE.load;
  BARE.load = async () => ({ person: bare });
  try {
    const A0 = fig.A;
    A0.lod = 'game';
    const own = fig.lod.filter(([, k]) => k === 'person').map(([m]) => m.geometry);
    fig.setLoadout(fullKit(undefined, { ...T.lib[0].kit, gear: { ...T.lib[0].kit.gear, scarf: false } }));
    await new Promise((res) => setTimeout(res, 10));
    const now = () => fig.lod.filter(([, k]) => k === 'person').map(([m]) => m.geometry);
    assert.equal(now()[0], bare[0], 'his body bare (no shemagh)');
    assert.equal(now()[2], bare[2], 'his head bare (no ear cups)');
    assert.equal(now()[1], own[1], 'his legs his own');
    assert.equal(fig.parts.mic?.visible ?? false, false, 'no boom mic without the headset');
    fig.setLoadout(fullKit(undefined, { primary: 'none' }));
    await new Promise((res) => setTimeout(res, 10));
    assert.deepEqual(now(), own, 'his own again');
    assert.equal(fig.A, A0);
    delete A0.lod;
  } finally {
    BARE.load = was;
  }
  void h;
});

test('his own clothes cut where a garment covers them: his skinned meshes only, not what hangs on a bone (his pack, rifle, helmet)', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/operator/shader.js', import.meta.url), 'utf8');
  // (1 for his skinned meshes, 0 for a rigid part drawn skinned: its negative weight the mark, operator/rigidSkin.js WP-RIGLOAD)
  assert.match(src, /#ifdef USE_SKINNING\\nvSk=skinWeight\.y<-\.5\?0\.:1\.;/, 'the skinned flag from the vertex shader');
  assert.match(src, /void coverCut\(\)\{if\(vSk<\.5\)return;/, 'a mesh on a bone (its own frame) not cut');
});

test('FEAT-204: the garments fitted to his sculpted shape (fitted again when it changes) and their loose cloth simulated close up', async () => {
  const { store, out } = await savedPirate();
  registerEntries(Object.values(out));
  clearGarmentFits();
  setWornLoader(async (id, level) => {
    const e = await store.get(id);
    return toObject(level ? (await loadLodMesh(store, e, level - 1)).mesh ?? (await loadLodMesh(store, e, level - 1)) : (await loadDesign(store, id)).mesh);
  });
  try {
    const jacket = Object.values(out).find((e) => e.garment?.kind === 'top');
    assert.ok(jacket, 'the jacket saved as a top');
    const gear = { garments: [{ object: jacket.id, name: jacket.name }] };
    const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
    fig.setLoadout(fullKit(undefined, { primary: 'none', gear }));
    for (let i = 0; i < 100 && !fig.kitGear?.garments?.[0]?.near?.length; i++) await new Promise((r) => setTimeout(r, 10));
    const K1 = fig.kitGear;
    assert.equal(K1.garments.length, 1);
    // the jacket's front over his belly (bind pose): how far ahead of him it stands, on average
    const belly = (K) => {
      let z = 0, n = 0;
      for (const m of K.garments[0].near) {
        const p = m.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.1 && p.getZ(i) > 0 && p.getY(i) > 1.0 && p.getY(i) < 1.15) (z += p.getZ(i)), n++;
      }
      return z / n;
    };
    const z1 = belly(K1);
    // his flesh comes in (an obese man's: his belly's fat): the jacket fitted again over it, not over the average man
    fig.flesh = { key: 'obese', B: { layers: layersPreset('obese') } };
    fig.rung = 2;
    kitLadder(fig);
    const K2 = fig.kitGear;
    assert.notEqual(K2, K1, 'dressed again on his shape');
    for (let i = 0; i < 100 && !K2.garments?.[0]?.near?.length; i++) await new Promise((r) => setTimeout(r, 10));
    const z2 = belly(K2);
    assert.ok(z2 > z1 + 0.025, `over his belly: ${z1.toFixed(3)} → ${z2.toFixed(3)} m ahead`);
    // the same shape again: not fitted again
    kitLadder(fig);
    assert.equal(fig.kitGear, K2, 'kept while his shape stands');
    // close up: its loose skirts a live cloth (drawn by its own mesh), skinned again far off
    const live = K2.garments[0].live;
    assert.ok(live.length > 0, 'the coat has loose cloth');
    fig.rung = 0;
    kitLadder(fig);
    await new Promise((r) => setTimeout(r, 20));
    kitLadder(fig);
    assert.ok(K2.liveCloth > 0 && live.some((it) => it.liveMesh?.visible && !it.mesh.visible), 'simulated close up');
    const P = live[0].liveMesh.geometry.attributes.position.array;
    assert.ok(P.every(Number.isFinite), 'its points finite');
    fig.rung = 2;
    kitLadder(fig);
    assert.ok(live.every((it) => !it.liveMesh?.visible), 'skinned past the close rung');
  } finally {
    setWornLoader(null);
    for (const e of Object.values(out)) unregisterEntry(e.id);
  }
});
