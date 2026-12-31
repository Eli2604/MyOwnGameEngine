// FEAT-198 (PLAN3 GU, `wornGear`): what a figure wears is the library's objects, one copy. The human's attach points in
// his rig file; kit items naming 📦 objects placed at them (the library's version, an edit of it in Objects included);
// glasses, a watch, rings, a necklace, earrings as objects and kit choices; the soldier's sunglasses an object, not his
// sculpt; any object worn at a point (gear.worn); weight and protection from the object's parts; saved and read back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { attachPoints, ATTACH_KEYS, setAttachPoint, nearestPoint, normalizeAttachPoints } from '../src/rig/attachPoints.js';
import { rigFileOfItem, withRigEdits, rigFile, RIG_EDIT_KEYS } from '../src/rig/rigFiles.js';
import { KIT_OBJECTS, FACEGEAR, ACCESSORIES, normalizeGear, normalizeWorn, gearItems, applyGear, objectStats, OBJECT_INFO, headPen, DEFAULT_FACE } from '../src/ai/agentKit.js';
import { OBJECT_EXAMPLES } from '../src/objects/examples.js';
import { inLens } from '../src/sim/traceMap.js';
import { readGlbMesh } from '../src/render/fileModels.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, P, BI, REST } from '../src/operator/rig.js';
import { wearKitGear, kitLadder, wearDefaultFace, kitAttachPoints, pointMatrix } from '../src/operator/kitGear.js';
import { setWornLoader, wornParts } from '../src/operator/wornObjects.js';
import { registerEntries, unregisterEntry } from '../src/objects/modelLibrary.js';
import { fullKit } from '../src/ai/loadout.js';
import { normalizeAgent } from '../src/ai/agents.js';

const LIB = (id) => new URL(`../public/library/objects/${id}/entry.json`, import.meta.url);

test('the attach points: in the human rig file, each a bone and an offset, editable and saved with the file', () => {
  const T = attachPoints();
  for (const k of ['head', 'eyes', 'face', 'ears', 'neck', 'chest', 'back', 'belt', 'hips', 'wristL', 'wristR', 'handL', 'handR', 'fingerL', 'fingerR', 'thighL', 'thighR', 'footL', 'footR']) {
    assert.ok(T[k], k);
    assert.ok(T[k].bone && T[k].at.length === 3 && T[k].rot.length === 3, k);
  }
  assert.deepEqual(Object.keys(T), ATTACH_KEYS);
  // the human on the Rig's bench has this file; the workbench saves its attach points into it
  const F = rigFileOfItem('human');
  assert.equal(F.file, 'human');
  assert.ok(RIG_EDIT_KEYS.includes('attach'));
  const T2 = setAttachPoint(T, 'wristL', { at: [0, 0, 0.01], bone: 'nope' });
  assert.equal(T2.wristL.bone, 'foreArmL', 'an unknown bone keeps its own');
  assert.deepEqual(T2.wristL.at, [0, 0, 0.01]);
  const f2 = withRigEdits(rigFile('human'), { human: { attach: T2 } });
  assert.deepEqual(attachPoints(f2).wristL.at, [0, 0, 0.01]);
  assert.throws(() => setAttachPoint(T, 'tail', {}), /No attach point/);
  // a user's own point kept; the built-in's always there
  assert.ok(normalizeAttachPoints({ belt2: { bone: 'hips', at: [0.1, 0, 0] } }).belt2);
  // a drop on him: the nearest point
  const boneAt = (b) => (b === 'headFrame' ? { o: P.H.o, x: P.H.x, y: P.H.y, z: P.H.z } : REST[b]?.toArray() ?? null);
  assert.equal(nearestPoint(T, [0, 1.75, 0.12], boneAt), 'eyes');
  assert.equal(nearestPoint(T, [0, 0.99, 0.0], boneAt), 'belt');
});

