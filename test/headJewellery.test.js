// FEAT-368 (WP-JEWEL): head jewellery as a library (many models a kind, worn at their points on the ICT head's skin and the
// sculpted head) chosen per person and by chance for a crowd, and scars on the face placed, sized, oriented and aged. The user's
// addition: rings on any finger's segment (following the hand's bones), necklaces, bracelets and upper-arm bands, the kit's single
// objects kept by their old ids in their kinds' lists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { parseIctHead, setIctHead, ictCoeffs, ictShape } from '../src/operator/ictHead.js';
import { HEAD_JEWELLERY, JEWEL_MODELS, JEWEL_KINDS, JEWEL_POINTS, JEWEL_METALS, JEWEL_STONES, JEWEL_LEGACY, BODY_POINTS, jewelObjectId, jewelPieces, jewelReach, normalizeJewellery, withJewel, jewelOfKind, jewelEntry, jewelName, pickJewel, pointFrame, snapPoint, pointLabel } from '../src/sim/headJewellery.js';
import { bodyPointFrame, followFingerJewels } from '../src/operator/headJewels.js';
import { KIT_OBJECTS } from '../src/ai/agentKit.js';
import { REST } from '../src/operator/rig.js';
import { FACE_SCARS, SCAR_MAX, SCAR_SLOTS, normalizeFaceScars, scarLine, bodyScarsOnFace, snapScars, scarAdd } from '../src/sim/faceScars.js';
import { MK_N, MK_SCAR, MK_HEAD, SPOT_MAX, normalizeMakeup } from '../src/sim/faceMakeup.js';
import { MK_FN, MK_SPOTS, applyMakeup, makeupUniformValue, MAKEUP_UNIFORM } from '../src/operator/faceMakeup.js';
import { wornParts } from '../src/operator/wornObjects.js';
import { jewelMeshes, P } from '../src/operator/rig.js';
import { personOf } from '../src/sim/personLooks.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { normalizeFace } from '../src/sim/faceSculpt.js';

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H = ictShape(D, ictCoeffs(D));
const hn = D.parts.find((p) => p.name === 'headNeck');
const SKIN = hn.s + hn.c;
const LIB = new URL('../public/library/objects/', import.meta.url);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the library: many models a kind, each a library object with its entry, made from the rules\' numbers in the library\'s metals and stones', () => {
  // (the kinds the user asked for, and the shapes of each)
  const E = JEWEL_KINDS.earrings.models;
  for (const want of ['ear-stud-ball', 'ear-hoop-small', 'ear-hoop-large', 'ear-drop', 'ear-dangle', 'ear-cuff']) assert.ok(E.includes(want), want);
  assert.deepEqual(JEWEL_KINDS.nose.models, ['nose-stud', 'nose-hoop', 'septum-ring', 'nose']);
  assert.deepEqual(JEWEL_KINDS.brow.models, ['brow-barbell', 'brow-ring', 'brow']);
  assert.deepEqual(JEWEL_KINDS.lip.models, ['lip-hoop', 'lip-stud', 'lip']);
  // (the body's: rings, necklaces, bracelets, arm bands; the kit's single objects among them by their old ids)
  for (const [kind, want] of Object.entries({ finger: ['ring-band', 'ring-signet', 'ring-stone', 'ring-stack', 'ring-thumb', 'ring', 'ringR'], neck: ['neck-chain', 'neck-pendant', 'neck-choker', 'neck-beads', 'neck-torc', 'necklace', 'chain'], wrist: ['wrist-chain', 'wrist-bangle', 'wrist-bangles', 'wrist-cuff', 'wrist-beads', 'bracelet'], arm: ['arm-band', 'arm-coil'] })) assert.deepEqual(JEWEL_KINDS[kind].models, want, kind);
  for (const [id, O] of Object.entries(JEWEL_LEGACY)) {
    assert.ok(KIT_OBJECTS.jewel[id], `${id}: the kit's object`);
    assert.ok(JEWEL_KINDS[O.kind].models.includes(id) && !JEWEL_MODELS[id], `${id}: in its kind's list, not a model`);
    assert.equal(jewelName(id), O.label);
  }
  for (const K of Object.values(JEWEL_KINDS)) for (const id of K.models) assert.ok(JEWEL_MODELS[id] || JEWEL_LEGACY[id], id);
  assert.deepEqual(JEWEL_KINDS.ear.models, ['helix-ring', 'industrial-bar']);
  const index = JSON.parse(readFileSync(new URL('index.json', LIB), 'utf8'));
  const listed = new Set(index.items.map((x) => x.id));
  for (const [id, M] of Object.entries(JEWEL_MODELS)) {
    assert.ok(JEWEL_KINDS[M.kind].models.includes(id), `${id} in its kind's list`);
    assert.ok(JEWEL_METALS[M.metal], `${id}: a metal of the library (${M.metal})`);
    // (FEAT-459: a hair accessory at the hair's points: sim/hairAccessories.js, test/hairAccessories.test.js)
    const hair = !!M.hair;
    for (const p of M.at) assert.ok(JEWEL_POINTS[p] || BODY_POINTS[p] || (hair && pointLabel(p) !== p), `${id}: its point ${p}`);
    const body = M.at.every((p) => BODY_POINTS[p]);
    const oid = jewelObjectId(id);
    const dir = new URL(oid + '/', LIB);
    assert.ok(existsSync(new URL('entry.json', dir)) && existsSync(new URL('object.glb', dir)), `${oid}: entry.json and object.glb`);
    const entry = JSON.parse(readFileSync(new URL('entry.json', dir), 'utf8'));
    assert.equal(entry.id, oid);
    assert.ok(entry.tags.includes(hair ? 'worn:hair' : body ? 'worn:body' : 'worn:head') && entry.tags.includes('jewellery') && entry.tags.includes('jewel:' + M.kind), `${oid}: tagged`);
    assert.equal(entry.jewel.model, id);
    assert.ok(listed.has(oid), `${oid} in the library's index`);
    // (its parts: the metal in the model's metal, a stone in its stone's material; small, within its reach from the point)
    const W = wornParts(oid);
    assert.ok(W?.parts?.length, `${oid}: its parts read`);
    const stones = jewelPieces(id).filter((p) => p.part === 'stone');
    for (const part of W.parts) {
      if (/^Metal/.test(part.name)) assert.equal(part.kind, M.metal, `${oid}: its metal`);
      else assert.ok(stones.length && ['ceramic', 'glass', ...(hair ? ['plastic', 'fabric', 'rubber'] : [])].includes(part.kind), `${oid}: ${part.name} a stone (${part.kind})`);
      // (its farthest vertex from the point: a sphere round an open torc's box would overshoot)
      const pos = part.geometry.getAttribute('position');
      let far = 0;
      for (let v = 0; v < pos.count; v++) far = Math.max(far, Math.hypot(pos.getX(v), pos.getY(v), pos.getZ(v)));
      assert.ok(far < jewelReach(id) + 0.004, `${oid}: ${part.name} within its reach (${far.toFixed(3)} m)`);
    }
    // (a band round the head: its middle in the head, its reach the band's radius)
    assert.ok(jewelReach(id) < (M.hair?.band ? 0.13 : body ? 0.09 : 0.05), `${oid}: small (${jewelReach(id).toFixed(3)} m)`);
  }
  for (const [k, W] of Object.entries(HEAD_JEWELLERY.crowd)) for (const id of Object.keys(W)) assert.ok(JEWEL_MODELS[id], `crowd ${k}: ${id}`);
  // (FEAT-459: the hair accessories' non-metals as stones too: plastic, fabric, rubber)
  for (const S of Object.values(JEWEL_STONES)) assert.ok(['ceramic', 'glass', 'plastic', 'fabric', 'rubber'].includes(S.kind));
  // (a chain: its links)
  assert.ok(jewelPieces('ear-dangle').filter((p) => p.type === 'ring').length > 5);
});

