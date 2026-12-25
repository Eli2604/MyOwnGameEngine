// WP-F198 (FEAT-198, the rest): the balaclava and the carnival and ritual masks, the riding boots, climbing shoes and
// sandals, the scabbard, the crutch, a spear's banner, the crossbow's string and his looks' jewellery are 📦 library
// objects, one copy, no longer built in code. Each was baked from the code that drew it (scripts/bakeWornGear.mjs); the
// figures look as before: test/wornGearRestGolden.json is what that code drew (recorded from it before it was deleted:
// each case's bounds in the bind pose, triangles and materials).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { REST, P, OperatorFigure } from '../src/operator/rig.js';
import { wearKitGear, weaponModel, jewelParts, wornPiece, GEAR_OBJECTS } from '../src/operator/kitGear.js';
import { KIT_OBJECTS, gearItems } from '../src/ai/agentKit.js';

const GOLDEN = JSON.parse(fs.readFileSync(new URL('./wornGearRestGolden.json', import.meta.url), 'utf8'));
const ENTRY = (id) => JSON.parse(fs.readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));

/** A figure's bones at their rest; his head's frame the identity (as the golden was recorded), or the figure's own (P.H). */
function fakeFig(realHead = false) {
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
  if (realHead) {
    // (operator/rig.js: the sculpted head's frame on the head bone)
    headFrame.position.set(...P.H.o).sub(REST.head);
    headFrame.rotation.set(P.rot.rx, P.rot.ry, 0, 'XYZ');
  }
  bones.head.add(headFrame);
  return { root, bones, headFrame, parts: {} };
}
const _v = new THREE.Vector3();
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
/** Everything drawn under root: its bounds (the triangles' points), triangles and materials (kind, colour, rough, side). */
function drawn(root) {
  root.updateMatrixWorld(true);
  const B = new THREE.Box3(), mats = new Set();
  let t = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry, Pa = g.attributes.position, n = g.index ? g.index.count : Pa.count;
    for (let i = 0; i < n; i++) B.expandByPoint(_v.fromBufferAttribute(Pa, g.index ? g.index.getX(i) : i).applyMatrix4(o.matrixWorld));
    t += tris(g);
    for (const m of [o.material].flat()) {
      const S = m.userData?.matSrc;
      mats.add(S ? [S.kind, new THREE.Color(S.opts?.color ?? 0xffffff).getHexString(), S.opts?.rough ?? '', S.opts?.side ?? ''].join(' ') : `${m.type} ${m.color?.getHexString?.()}`);
    }
  });
  return { min: B.min.toArray(), max: B.max.toArray(), tris: t, mats: [...mats].sort() };
}
/** The golden case's holders as one: their union and their triangles, their materials. */
function union(G) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], mats = new Set();
  let t = 0;
  for (const [k, H] of Object.entries(G)) {
    if (k.startsWith('_')) continue;
    for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], H.min[a])), (hi[a] = Math.max(hi[a], H.max[a]));
    t += H.tris;
    for (const m of H.mats) mats.add(m);
  }
  return { min: lo, max: hi, tris: t, mats: [...mats].sort() };
}
const close = (a, b, tol, what) => {
  for (let i = 0; i < 3; i++) assert.ok(a[i] === b[i] || Math.abs(a[i] - b[i]) <= tol, `${what}: ${a.map((x) => x.toFixed(4))} against ${b}`);
};
const same = (A, G, what, { mats = true } = {}) => {
  close(A.min, G.min, 2e-4, `${what} min`);
  close(A.max, G.max, 2e-4, `${what} max`);
  assert.equal(A.tris, G.tris, `${what}: its triangles`);
  if (mats) assert.deepEqual(A.mats, G.mats, `${what}: its materials`);
};

const GEAR = {
  balaclava: { gear: { face: 'balaclava' } }, carnival: { gear: { face: 'carnival' } }, carnivalBlue: { gear: { face: 'carnival', overColour: '#203a80' } }, ritual: { gear: { face: 'ritual' } },
  riding: { gear: { feet: 'riding' } }, climbing: { gear: { feet: 'climbing' } }, sandals: { gear: { feet: 'sandals' } },
  crutchL: { gear: { limbs: { legL: 'paralysed' }, crutch: true } }, crutchR: { gear: { limbs: { legR: 'paralysed' }, crutch: true } },
};
for (const k of ['dagger', 'shortsword', 'twoHander', 'sabre', 'rapier', 'wakizashi', 'longsword', 'katana', 'gladius', 'machete']) GEAR['scabbard:' + k] = { primary: k, gear: { sheath: 'hip' } };
GEAR['scabbard:katana:back'] = { primary: 'katana', gear: { sheath: 'back' } };
GEAR['scabbard:dagger:thigh'] = { primary: 'dagger', gear: { sheath: 'thigh' } };
// (no gear chosen with it: none, as before)
GEAR['scabbard:sabre:none'] = { primary: 'sabre', gear: { hand: 'right' } };