test('the kit items name library objects (one copy): each is in the library index and a file there', () => {
  const ids = new Set(OBJECT_EXAMPLES.map((x) => x.id));
  for (const T of Object.values(KIT_OBJECTS))
    for (const [k, I] of Object.entries(T)) {
      assert.ok(ids.has(I.object), `${k}: ${I.object} in the index`);
      assert.ok(fs.existsSync(LIB(I.object)), `${I.object} in public/library/objects`);
      // (a point; or 'body': fitted, each piece on the bone its name says, "<label> @<bone>")
      assert.ok(attachPoints()[I.at] || I.at === 'body', `${k}: its point ${I.at}`);
      // (WP-TACK: an animal's tack piece on several bones names them all, '@body~chest', blended by distance: sim/animalTack.js)
      if (I.at === 'body') assert.ok(JSON.parse(fs.readFileSync(LIB(I.object), 'utf8')).pieces.every((p) => / @\w+(~\w+)*( \(small\))?$/.test(p.name)), `${I.object}: each piece names its bone`);
      const E = JSON.parse(fs.readFileSync(LIB(I.object), 'utf8'));
      assert.equal(E.transform.pivot, 'origin', `${I.object}: authored at its point`);
    }
  for (const k of ['glasses', 'sunglasses', 'reading']) assert.ok(FACEGEAR[k]?.glasses, k);
  for (const k of ['watch', 'ringL', 'ringR', 'necklace', 'earrings']) assert.ok(ACCESSORIES[k], k);
  // the hat's far level of detail (FEAT-199's recipes)
  const hat = JSON.parse(fs.readFileSync(LIB('kit/headgear/hat'), 'utf8'));
  assert.equal(hat.lod.levels.length, 1);
  // the glasses' lenses are where the trace map's are (FEAT-197: the wine beads on them): its file's Lens region,
  // authored at the eyes point (the nose's bridge), back in the head's frame
  const EYES_AT = attachPoints().eyes.at;
  const G = readGlbMesh(new Uint8Array(fs.readFileSync(new URL('../public/library/objects/kit/headgear/glasses/object.glb', import.meta.url))));
  const lensIdx = G.regions.filter((r) => r.name === 'Lens').flatMap((r) => [...r.index]);
  assert.ok(lensIdx.length > 0, 'its lenses');
  for (const s of [-1, 1]) {
    const vs = [...new Set(lensIdx)].map((v) => [G.pos[v * 3] + EYES_AT[0], G.pos[v * 3 + 1] + EYES_AT[1], G.pos[v * 3 + 2] + EYES_AT[2]]).filter((p) => Math.sign(p[0]) === s);
    let inside = 0;
    for (const p of vs) if (inLens(p, 0.004)) inside++;
    assert.ok(vs.length > 20 && inside / vs.length > 0.95, `lens ${s}: ${inside}/${vs.length} on the map's lens`);
  }
});

test('kept compact: a bare face kept, worn objects normalized, weight and protection from the object\'s parts', () => {
  assert.equal(normalizeGear({ face: 'auto' }), null, 'auto: the default (unset)');
  assert.deepEqual(normalizeGear({ face: 'none' }), { face: 'none' }, 'none kept: bare-faced');
  assert.deepEqual(normalizeWorn([{ object: 'my-crown', at: 'head', offset: [0, 0.01, 0], scale: 1.2 }, { at: 'x' }]), [{ object: 'my-crown', at: 'head', offset: [0, 0.01, 0], scale: 1.2 }]);
  assert.equal(normalizeWorn(Array.from({ length: 20 }, () => ({ object: 'a' }))).length, 8);
  // the stats from parts: a steel helmet's armour parts stop like metal; a felt hat stops nothing
  const steel = objectStats({ parts: [{ material: 'steel', phys: { role: 'armour' } }, { material: 'fabric' }], kg: 1.2 });
  assert.ok(steel.stop.cut > 0.9 && steel.metal && steel.kg === 1.2);
  const felt = objectStats({ parts: [{ material: 'fabric' }] }, { mass: 0.25 });
  assert.equal(felt.stop, null);
  assert.equal(felt.kg, 0.25);
  // through the kit: OBJECT_INFO (the library's entries in the page)
  const was = OBJECT_INFO.of;
  OBJECT_INFO.of = (id) => (id === 'kit/headgear/hat' ? { kg: 0.9, stop: { cut: 0.6 } } : id === 'my-crown' ? { kg: 2.5, stop: steel.stop } : null);
  try {
    assert.ok(gearItems({ head: 'hat' }).some(([l, kg]) => l.startsWith('Hat') && kg === 0.9), 'the hat\'s own weight');
    assert.ok(gearItems({ worn: [{ object: 'my-crown', at: 'head', name: 'Crown' }] }).some(([l, kg]) => l.startsWith('Crown') && kg === 2.5));
    const m = applyGear({}, { gear: { head: 'hat' } });
    assert.ok(m.helmet && m.headStop.cut === 0.6, 'a hat made of something hard protects');
    assert.ok(Math.abs(headPen('hat', 'knife', m.headStop) - 0.4) < 1e-9);
    const m2 = applyGear({}, { gear: { worn: [{ object: 'my-crown', at: 'head' }] } });
    assert.ok(m2.headStop.cut > 0.9);
  } finally {
    OBJECT_INFO.of = was;
  }
  assert.equal(applyGear({}, { gear: { face: 'glasses' } }).eyesShielded, true);
});