test('the attach points: on the ICT head\'s skin (the default man and another face), mirrored left and right; the sculpted head\'s near them', () => {
  const other = ictShape(D, ictCoeffs(D, { noseWidth: 0.8, ears: 0.7, earsOut: 0.6, jaw: -0.5, chin: 0.5, faceWidth: 0.6, cheekbones: 0.6 }));
  for (const [name, Pt] of Object.entries(JEWEL_POINTS)) {
    const S = snapPoint(H, SKIN, Pt);
    assert.ok(S.i >= 0 && S.i < SKIN, `${name}: a skin vertex`);
    assert.ok(S.d <= Pt.ict.snap, `${name}: its place on the default head's skin (${(S.d * 1000).toFixed(1)} mm)`);
    const S2 = snapPoint(other, SKIN, Pt);
    assert.ok(S2.i >= 0 && S2.d <= Pt.ict.snap * 3, `${name}: on another face's skin (${(S2.d * 1000).toFixed(1)} mm)`);
    // (the frame: square, z out)
    const F = pointFrame(Pt, 'ict', S.at);
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    assert.ok(Math.abs(dot(F.x, F.y)) < 1e-9 && Math.abs(dot(F.y, F.z)) < 1e-9 && Math.abs(dot(F.x, F.z)) < 1e-9, `${name}: a square frame`);
    // (the sculpted head's place within a few centimetres of the ICT head's)
    assert.ok(dist(Pt.sculpt.at, Pt.ict.at) < 0.03, `${name}: the sculpted head's place near (${(dist(Pt.sculpt.at, Pt.ict.at) * 1000).toFixed(0)} mm)`);
  }
  // (the right lobe the left one mirrored, on the skin too)
  const L = snapPoint(H, SKIN, JEWEL_POINTS.lobeL).at, R = snapPoint(H, SKIN, JEWEL_POINTS.lobeR).at;
  assert.ok(L[0] > 0.06 && R[0] < -0.06 && Math.abs(L[0] + R[0]) < 0.006 && Math.abs(L[1] - R[1]) < 0.006, `lobes ${L} ${R}`);
});