test('the balaclava, the masks, the footwear, the scabbard and the crutch from their files: as the code drew them', () => {
  for (const [k, kit] of Object.entries(GEAR)) {
    const f = fakeFig();
    const K = wearKitGear(f, kit);
    const G = GOLDEN[k];
    // (the ritual mask's wood where no canvas paints it (node): the code drew a plain paint there; a page paints both)
    same(drawn(f.root), union(G), k, { mats: k !== 'ritual' });
    assert.equal(!!K?.hidesHair, G._flags.hidesHair, `${k}: his hair`);
    assert.equal(!!K?.hidesFace, G._flags.hidesFace, `${k}: his face`);
    assert.equal(K?.sheath?.where ?? null, G._flags.sheath, `${k}: the sheath`);
    assert.equal(K?.crutch?.side ?? null, G._flags.crutch, `${k}: the crutch's hand`);
    assert.equal(K?.small.length ?? 0, G._flags.small, `${k}: small kit`);
  }
  const f = fakeFig();
  assert.deepEqual(drawn(f.root).mats, [], 'a bare figure');
  const rit = drawn((() => (wearKitGear(f, GEAR.ritual), f.root))());
  assert.deepEqual(rit.mats, ['bone e8e0cc  ', 'wood 8a5a32 0.7 '], 'the ritual mask its file\'s wood (node)');
});

