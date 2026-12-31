// FEAT-198 (PLAN3 GU, the rest): the armour, the great helm, the gas mask, the shields, the belt, the harness and the
// chalk bag a figure wears are the 📦 library's objects, one copy, no longer kitGear's primitives. Each was baked from
// the code that drew it (its pieces in the same place to the 0.1 mm, the same triangles: test/kitWornGolden.json,
// recorded from that code before it was deleted); fitted ones hang each piece on the bone its name says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { REST, OperatorFigure, operatorClips, solve, pose0, weaponKit, P, BI } from '../src/operator/rig.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fullKit } from '../src/ai/loadout.js';
import { wearKitGear, shieldModel, wornPiece, SHIELD_OBJECTS } from '../src/operator/kitGear.js';
import { KIT_OBJECTS, SHIELD_KINDS, ARMOUR_METALS } from '../src/ai/agentKit.js';
import { setWornLoader } from '../src/operator/wornObjects.js';
import { registerEntries, unregisterEntry } from '../src/objects/modelLibrary.js';

const GOLDEN = JSON.parse(fs.readFileSync(new URL('./kitWornGolden.json', import.meta.url), 'utf8'));
const LIB = (id) => new URL(`../public/library/objects/${id}/entry.json`, import.meta.url);

/** A figure's bones at their rest (the bind pose), flat: what the kit hangs its pieces on. */
function fakeFig() {
  const root = new THREE.Group();
  const bones = {};
  for (const [k, v] of Object.entries(REST)) {
    const b = new THREE.Object3D();
    b.name = k;
    b.position.copy(v);
    root.add(b);
    bones[k] = b;
  }
  const headFrame = new THREE.Object3D();
  headFrame.name = 'headFrame';
  bones.head.add(headFrame);
  return { root, bones, headFrame, parts: {} };
}
const _v = new THREE.Vector3();
/** A mesh's triangles' bounds (its index's points: a file's region shares its level's points). */
function boxOf(o, B = new THREE.Box3()) {
  o.updateWorldMatrix(true, false);
  const g = o.geometry, P = g.attributes.position, n = g.index ? g.index.count : P.count;
  for (let i = 0; i < n; i++) B.expandByPoint(_v.fromBufferAttribute(P, g.index ? g.index.getX(i) : i).applyMatrix4(o.matrixWorld));
  return B;
}
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
/** What the kit hung on each bone's holder (its bone, small): bounds in the bind pose and triangles. */
function holders(f) {
  f.root.updateMatrixWorld(true);
  const out = {};
  f.root.traverse((o) => {
    if (!o.isMesh) return;
    let h = o.parent;
    while (h && !/^kit:/.test(h.name ?? '')) h = h.parent;
    const R = (out[h ? h.name.slice(4) : 'other'] ??= { box: new THREE.Box3(), tris: 0, mats: new Set() });
    boxOf(o, R.box);
    R.tris += tris(o.geometry);
    R.mats.add(o.material);
  });
  return out;
}
const close = (a, b, tol, what) => {
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(a[i] - b[i]) <= tol, `${what}: ${a} against ${b}`);
};
const GEARS = {
  gambeson: { armour: ['gambeson'] }, mail: { armour: ['mail'] }, mailHat: { armour: ['mail'], head: 'hat' }, lamellar: { armour: ['lamellar'] },
  breastplate: { armour: ['breastplate'] }, plateArms: { armour: ['plateArms'] }, plateLegs: { armour: ['plateLegs'] },
  greatHelm: { head: 'greatHelm' }, belt: { acc: ['belt'] }, harness: { acc: ['harness'] }, chalkBag: { acc: ['chalkBag'] },
};