test('a person\'s pick: one model a kind in his list, his metal; a crowd\'s by the kind\'s weights; worn at the points on his head', () => {
  let L = withJewel(null, 'earrings', 'ear-hoop-large');
  L = withJewel(L, 'nose', 'nose-stud:gold');
  L = withJewel(L, 'earrings', 'ear-drop');
  assert.deepEqual(L, ['nose-stud:gold', 'ear-drop']);
  assert.equal(jewelOfKind(L, 'earrings'), 'ear-drop');
  assert.deepEqual(jewelEntry('nose-stud:gold'), { id: 'nose-stud', point: null, metal: 'gold' });
  assert.equal(withJewel(['ear-drop'], 'earrings', ''), null);
  // (the old kinds kept beside the models; a word that is neither dropped; one model a kind's points: the last given wins, a cuff
  // beside lobe hoops)
  assert.deepEqual(normalizeJewellery(['necklace', 'ear-stud-ball', 'ear-cuff', 'bogus-thing', 'ear-hoop-small']), ['necklace', 'ear-hoop-small', 'ear-cuff']);
  const A = normalizeAgent({ name: 'Pierced', kind: 'human', looks: { jewellery: 'ear-dangle, lip-stud, ring, nonsense-x', metal: 'steel', face: { scars: [{ x: 0.04, y: -0.03, len: 0.03, rot: 60, age: 0.1 }] } } });
  assert.deepEqual(A.looks.jewellery, ['ear-dangle', 'lip-stud', 'ring']);
  assert.equal(A.looks.face.scars.length, 1);
  // (a crowd: by the kind's weights, every model of its list in time)
  let i = 0;
  const R = () => ((i = (i * 9301 + 49297) % 233280), i / 233280);
  const seen = new Set();
  for (let k = 0; k < 400; k++) seen.add(pickJewel(R, 'nose'));
  assert.deepEqual([...seen].sort(), ['nose-hoop', 'nose-stud', 'septum-ring']);
  const pierced = Array.from({ length: 300 }, (_, s) => personOf('crowd' + s).looks.jewellery).filter(Boolean).flat();
  assert.ok(pierced.length > 5 && pierced.every((j) => JEWEL_MODELS[jewelEntry(j).id]), `a crowd's jewellery from the library: ${[...new Set(pierced)].join(', ')}`);
  const worn = new Set(pierced.map((j) => JEWEL_MODELS[jewelEntry(j).id].kind));
  for (const k of ['earrings', 'finger', 'neck', 'wrist']) assert.ok(worn.has(k), `a crowd wears ${k}`);
  assert.ok(pierced.some((j) => jewelEntry(j).point), 'a crowd\'s ring or bracelet at another of its points');
  // (on him: each piece on his head's frame at its point, snapped to his ICT head's skin and following it; his metal over the model's)
  const head = { model: 'ict', H, n: SKIN };
  const J = jewelMeshes(['ear-hoop-large', 'nose-stud', 'necklace'], 'silver', head);
  const onHead = J.filter((j) => j.bone === 'headFrame' && /ear-hoop-large|nose-stud/.test(j.object));
  assert.equal(onHead.filter((j) => j.object.endsWith('ear-hoop-large')).length, 2, 'a hoop at each lobe');
  const lobe = snapPoint(H, SKIN, JEWEL_POINTS.lobeL).at;
  assert.ok(onHead.some((j) => dist(j.mesh.position.toArray(), lobe) < 1e-6), 'at the left lobe');
  for (const j of onHead) {
    assert.ok(j.mesh.userData.follow, 'following his skin');
    assert.ok(!j.mesh.castShadow);
    if (j.mesh.material.userData?.matSrc?.kind && /Metal/.test(j.mesh.material.name ?? 'Metal')) continue;
  }
  const hoopMetal = onHead.find((j) => j.object.endsWith('ear-hoop-large')).mesh.material;
  assert.equal(hoopMetal.userData.matSrc.kind, 'silver', 'his metal over the model\'s gold');
  // (the sculpted head: at the points' sculpted places, nothing to follow)
  const Sc = jewelMeshes(['lip-hoop'], null, { model: 'sculpted' });
  assert.equal(Sc.length, 1);
  assert.ok(dist(Sc[0].mesh.position.toArray(), JEWEL_POINTS.lipL.sculpt.at) < 1e-6 && !Sc[0].mesh.userData.follow);
  assert.equal(Sc[0].mesh.material.userData.matSrc.kind, 'silver', 'the model\'s own metal');
});