/* ---------------------------------------------------------------- on the figure */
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
function assets({ soldierFace = false } = {}) {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const body = mergeGeometries([skinnedBox(P.ER, BI.foreArmR, 0, 0.08), skinnedBox(P.EL, BI.foreArmL, 0, 0.08), skinnedBox([0, 1.3, 0], BI.chest, 17, 0.3)]);
  const hands = mergeGeometries([skinnedBox(P.WR, BI.handR), skinnedBox(P.WL, BI.handL)]);
  const face = skinnedBox([0, 1.65, 0.05], BI.head, 1, 0.1);
  if (soldierFace) face.userData.soldierFace = true;
  const rifle = new THREE.BoxGeometry(1, 0.06, 0.04).translate(0.49, 0.045, 0);
  return Object.assign({
    person: [body, geo(), face, hands], carrier: geo(), sling: geo(), rifle, mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
}
/** A point's place in the bind pose (figure space). */
function pointAt(fig, key) {
  const Pt = kitAttachPoints()[key];
  const M = pointMatrix(Pt);
  const B = new THREE.Matrix4();
  if (Pt.bone === 'headFrame') B.makeTranslation(REST.head.x, REST.head.y, REST.head.z).multiply(fig.headFrame.matrix);
  else B.makeTranslation(REST[Pt.bone].x, REST[Pt.bone].y, REST[Pt.bone].z);
  return new THREE.Vector3().setFromMatrixPosition(B.multiply(M));
}
/** The nearest vertex of his kit's skinned meshes (their bind space) to a point. */
function nearest(list, p) {
  let d = Infinity;
  for (const m of list) {
    const a = m.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) d = Math.min(d, Math.hypot(a.getX(i) - p.x, a.getY(i) - p.y, a.getZ(i) - p.z));
  }
  return d;
}

test('on the figure: glasses and a watch are the library\'s objects at his eyes and wrist; small kit by the ladder; shared buffers', () => {
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig.setLoadout(fullKit(undefined, { primary: 'none', gear: { face: 'glasses', acc: ['watch', 'ringL', 'necklace', 'earrings'], head: 'hat' } }));
  const K = fig.kitGear;
  for (const id of ['kit/headgear/glasses', 'kit/jewellery/watch', 'kit/jewellery/ring', 'kit/jewellery/necklace', 'kit/jewellery/earrings', 'kit/headgear/hat']) assert.ok(K.objects.includes(id), id);
  assert.ok(K.traceMats?.length >= 2, 'the glasses read his traces (FEAT-197)');
  assert.equal(fig.glasses, true);
  const skinned = K.parts.filter((m) => m.isSkinnedMesh);
  for (const [k, tol] of [['eyes', 0.03], ['wristL', 0.05], ['fingerL', 0.02], ['neck', 0.08], ['ears', 0.09], ['head', 0.2]]) {
    const d = nearest(skinned, pointAt(fig, k));
    assert.ok(d < tol, `${k}: worn there (${d.toFixed(3)} m)`);
  }
  // small kit by the ladder: the glasses and the watch close up only, the hat at every rung
  fig.rung = 2;
  kitLadder(fig);
  assert.ok(K.small.length && K.small.every((m) => !m.visible));
  assert.ok(skinned.some((m) => !K.small.includes(m) && m.visible !== false), 'the hat far off');
  fig.rung = 0;
  kitLadder(fig);
  assert.ok(K.small.every((m) => m.visible));
  // a second figure dressed the same: the same buffers
  const fig2 = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig2.setLoadout(fullKit(undefined, { primary: 'none', gear: { face: 'glasses', acc: ['watch', 'ringL', 'necklace', 'earrings'], head: 'hat' } }));
  assert.ok(fig2.kitGear.shared, 'shared');
  const g1 = new Set(skinned.map((m) => m.geometry));
  assert.ok(fig2.kitGear.parts.filter((m) => m.isSkinnedMesh).every((m) => g1.has(m.geometry)), 'his kit\'s geometry the first figure\'s');
  // the trace materials his own (each figure's map)
  assert.ok(fig2.kitGear.traceMats[0] !== K.traceMats[0]);
});

test('an object from Objects worn at a point (dragged onto him in the Rig): placed, saved with the agent, read back', () => {
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  const gear = { worn: [{ object: 'kit/jewellery/watch', at: 'wristR', name: 'Watch' }, { object: 'kit/headgear/cap', at: 'head' }], face: 'reading', acc: ['watch'] };
  fig.setLoadout(fullKit(undefined, { primary: 'none', gear }));
  const K = fig.kitGear;
  const sk = K.parts.filter((m) => m.isSkinnedMesh);
  assert.ok(nearest(sk, pointAt(fig, 'wristR')) < 0.05, 'the watch at his right wrist too');
  assert.ok(K.objects.filter((x) => x === 'kit/jewellery/watch').length === 2);
  // saved with the agent, as a file, and read back: the same gear on him
  const A = normalizeAgent({ name: 'Reader', kit: fullKit(undefined, { primary: 'none', gear }) });
  const back = normalizeAgent(JSON.parse(JSON.stringify(A)));
  assert.deepEqual(normalizeGear(back.kit.gear), normalizeGear(gear));
  const fig2 = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig2.setLoadout(back.kit);
  assert.deepEqual([...fig2.kitGear.objects].sort(), [...K.objects].sort());
});

test('an edit of the hat in Objects is what he wears: the library\'s new revision read and him dressed again', async () => {
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  const E = JSON.parse(fs.readFileSync(LIB('kit/headgear/hat'), 'utf8'));
  // (the edited hat: a tall red crown 0.5 m high, as Objects saves it: rev + 1)
  let asked = 0;
  setWornLoader(async (id, level) => {
    asked++;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.5, 0.3).translate(0, 0.25, 0), new THREE.MeshStandardMaterial({ color: '#ff0000', name: 'Crown' })));
    void level;
    return g;
  });
  try {
    fig.setLoadout(fullKit(undefined, { primary: 'none', gear: { head: 'hat' } }));
    assert.ok(fig.kitGear.revs.includes('kit/headgear/hat@file'), 'first: its file');
    registerEntries([{ ...E, rev: (E.rev ?? 0) + 1, lod: null }]);
    for (let i = 0; i < 20 && !fig.kitGear.revs.includes(`kit/headgear/hat@${(E.rev ?? 0) + 1}`); i++) await new Promise((r) => setTimeout(r, 5));
    assert.ok(asked > 0, 'read from the library');
    assert.ok(fig.kitGear.revs.includes(`kit/headgear/hat@${(E.rev ?? 0) + 1}`), `dressed again: ${fig.kitGear.revs}`);
    const top = Math.max(...fig.kitGear.parts.filter((m) => m.isSkinnedMesh).map((m) => (m.geometry.computeBoundingBox(), m.geometry.boundingBox.max.y)));
    assert.ok(top > pointAt(fig, 'head').y + 0.45, `the tall crown on him: top ${top.toFixed(2)}`);
    assert.equal(wornParts('kit/headgear/hat').source, 'library');
  } finally {
    setWornLoader(null);
    unregisterEntry('kit/headgear/hat');
  }
});

