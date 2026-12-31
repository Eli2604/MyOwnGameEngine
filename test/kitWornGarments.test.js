// WP-D (FEAT-198/204): the kit's cloth over the armour (a cloak, a mantle, a surcoat, a tabard) and the hood are 📦
// library garments (kit/garments/*, kit/headgear/hood: their patterns' drapes, baked by scripts/bakeWornGear.mjs), worn
// through the garment fit (operator/garmentWear.js), no longer draped in code on him (operator/clothFigure.js
// drapedPiece). They hang where the code's drape hung (its bounds, its triangles), stand off his armour, take his kit's
// colour, and their loose cloth is simulated close up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { OperatorFigure, operatorClips, solve, pose0, weaponKit, P, BI } from '../src/operator/rig.js';
import { wearKitGear, kitClothPattern } from '../src/operator/kitGear.js';
import { clearGarmentFits } from '../src/operator/garmentWear.js';
import { setWornLoader } from '../src/operator/wornObjects.js';
import { registerEntries } from '../src/objects/modelLibrary.js';
import { drapeGarment } from '../src/sim/clothDrape.js';
import { KIT_GARMENTS } from '../src/ai/agentKit.js';

const LIB = (id) => new URL(`../public/library/objects/${id}/entry.json`, import.meta.url);
const ENTRY = (id) => JSON.parse(fs.readFileSync(LIB(id), 'utf8'));
// (the library's entries known, as the editor registers them at start; their parts read from their files)
registerEntries([...Object.values(KIT_GARMENTS.over), ...Object.values(KIT_GARMENTS.overPlate), ...Object.values(KIT_GARMENTS.head)].map(ENTRY));
setWornLoader(async () => null);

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
/** A figure's assets without the sculpt (test/garmentTransfer.test.js's). */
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
const boxOf = (pos, B = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]) => {
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) (B[0][k] = Math.min(B[0][k], pos[i + k])), (B[1][k] = Math.max(B[1][k], pos[i + k]));
  return B;
};
/** What the kit hung on him of a garment: its near (or only) meshes' bind-pose bounds and triangles. */
function worn(fig, id) {
  const g = fig.kitGear.garments.find((x) => x.id === id);
  assert.ok(g, `${id} worn`);
  const meshes = g.near.length ? g.near : fig.kitGear.parts.filter((m) => m.userData.garment === id);
  const B = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  let tris = 0;
  for (const m of meshes) (boxOf(m.geometry.attributes.position.array, B), (tris += m.geometry.index.count / 3));
  return { g, meshes, B, tris };
}
/** What the code drew before (operator/clothFigure.js drapedPiece: its drape, off its armour; as draped before FEAT-353's welded seams). */
const oldDrape = (k, thick = 0) => drapeGarment(kitClothPattern(k), { off: (k === 'hood' ? 0.012 : 0.016) + thick, h: 0.03, steps: 60, weld: false });

test('the cloth over the armour and the hood: library garments, hung where the code draped them', () => {
  clearGarmentFits();
  for (const k of ['cloak', 'mantle', 'surcoat', 'tabard', 'hood']) {
    const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
    const id = k === 'hood' ? KIT_GARMENTS.head.hood : KIT_GARMENTS.over[k];
    wearKitGear(fig, { gear: k === 'hood' ? { head: 'hood' } : { over: k } });
    const W = worn(fig, id);
    const D = oldDrape(k);
    const B0 = boxOf(D.pos);
    assert.equal(W.tris, D.idx.length / 3, `${k}: the drape's triangles`);
    let dev = 0;
    for (let s = 0; s < 2; s++) for (let a = 0; a < 3; a++) dev = Math.max(dev, Math.abs(W.B[s][a] - B0[s][a]));
    if (process.env.WP_D_DEV) console.log(k, 'bounds off by', dev.toFixed(4), 'm');
    for (let s = 0; s < 2; s++) for (let a = 0; a < 3; a++) assert.ok(Math.abs(W.B[s][a] - B0[s][a]) < 0.005, `${k}: its bounds ${JSON.stringify(W.B)} against the code's ${JSON.stringify(B0)}`);
    // (skinned to his bones, his cloth's attributes; one copy: the library's object)
    for (const m of W.meshes) assert.ok(m.isSkinnedMesh && m.skeleton === fig.skel && m.geometry.attributes.aCl && m.geometry.attributes.aSeam);
    assert.ok(fig.kitGear.objects.includes(id));
    // (his own clothes not cut away under it: a tabard's open sides, a cloak's back)
    assert.equal(fig.kitGear.cover, undefined, `${k}: nothing of his cut`);
  }
});