test('a scar on the face: placed, sized, turned and aged; on the ICT head\'s skin in the uniform\'s slots; the body\'s scars on the face shown there', () => {
  assert.equal(MK_SCAR, MK_HEAD + SPOT_MAX);
  assert.equal(MK_N, MK_SCAR + SCAR_SLOTS);
  assert.equal(SCAR_SLOTS, SCAR_MAX * 3);
  const S = normalizeFaceScars([{ x: 0.045, y: -0.03, len: 0.03, rot: 90, age: 0 }, { x: 5, y: 0, len: 9, w: -1, rot: 400, age: 3 }, { y: 1 }]);
  assert.equal(S.length, 2);
  assert.deepEqual(S[1], { x: FACE_SCARS.range.x[1], y: 0, len: FACE_SCARS.range.len[1], w: FACE_SCARS.range.w[0], rot: 180, age: 1 });
  const Ln = scarLine(S[0]);
  assert.ok(Math.abs(Ln.a[0] - 0.045) < 1e-9 && Math.abs(Ln.b[1] - Ln.a[1] - 0.03) < 1e-9, 'turned 90°: up the cheek');
  // (onto the head: its middle on the skin at its place, its ends at its length)
  const out = new Float32Array(MK_N * 4);
  assert.equal(snapScars(S.slice(0, 1), H, SKIN, out, MK_SCAR), 1);
  const a = out.slice(MK_SCAR * 4, MK_SCAR * 4 + 4), c = out.slice(MK_SCAR * 4 + 4, MK_SCAR * 4 + 8), b = out.slice(MK_SCAR * 4 + 8, MK_SCAR * 4 + 12);
  assert.ok(Math.abs(c[0] - 0.045) < 0.004 && Math.abs(c[1] + 0.03) < 0.004 && c[2] > 0.05, `its middle on the cheek ${[...c]}`);
  assert.ok(Math.abs(dist(a, b) - 0.03) < 0.006, 'its length');
  assert.ok(Math.abs(a[3] - S[0].w) < 1e-7, 'its width');
  assert.ok(c[3] > 0 && c[3] < 0.01, 'fresh');
  assert.equal(out[(MK_SCAR + 3) * 4 + 3], 0, 'the next slot empty');
  // (kept by the face; a scar put by a click)
  assert.deepEqual(normalizeFace({ scars: S }).scars, S);
  assert.deepEqual(normalizeMakeup({ scars: [{ x: 0, y: 0 }] }).scars, [{ x: 0, y: 0, len: FACE_SCARS.defaults.len, w: FACE_SCARS.defaults.w, rot: FACE_SCARS.defaults.rot, age: FACE_SCARS.defaults.age }]);
  const put = scarAdd({}, [0.03, 0.04, 0.09], { age: 0.2 });
  assert.equal(put.face.scars[0].z, 0.09);
  // (the shader: the scars' function and its call, the close rung on the ICT head)
  assert.ok(MK_FN.includes('void mkScars(vec3 h)') && MK_FN.includes(`uMK[${MK_SCAR}+i*3]`));
  assert.ok(MK_SPOTS.includes(`uMK[${MK_SCAR}].w!=0.)mkScars(h)`) && MK_SPOTS.includes('cr>0.&&vG.x>3.1'));
  assert.ok(!/NaN|undefined/.test(MK_FN));
  // (the body's scars: one across the cheek (the head's frame into the bind space), one on the forearm)
  const Hf = P.H, toBind = (q) => [0, 1, 2].map((k) => Hf.o[k] + Hf.x[k] * q[0] + Hf.y[k] * q[1] + Hf.z[k] * q[2]);
  const cheek = [...toBind([0.05, -0.02, 0.07]), ...toBind([0.05, -0.05, 0.065]), 0.004];
  const arm = [0.27, 1.15, 0.13, 0.25, 1.1, 0.15, 0.004];
  const B = bodyScarsOnFace([cheek, arm], Hf);
  assert.equal(B.length, 1);
  assert.ok(Math.abs(B[0].x - 0.05) < 1e-3 && Math.abs(B[0].y + 0.035) < 1e-3 && Math.abs(B[0].len - 0.0304) < 1e-3 && B[0].age === 1, JSON.stringify(B[0]));
  // (on a figure: his face's and his body's scars in his uniform)
  const fig = { mat: { userData: { U: { [MAKEUP_UNIFORM]: makeupUniformValue() } } }, flesh: { B: { layers: { skin: { scars: [cheek, arm] } } } } };
  applyMakeup(fig, { scars: S.slice(0, 1) }, {}, { H, D });
  const U = fig.mat.userData.U[MAKEUP_UNIFORM].value;
  assert.ok(U[MK_SCAR * 4 + 3] > 0 && U[(MK_SCAR + 3) * 4 + 3] > 0, 'two scars: his face\'s and his body\'s on his cheek');
  assert.equal(U[(MK_SCAR + 6) * 4 + 3], 0);
});