test('each worn one is its library object (one copy), its pieces on the bones their names say', () => {
  const objs = (kit) => wearKitGear(fakeFig(), kit).objects;
  assert.ok(objs(GEAR.balaclava).includes('kit/headgear/balaclava'));
  assert.ok(objs(GEAR.carnival).includes('kit/headgear/carnival-mask'));
  assert.ok(objs(GEAR.ritual).includes('kit/headgear/ritual-mask'));
  for (const [k, id] of [['riding', 'kit/garments/riding-boots'], ['climbing', 'kit/garments/climbing-shoes'], ['sandals', 'kit/garments/sandals']]) {
    assert.ok(objs(GEAR[k]).includes(id), k);
    assert.equal(KIT_OBJECTS.feet[k].object, id);
  }
  for (const t of ['face', 'feet', 'jewel']) {
    for (const [k, I] of Object.entries(KIT_OBJECTS[t])) {
      if (I.at !== 'body') continue;
      const E = ENTRY(I.object);
      assert.ok(E.tags.includes('worn:body'), `${t} ${k}: fitted`);
      assert.equal(E.transform.pivot, 'origin', `${t} ${k}: in the bind pose`);
      for (const p of E.pieces) {
        const b = wornPiece(p.name).bone;
        assert.ok(REST[b] || b === 'headFrame', `${t} ${k}: ${p.name}'s bone`);
      }
    }
  }
  for (const id of Object.values(GEAR_OBJECTS)) assert.ok(ENTRY(id).pieces.length >= 2, id);
  // (their weights the objects' own, as the tables had them)
  const kg = (g) => Object.fromEntries(gearItems(g));
  assert.equal(kg({ face: 'balaclava' })['Balaclava'], 0.1);
  assert.equal(kg({ face: 'ritual' })['Ritual mask (carved wood, the whole face)'], 0.6);
  // (no code builds them any more)
  const src = fs.readFileSync(new URL('../src/operator/kitGear.js', import.meta.url), 'utf8');
  assert.ok(!/new THREE\.\w+Geometry\(/.test(src), 'kitGear.js makes no geometry');
  assert.ok(!/new THREE\.Line\(/.test(src), 'no line drawn for the crossbow\'s string');
});

test('a spear\'s banner and the crossbow\'s string: the banner its object in the gear\'s colour, the string a piece of the crossbow', () => {
  for (const [k, g] of [['weapon:bannerSpear', weaponModel('bannerSpear', { banner: '#1d6b2a' })], ['weapon:bannerSpearDefault', weaponModel('bannerSpear')], ['weapon:spear', weaponModel('spear')]]) {
    const root = new THREE.Group();
    root.add(g);
    same(drawn(root), union(GOLDEN[k]), k);
  }
  const g = weaponModel('crossbow');
  const root = new THREE.Group();
  root.add(g);
  const A = drawn(root), G = union(GOLDEN['weapon:crossbow']);
  // (as the code drew it, but its prod laid across the stock's deck: WP-XBOW, no longer standing 0.3 m over it)
  close(A.min, G.min, 2e-4, 'crossbow min');
  close(A.max, [G.max[0], G.max[1], 0.038], 2e-4, 'crossbow max');
  // (the line's three points: its two runs now thin cords from the prod's tips to the latch)
  const str = [];
  g.traverse((m) => m.isMesh && m.material.userData?.matSrc?.kind === 'rope' && str.push(m));
  assert.equal(str.length, 1, 'the string drawn');
  const sb = drawn(str[0]);
  const L = GOLDEN['weapon:crossbow']._lines[0];
  assert.equal(L.col, '#e8e2d0');
  close(sb.min, [-0.3, 0.2, 0.011], 0.003, 'the string\'s reach');
  close(sb.max, [0.3, 0.403, 0.031], 0.003, 'the string\'s reach');
  assert.equal(A.tris, G.tris + sb.tris, 'the crossbow\'s triangles and the string\'s');
  assert.deepEqual(sb.mats, ['rope e8e2d0  ']);
  assert.ok(ENTRY('kit/weapons/crossbow').pieces.some((p) => p.name === 'String'));
});

test('his looks\' jewellery: objects on his bones in his looks\' metal; the kit\'s own necklace, earrings and ring where it has them', () => {
  // (in figure space: hung on a figure's bones, his head's frame his sculpted head's)
  const placed = (kind, metal) => {
    const f = fakeFig(true);
    const J = jewelParts([kind], metal);
    for (const { bone, mesh } of J) (bone === 'headFrame' ? f.headFrame : f.bones[bone]).add(mesh);
    assert.ok(J.every((j) => !j.mesh.castShadow), `${kind}: no shadow`);
    return { D: drawn(f.root), J };
  };
  // the code's own shapes, baked: the same to the 0.2 mm
  for (const metal of ['gold', 'silver'])
    for (const kind of ['chain', 'studs', 'bracelet', 'nose', 'brow', 'lip']) {
      const { D, J } = placed(kind, metal);
      same(D, GOLDEN[`jewel:${kind}:${metal}`], `${kind} (${metal})`);
      assert.deepEqual([...new Set(J.map((j) => j.bone))], [...new Set(GOLDEN[`jewel:${kind}:${metal}`].bones)], `${kind}: its bone`);
    }
  // the kit's necklace, earrings and ring (one copy): where the looks' were, within a centimetre and a half; their metal
  // parts in his looks' metal, the ring's stone its own
  for (const kind of ['necklace', 'earrings', 'ring', 'ringR']) {
    const { D, J } = placed(kind, 'silver');
    const G = GOLDEN[`jewel:${kind}:silver`];
    close(D.min, G.min, 0.015, `${kind} min`);
    close(D.max, G.max, 0.015, `${kind} max`);
    assert.ok(D.mats.includes('silver ffffff  '), `${kind}: silver`);
    assert.equal(J[0].object, KIT_OBJECTS.acc[kind === 'ring' ? 'ringL' : kind]?.object ?? KIT_OBJECTS.acc.ringR.object, `${kind}: the kit's object`);
  }
});

test('the figure wears them: setJewellery hangs the objects, again for another set; none at all', async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  const doc = installFakeDom();
  const mk = doc.createElement.bind(doc);
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
  globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
  globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
  const { loadOperatorAssets } = await import('../src/operator/rig.js');
  const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
  const fig = new OperatorFigure(A, { zones: false });
  fig.setJewellery(['earrings', 'nose', 'ring']);
  assert.deepEqual(fig.jewelObjects, ['kit/jewellery/earrings', 'kit/jewellery/nose-ring', 'kit/jewellery/ring']);
  const parents = new Set(fig.jewels.userData.parts.map((m) => m.parent));
  assert.ok(parents.has(fig.headFrame) && parents.has(fig.bones.head) && parents.has(fig.bones.handL), 'on his head\'s frame, head and hand');
  fig.jewels.visible = false;
  assert.ok(fig.jewels.userData.parts.every((m) => !m.visible));
  const was = fig.jewels.userData.parts;
  fig.setJewellery('chain, studs');
  assert.ok(was.every((m) => !m.parent), 'the old ones off');
  assert.equal(fig.jewels.userData.parts.length, 2);
  fig.setJewellery(null);
  assert.equal(fig.jewels, null);
  assert.equal(fig.jewelObjects, null);
});