test('the kit\'s colour on its cloth; his armour under it pushes it out; its loose cloth live close up; off again', () => {
  clearGarmentFits();
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  wearKitGear(fig, { gear: { over: 'cloak', overColour: '#204060' } });
  const W = worn(fig, KIT_GARMENTS.over.cloak);
  assert.ok(W.g.mats.length && W.g.mats.every((m) => m.color.getHexString() === '204060'), `the kit's colour: ${W.g.mats.map((m) => m.color.getHexString())}`);
  // (a cloak's hem loose: simulated at the close rung, operator/garmentWear.js stepGarments)
  assert.ok(W.g.live.length > 0, 'its loose cloth live');
  assert.ok(W.meshes.every((m) => m.userData.clothLike), 'cloth to kitCover');
  // a surcoat over a breastplate stands further out in front than over nothing
  const bare = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  wearKitGear(bare, { gear: { over: 'surcoat' } });
  const plate = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  wearKitGear(plate, { gear: { over: 'surcoat', armour: ['breastplate'] } });
  const zb = worn(bare, KIT_GARMENTS.over.surcoat).B[1][2], zp = worn(plate, KIT_GARMENTS.overPlate.surcoat).B[1][2];
  assert.ok(zp > zb + 0.015, `over the breastplate ${zp.toFixed(3)} against ${zb.toFixed(3)}`);
  // off again: nothing of it left on him
  wearKitGear(fig, { gear: {} });
  let left = 0;
  fig.group.traverse((m) => m.userData?.garment && left++);
  assert.equal(left, 0);
});

test('over his armour: as the code draped it off the armour (its thickness, the breastplate\'s shape)', () => {
  clearGarmentFits();
  // (operator/kitGear.js's breastplate as a distance, as the old drape hung the surcoat over it)
  const BREAST = (p) => {
    const qx = Math.abs(p[0]) - 0.2 + 0.03, qy = Math.abs(p[1] - 1.3) - 0.2 + 0.03, qz = Math.abs(p[2] - 0.005) - 0.16 + 0.03;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - 0.03;
  };
  for (const [k, armour, thick, breast] of [['surcoat', ['gambeson', 'mail', 'breastplate'], 0.04, true], ['cloak', ['breastplate'], 0.04, true], ['cloak', ['gambeson', 'mail'], 0.024, false], ['tabard', ['gambeson'], 0.018, false]]) {
    const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
    wearKitGear(fig, { gear: { over: k, armour } });
    // (over a breastplate: the one draped over it)
    const W = worn(fig, (breast ? KIT_GARMENTS.overPlate : KIT_GARMENTS.over)[k]);
    const D = drapeGarment(kitClothPattern(k), { off: 0.016 + thick, extra: breast ? BREAST : undefined, h: 0.03, steps: 60, weld: false });
    const B0 = boxOf(D.pos);
    let dev = 0;
    for (let s = 0; s < 2; s++) for (let a = 0; a < 3; a++) dev = Math.max(dev, Math.abs(W.B[s][a] - B0[s][a]));
    if (process.env.WP_D_DEV) console.log(k, 'over', armour.join('+'), 'bounds off by', dev.toFixed(4), 'm');
    // (over a breastplate the one draped over it: as close as bare; over softer layers the fit stands it off along
    // its normals, the hem not drawn up by the thicker body as the drape drew it: ≤ 2.5 cm)
    assert.ok(dev < (breast ? 0.005 : 0.025), `${k} over ${armour}: ${JSON.stringify(W.B)} against the code's ${JSON.stringify(B0)}`);
  }
});

test('the files: garments made on the bind pose, their pattern\'s place kept as their uv', () => {
  for (const id of [...Object.values(KIT_GARMENTS.over), ...Object.values(KIT_GARMENTS.overPlate), KIT_GARMENTS.head.hood]) {
    const E = ENTRY(id);
    assert.equal(E.garment.fit, 'cloth', id);
    assert.equal(E.garment.source.pose, 'bind', id);
    assert.ok(E.garment.ease >= 0.5, `${id}: it hangs as it was draped`);
    assert.ok(E.tags.includes('garment'), id);
  }
});