test('the soldier\'s sunglasses: an object he wears by default, not his sculpt; his eyes under them', async () => {
  const fig = new OperatorFigure(assets({ soldierFace: true }), { zones: false, loadout: 'unarmed' });
  fig.setLoadout(fullKit(undefined, { primary: 'none' }));
  assert.ok(!fig.kitGear, 'no kit of his own');
  wearDefaultFace(fig);
  assert.ok(fig.faceWorn, 'his default face');
  assert.equal(fig.faceWorn.object, KIT_OBJECTS.face[DEFAULT_FACE].object);
  assert.equal(fig.glasses, true);
  assert.ok(fig.faceWorn.traceMats?.length);
  // a face chosen (none: bare-faced; clear glasses): the sunglasses off
  fig.setLoadout(fullKit(undefined, { primary: 'none', gear: { face: 'none' } }));
  kitLadder(fig);
  assert.ok(fig.faceWorn.parts.every((m) => !m.visible));
  assert.ok(!fig.glasses);
  fig.setLoadout(fullKit(undefined, { primary: 'none', gear: { face: 'glasses' } }));
  kitLadder(fig);
  assert.ok(fig.faceWorn.parts.every((m) => !m.visible) && fig.glasses === true);
  // the sculpt has no lenses any more (its id 7), and the soldier's face eyes of its own
  const { SC } = await import('../src/operator/sculpt.js');
  const src = fs.readFileSync(new URL('../src/operator/sculpt.js', import.meta.url), 'utf8');
  assert.ok(!/U\(gl,7\)/.test(src), 'no lenses sculpted');
  assert.ok(/eyes:name==='faceBare'\|\|name==='face'/.test(src), 'his eyes');
  void SC;
});