test('the body\'s jewellery (the user\'s addition): rings on any finger\'s segment following the hand\'s bones, necklaces, bracelets and arm bands; the kit\'s old ids kept', async () => {
  const THREE = await import('three');
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const square = (F) => Math.abs(dot(F.x, F.y)) < 1e-9 && Math.abs(dot(F.y, F.z)) < 1e-9 && Math.abs(dot(F.x, F.z)) < 1e-9;
  // (every body point placed, in a square frame; a wrist along the forearm by its hand, an arm band on the upper arm, the
  // neck's below the throat's)
  for (const name of Object.keys(BODY_POINTS)) {
    const F = bodyPointFrame(name);
    assert.ok(F && square(F) && REST[F.bone], `${name}: placed on ${F?.bone}`);
  }
  const wr = bodyPointFrame('wristL'), fa = REST.foreArmL.toArray(), hd = REST.handL.toArray();
  assert.equal(wr.bone, 'foreArmL');
  assert.ok(dist(wr.at, hd) < dist(wr.at, fa) && dist(wr.at, hd) < 0.06, 'the wrist by the hand');
  assert.ok(Math.abs(dot(wr.z, [hd[0] - fa[0], hd[1] - fa[1], hd[2] - fa[2]])) > 0.2, 'along the forearm');
  assert.ok(bodyPointFrame('upperArmR').at[0] < 0 && bodyPointFrame('upperArmL').at[0] > 0, 'the arms mirrored');
  assert.ok(bodyPointFrame('neck').at[1] < bodyPointFrame('throat').at[1]);
  // (a finger's segment: its middle, along the finger, the ring sized to the finger; the second segment further out)
  for (const d of ['thumb', 'index', 'middle', 'ring', 'little']) {
    const A = bodyPointFrame(d + 'L1'), B2 = bodyPointFrame(d + 'L2');
    assert.ok(A.digit && A.bone === 'handL' && A.scale > 0.4 && A.scale < 2, `${d}: ${A.digit} scale ${A.scale}`);
    assert.ok(dist(B2.at, hd) > dist(A.at, hd), `${d}: the second segment further out`);
    assert.ok(dot(A.z, [A.at[0] - hd[0], A.at[1] - hd[1], A.at[2] - hd[2]]) > 0, `${d}: z along the finger`);
  }
  // (his list: a ring a finger, the kind's others kept; the point kept in the entry; another model in a place: that place's only)
  let L = withJewel(null, 'finger', 'ring-band', 'ringL1');
  L = withJewel(L, 'finger', 'ring-signet', 'indexR1');
  L = withJewel(L, 'finger', 'ring-stone', 'ringL1');
  L = withJewel(L, 'wrist', 'wrist-cuff', 'wristR');
  assert.deepEqual(L, ['ring-signet@indexR1', 'ring-stone', 'wrist-cuff@wristR']);
  assert.equal(jewelOfKind(L, 'finger', 'indexR1'), 'ring-signet@indexR1');
  assert.equal(jewelOfKind(L, 'finger', 'thumbL1'), null);
  assert.deepEqual(jewelEntry('ring-band@middleL2:silver'), { id: 'ring-band', point: 'middleL2', metal: 'silver' });
  assert.equal(jewelEntry('ring-band@lobeL').point, null, 'a ring not on an ear');
  // (the kit's old ids: in their kinds, swapped for a model by the picker)
  assert.deepEqual(withJewel(['necklace', 'ring'], 'neck', 'neck-pendant'), ['ring', 'neck-pendant']);
  assert.deepEqual(normalizeAgent({ name: 'Ringed', kind: 'human', looks: { jewellery: 'ring-thumb, neck-torc:bronze, bracelet, arm-coil@upperArmL' } }).looks.jewellery, ['ring-thumb', 'neck-torc:bronze', 'bracelet', 'arm-coil@upperArmL']);
  // (on him: a necklace on the chest, a cuff on the forearm, a band on the upper arm, a ring on the hand marked to follow its finger)
  const J = jewelMeshes(['ring-signet@indexR1', 'wrist-cuff@wristR', 'neck-pendant', 'arm-band', 'necklace'], 'silver', null);
  const on = (id) => J.filter((j) => j.object === jewelObjectId(id));
  assert.ok(on('neck-pendant').every((j) => j.bone === 'chest') && on('necklace').length, 'the necklaces on the chest');
  assert.ok(on('wrist-cuff').every((j) => j.bone === 'foreArmR'));
  assert.ok(on('arm-band').every((j) => j.bone === 'upperArmL'));
  const ring = on('ring-signet');
  assert.ok(ring.length && ring.every((j) => j.bone === 'handR' && j.mesh.userData.digit?.bone === 'indexR1'), 'the ring on the hand, its finger\'s bone kept');
  const where = bodyPointFrame('indexR1').at;
  const at0 = ring[0].mesh.position.toArray().map((v, i) => v + REST.handR.toArray()[i]);
  assert.ok(dist(at0, where) < 1e-6, `at its finger's segment ${at0} ${where}`);
  // (following the finger: the close rung's digit bones there, the ring moved onto its bone in the same place; the finger bent, the ring with it)
  const hand = new THREE.Object3D(), digit = new THREE.Object3D();
  hand.position.copy(REST.handR);
  const jat = ring[0].mesh.userData.digit.at;
  digit.position.set(...jat);
  const fig = { jewels: { userData: { parts: ring.map((j) => j.mesh) } }, bones: { handR: hand }, dd: { attached: true, bones: { indexR1: digit } } };
  for (const j of ring) hand.add(j.mesh);
  followFingerJewels(fig);
  assert.ok(ring.every((j) => j.mesh.parent === digit), 'on the finger\'s bone');
  digit.updateMatrixWorld(true);
  const p = new THREE.Vector3();
  ring[0].mesh.getWorldPosition(p);
  assert.ok(dist(p.toArray(), where) < 1e-5, 'in the same place');
  digit.rotation.x = 0.8;
  digit.updateMatrixWorld(true);
  ring[0].mesh.getWorldPosition(p);
  assert.ok(dist(p.toArray(), where) > 0.005, 'bent with the finger');
  assert.ok(dist(p.toArray(), jat) - dist(where, jat) < 1e-5, 'about its knuckle');
  // (the close rung's bones gone: back on the hand)
  fig.dd.attached = false;
  followFingerJewels(fig);
  assert.ok(ring.every((j) => j.mesh.parent === hand));
});