test('the armour, the great helm, the belt, the harness and the chalk bag drawn from their files are what the code drew', () => {
  for (const [k, gear] of Object.entries(GEARS)) {
    const f = fakeFig();
    const K = wearKitGear(f, { gear });
    const H = holders(f);
    assert.deepEqual(Object.keys(H).sort(), Object.keys(GOLDEN[k]).sort(), `${k}: the same bones (and small kit)`);
    for (const [h, G] of Object.entries(GOLDEN[k])) {
      close(H[h].box.min.toArray(), G.min, 0.0005, `${k} ${h} min`);
      close(H[h].box.max.toArray(), G.max, 0.0005, `${k} ${h} max`);
      assert.equal(H[h].tris, G.tris, `${k} ${h}: its triangles`);
    }
    // (each a library object he wears: one copy)
    for (const a of gear.armour ?? []) assert.ok(K.objects.includes(KIT_OBJECTS.armour[a].object), a);
  }
});

test('the shields and the gas mask from their files: the same shapes', () => {
  for (const kind of Object.keys(SHIELD_OBJECTS)) {
    const g = shieldModel({ shield: kind });
    g.updateMatrixWorld(true);
    const B = new THREE.Box3();
    let t = 0;
    g.traverse((o) => o.isMesh && (boxOf(o, B), (t += tris(o.geometry))));
    const G = GOLDEN['shield:' + kind];
    close(B.min.toArray(), G.min, 0.0005, kind);
    close(B.max.toArray(), G.max, 0.0005, kind);
    assert.equal(t, G.tris, kind);
    assert.equal(g.userData.kg, SHIELD_KINDS[kind].kg);
    // its face painted by the gear (a paint over the file's look; the riot shield's its own clear one)
    const face = g.children.find((m) => m.name === 'Shield face');
    assert.ok(face?.material, `${kind}: its face`);
    if (kind !== 'riot') assert.equal(face.material.userData.matSrc.kind, 'paint', kind);
    else assert.ok(face.material.transparent, 'the riot shield clear');
  }
  const f = fakeFig();
  OperatorFigure.prototype.setMask.call(f, true);
  f.root.updateMatrixWorld(true);
  const B = new THREE.Box3();
  let t = 0;
  f.gasMask.traverse((o) => o.isMesh && (boxOf(o, B), (t += tris(o.geometry))));
  close(B.min.toArray(), GOLDEN.gasMask.min, 0.0005, 'gas mask');
  close(B.max.toArray(), GOLDEN.gasMask.max, 0.0005, 'gas mask');
  assert.equal(t, GOLDEN.gasMask.tris);
  assert.equal(f.gasMask.parent, f.headFrame);
});

test('fitted pieces: each on the bone its name says; the coif under a helm only; his kit\'s metal on the plate', () => {
  assert.deepEqual(wornPiece('Vambrace L @foreArmL'), { label: 'Vambrace L', bone: 'foreArmL', small: false });
  assert.deepEqual(wornPiece('Buckle @hips (small)'), { label: 'Buckle', bone: 'hips', small: true });
  assert.deepEqual(wornPiece('Helm'), { label: 'Helm', bone: null, small: false });
  for (const [k, I] of Object.entries(KIT_OBJECTS.armour)) {
    const E = JSON.parse(fs.readFileSync(LIB(I.object), 'utf8'));
    assert.ok(E.tags.includes('worn:body'), k);
    for (const p of E.pieces) assert.ok(REST[wornPiece(p.name).bone] || wornPiece(p.name).bone === 'headFrame', `${k}: ${p.name}'s bone`);
    assert.ok(E.parts.some((p) => p.phys?.role === 'armour'), `${k}: armour parts (its stop, FEAT-198 e)`);
  }
  // the coif: under no helm, not under a hat
  const bare = wearKitGear(fakeFig(), { gear: { armour: ['mail'] } });
  assert.ok(bare.hidesHair);
  const hat = wearKitGear(fakeFig(), { gear: { armour: ['mail'], head: 'hat' } });
  assert.ok(!hat.hidesHair);
  // the breastplate in bronze, the great helm in his metal, its eye slits dark: the kit's choice over the file's look
  const f = fakeFig();
  wearKitGear(f, { gear: { armour: ['breastplate'], head: 'greatHelm', metal: 'bronze' } });
  const H = holders(f);
  const bronze = new THREE.Color(ARMOUR_METALS.bronze.colour);
  assert.ok([...H.chest.mats].every((m) => m.color.equals(bronze)), 'the breastplate bronze');
  const head = [...H.headFrame.mats];
  assert.ok(head.some((m) => m.color.equals(bronze)) && head.some((m) => m.userData.matSrc?.kind === 'rubber'), 'the helm bronze, its slits dark');
  assert.ok(f.kitGear.hidesFace, 'the great helm hides his face');
});