test('an attach point moved in Skeleton & IK: in the rig def (and its file on save), what he wears there moves with it', async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  const { mountRigWorkbenchPanel } = await import('../src/rig/rigWorkbenchPanel.js');
  const { useAttachPoints } = await import('../src/operator/kitGear.js');
  installFakeDom();
  const mem = new Map();
  const S = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig.setLoadout(fullKit(undefined, { primary: 'none', gear: { acc: ['watch'] } }));
  const old = pointAt(fig, 'wristL');
  const before = nearest(fig.kitGear.parts.filter((m) => m.isSkinnedMesh), old);
  const host = document.createElement('div');
  document.body.append(host);
  let told = null;
  const P = mountRigWorkbenchPanel({ host, storage: S, itemId: 'human', onAttach: (T) => ((told = T), useAttachPoints(T)) });
  assert.deepEqual(Object.keys(P.attachPoints()), ATTACH_KEYS);
  P.show('skeleton');
  // (FEAT-381: the attach points folded under ▸ Attach points in Skeleton & IK)
  P.skeletonFold('attach', true);
  assert.ok(P.panel.querySelectorAll('div').some((n) => n.getAttribute('data-attach') === 'wristL'), 'a row per point');
  const at = P.attachPoints().wristL.at;
  P.setAttachPoint('wristL', { at: [at[0], at[1] - 0.12, at[2]] });
  assert.ok(told && Math.abs(told.wristL.at[1] - (at[1] - 0.12)) < 1e-6);
  assert.ok(Math.abs(P.curRig().attach.wristL.at[1] - (at[1] - 0.12)) < 1e-6, 'kept on the rig');
  // the watch moved: no longer at the old point, at the new one
  const sk = fig.kitGear.parts.filter((m) => m.isSkinnedMesh);
  assert.ok(nearest(sk, pointAt(fig, 'wristL')) < 0.05, 'at the moved point');
  assert.ok(before < 0.05);
  assert.ok(nearest(sk, old) > before + 0.03, 'gone from the old one');
  const file = await P.saveToFile({ download: false });
  assert.ok(Math.abs(file.rigs.human.attach.wristL.at[1] - (at[1] - 0.12)) < 1e-6, 'saved into human.rig.json');
  useAttachPoints(null);
});