test('an edit of the breastplate in Objects is what he wears (one copy)', async () => {
  const id = KIT_OBJECTS.armour.breastplate.object;
  const E = JSON.parse(fs.readFileSync(LIB(id), 'utf8'));
  // (the edited one: its breastplate a box a metre wide on his chest bone, as Objects saves it, rev + 1)
  setWornLoader(async () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 0.3, 0.3).translate(0, 1.3, 0), new THREE.MeshStandardMaterial({ name: 'Breastplate @chest', metalness: 1 })));
    return g;
  });
  try {
    const f = fakeFig();
    wearKitGear(f, { gear: { armour: ['breastplate'] } });
    assert.ok(f.kitGear.revs.includes(`${id}@file`));
    registerEntries([{ ...E, rev: (E.rev ?? 0) + 1, lod: null }]);
    for (let i = 0; i < 40 && !f.kitGear.revs.includes(`${id}@${(E.rev ?? 0) + 1}`); i++) await new Promise((r) => setTimeout(r, 5));
    assert.ok(f.kitGear.revs.includes(`${id}@${(E.rev ?? 0) + 1}`), `dressed again: ${f.kitGear.revs}`);
    const H = holders(f);
    assert.ok(H.chest.box.max.x > 0.49 && H.chest.box.min.y > 1.14, `the wide plate on his chest: ${H.chest.box.min.toArray()} ${H.chest.box.max.toArray()}`);
    assert.ok(!H.hips, 'the fauld gone with the edit');
  } finally {
    setWornLoader(null);
    unregisterEntry(id);
  }
});

/* (a figure with stand-in assets, as test/wornGear.test.js makes one) */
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
test('on a figure: the armour skinned to his bones, one mesh a stuff, the same buffers for two dressed alike', () => {
  const kit = fullKit(undefined, { primary: 'none', gear: { armour: ['mail', 'plateArms', 'plateLegs'], head: 'greatHelm', acc: ['belt'] } });
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig.setLoadout(kit);
  const K = fig.kitGear;
  const sk = K.parts.filter((m) => m.isSkinnedMesh);
  assert.ok(sk.length >= 2 && sk.length <= 8, `one skinned mesh a stuff: ${sk.length}`);
  // (the plate on his shins moves with his shins: some vertices bound to each shin bone)
  const bones = new Set();
  for (const m of sk) {
    const si = m.geometry.attributes.skinIndex;
    for (let i = 0; i < si.count; i++) bones.add(fig.skel.bones[si.getX(i)]?.name);
  }
  for (const b of ['chest', 'hips', 'upperArmL', 'foreArmR', 'handL', 'thighR', 'shinL', 'footR']) assert.ok([...bones].some((n) => n === b || n?.endsWith(b)), `on ${b}: ${[...bones]}`);
  const fig2 = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig2.setLoadout(kit);
  assert.ok(fig2.kitGear.shared, 'shared');
  const g1 = new Set(sk.map((m) => m.geometry));
  assert.ok(fig2.kitGear.parts.filter((m) => m.isSkinnedMesh).every((m) => g1.has(m.geometry)), 'the first figure\'s buffers');
});
