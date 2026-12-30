import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// FEAT-368 (WP-JEWEL3, the user's answers 339 and 341 of 2026-12-30): several different rings worn at once, one on each
// finger, kept in his looks, drawn and set in the pickers; a necklace, bracelet or arm band worn over his clothes (laid on
// their outer surface, never hidden by them) or under them (tucked: hidden where they cover him), each piece its own way
// (an entry's '~over' / '~under', else its kind's: src/files/rules/headJewellery.json layers); old saves read as before.

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const HJ = await import('../src/sim/headJewellery.js');
const { normalizeJewellery, withJewel, withJewelLayer, jewelEntry, jewelLayer, jewelOfKind, jewelObjectId, jewelProfile, liftOver, JEWEL_LAYERS } = HJ;
const { wearJewellery, jewelsUnder } = await import('../src/operator/kitGear.js');
const { bodyPointFrame } = await import('../src/operator/headJewels.js');
const { REST, jewelMeshes } = await import('../src/operator/rig.js');
const { normalizeAgent } = await import('../src/ai/agents.js');

const ACROSS = { y: ['z', 'x'], z: ['x', 'y'] };
/** A sleeve or a collar: a round of cloth about a point's axis (radius r, along the axis a0..a1), its vertices in bind space. */
function tube(F, axis, r, a0 = -0.03, a1 = 0.03) {
  const [u, v] = ACROSS[axis], out = [];
  for (let a = a0; a <= a1 + 1e-9; a += 0.004) {
    for (let k = 0; k < 96; k++) {
      const t = (2 * Math.PI * k) / 96, q = { x: 0, y: 0, z: 0 };
      q[u] = r * Math.cos(t);
      q[v] = r * Math.sin(t);
      q[axis] = a;
      for (let i = 0; i < 3; i++) out.push(F.at[i] + q.x * F.x[i] + q.y * F.y[i] + q.z * F.z[i]);
    }
  }
  return new Float32Array(out);
}
/** A figure's stand-in: his bones (at his bind pose's places), his garments' cover and drapes. */
function figure({ cover = null, items = [] } = {}) {
  const bones = {};
  for (const b of ['chest', 'neck', 'foreArmL', 'foreArmR', 'handL', 'handR', 'upperArmL', 'upperArmR']) bones[b] = Object.assign(new THREE.Object3D(), { name: b });
  return { bones, headFrame: new THREE.Object3D(), kitGear: null, parts: {}, lod: [], cloth: cover ? { cover, bare: true, on: true, mode: 'patterns', items } : null };
}
/** A piece's vertices in bind space as it is drawn (its meshes on their bones, the bones at rest). */
function bindVerts(meshes) {
  const out = [];
  for (const m of meshes) {
    m.updateMatrix();
    const pos = m.geometry.getAttribute('position'), rest = REST[m.parent.name], v = new THREE.Vector3();
    const a = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrix).add(rest);
      a.set([v.x, v.y, v.z], i * 3);
    }
    out.push(a);
  }
  return out;
}
const COTTON = { mat: 'cotton' }, HALF = 0.8 / 2000;
const SHIRT = { trunk: [0.9, 1.47], arms: [-1, 2.1], legs: [0, 0], feet: 0 };

test('three different rings on three fingers: kept in his list and his agent file, drawn each on its finger, set in the pickers', async () => {
  let L = withJewel(null, 'finger', 'ring-band', 'indexL1');
  L = withJewel(L, 'finger', 'ring-signet', 'middleL1');
  L = withJewel(L, 'finger', 'ring-stone', 'ringL1');
  assert.deepEqual(L, ['ring-band@indexL1', 'ring-signet@middleL1', 'ring-stone']);
  // (and a ring on the other hand, two on one finger's segments; one place one ring: the last given wins)
  assert.deepEqual(normalizeJewellery([...L, 'ring-thumb@thumbR1', 'ring-band@indexL2', 'ring-stack@indexL1']), ['ring-stack@indexL1', 'ring-signet@middleL1', 'ring-stone', 'ring-thumb@thumbR1', 'ring-band@indexL2']);
  assert.deepEqual(normalizeAgent({ name: 'Ringed', kind: 'human', looks: { jewellery: L } }).looks.jewellery, L, 'his agent file keeps all three');
  assert.equal(jewelOfKind(L, 'finger', 'middleL1'), 'ring-signet@middleL1');
  // (drawn: each its own model on its own finger's bone)
  const J = jewelMeshes(L, null, null);
  const at = Object.fromEntries(['ring-band', 'ring-signet', 'ring-stone'].map((id) => [id, [...new Set(J.filter((j) => j.object === jewelObjectId(id)).map((j) => j.mesh.userData.digit?.bone))]]));
  assert.deepEqual(at, { 'ring-band': ['indexL1'], 'ring-signet': ['middleL1'], 'ring-stone': ['ringL1'] });
  assert.ok(J.every((j) => j.bone === 'handL'));
  // (the pickers: a ring set at each place, the worn ones listed, one taken off, the Where list showing each one's)
  // (the fake page for the pickers only: the figures' tests after it keep the canvas stand-in)
  const { installFakeDom } = await import('./fakeDom.js');
  const page = globalThis.document;
  installFakeDom();
  const { jewelPickers } = await import('../src/rig/headJewelPanel.js');
  const looks = {};
  const box = jewelPickers({ looks: () => looks, setLook: (k, v) => (v === undefined ? delete looks[k] : (looks[k] = v)) });
  const q = (id) => box.querySelector(`[data-id="${id}"]`);
  const where = q('hj-finger-at'), ring = q('hj-finger');
  for (const [p, id] of [['indexL1', 'ring-band'], ['middleL1', 'ring-signet'], ['ringL1', 'ring-stone']]) {
    where.value = p;
    where.dispatch('change');
    ring.value = id;
    ring.dispatch('change');
  }
  assert.deepEqual(looks.jewellery, L, 'three rings set in the pickers');
  assert.equal(q('hj-finger-worn').querySelectorAll('button.hjAt').length, 3, 'all three listed');
  where.value = 'indexL1';
  where.dispatch('change');
  assert.equal(ring.value, 'ring-band');
  q('hj-finger-off-middleL1').click();
  assert.deepEqual(looks.jewellery, ['ring-band@indexL1', 'ring-stone']);
  assert.equal(q('hj-finger-worn').querySelectorAll('button.hjAt').length, 2);
  // (a layer for necklaces, bracelets and arm bands, none for rings)
  assert.ok(q('hj-neck-layer') && q('hj-wrist-layer') && q('hj-arm-layer') && !q('hj-finger-layer'));
  q('hj-neck').value = 'neck-pendant';
  q('hj-neck').dispatch('change');
  q('hj-neck-layer').value = 'under';
  q('hj-neck-layer').dispatch('change');
  assert.deepEqual(looks.jewellery, ['ring-band@indexL1', 'ring-stone', 'neck-pendant~under']);
  globalThis.document = page;
});

test('the layers: necklaces over the clothes, bracelets and arm bands under, each piece its own way; rings and the head\'s none', () => {
  assert.equal(jewelLayer('neck-pendant'), 'over');
  assert.equal(jewelLayer('neck-choker'), 'over');
  assert.equal(jewelLayer('chain'), 'over', 'the kit\'s old chain too');
  assert.equal(jewelLayer('wrist-cuff@wristR'), 'under');
  assert.equal(jewelLayer('arm-band'), 'under');
  assert.equal(jewelLayer('neck-pendant~under'), 'under');
  assert.equal(jewelLayer('wrist-cuff@wristR:silver~over'), 'over');
  assert.equal(jewelLayer('ring-band'), null);
  assert.equal(jewelLayer('ear-hoop-large'), null);
  assert.deepEqual(jewelEntry('wrist-cuff@wristR:silver~over'), { id: 'wrist-cuff', point: 'wristR', metal: 'silver', layer: 'over' });
  assert.deepEqual(jewelEntry('ring-band~over'), { id: 'ring-band', point: null, metal: null }, 'a ring has no layer');
  assert.deepEqual(withJewelLayer(['neck-pendant', 'wrist-cuff@wristR', 'wrist-bangle'], 'wrist', 'wristR', 'over'), ['neck-pendant', 'wrist-cuff@wristR~over', 'wrist-bangle']);
  assert.deepEqual(withJewelLayer(['neck-pendant~under'], 'neck', null, ''), ['neck-pendant'], 'its kind\'s way again');
  // (another model in its place worn the same way; the kit's old ids with a layer, once)
  assert.deepEqual(withJewel(['neck-pendant~under'], 'neck', 'neck-chain'), ['neck-chain~under']);
  assert.deepEqual(normalizeJewellery(['chain', 'chain~under', 'ring']), ['chain~under', 'ring']);
  assert.deepEqual(normalizeAgent({ name: 'Tucked', kind: 'human', looks: { jewellery: 'neck-pendant~under, chain~under, wrist-cuff@wristR~over' } }).looks.jewellery, ['neck-pendant~under', 'chain~under', 'wrist-cuff@wristR~over']);
  for (const k of ['neck', 'wrist', 'arm']) assert.ok(['over', 'under'].includes(JEWEL_LAYERS.kinds[k]) && JEWEL_LAYERS.axis[k], k);
});

test('a necklace over a shirt lies on the cloth at the chest, outside it all round; tucked under it, hidden', () => {
  const F = bodyPointFrame('neck');
  const shirt = { g: COTTON, D: { pos: tube(F, 'y', 0.08) } };
  const fig = figure({ cover: SHIRT, items: [shirt] });
  const J = wearJewellery(fig, ['neck-pendant'], 'silver', null);
  const parts = J.userData.parts;
  assert.ok(parts.length && parts.every((m) => m.visible && !m.userData.under), 'over the shirt: shown');
  const s = parts[0].userData.lift;
  assert.ok(s > 1 && s <= JEWEL_LAYERS.lift.max, `widened onto the cloth (${s})`);
  // (its every bearing outside the cloth's outer face; the chest's (the frame's +z) too)
  const P = jewelProfile(bindVerts(parts), F, 'y', 24), C = jewelProfile([shirt.D.pos], F, 'y', 24);
  // (moved forward or back as well as widened: measured about the neck's point, outside the cloth's middle at least)
  for (let b = 0; b < 24; b++) if (P.r[b] > 0) assert.ok(P.r[b] > C.r[b], `bearing ${b}: ${P.r[b].toFixed(4)} over ${C.r[b].toFixed(4)}`);
  const front = Math.max(...bindVerts(parts).flatMap((a) => Array.from({ length: a.length / 3 }, (_, i) => (a[i * 3] - F.at[0]) * F.z[0] + (a[i * 3 + 1] - F.at[1]) * F.z[1] + (a[i * 3 + 2] - F.at[2]) * F.z[2])));
  assert.ok(front >= 0.08 + HALF, `the pendant at the chest outside the shirt (${front.toFixed(4)} m)`);
  // (no shirt: as made)
  const bare = figure();
  const B = wearJewellery(bare, ['neck-pendant'], 'silver', null);
  assert.ok(B.userData.parts.every((m) => m.visible && Math.abs(m.scale.x - 1) < 1e-9 && m.userData.lift === 1));
  // (tucked: under the shirt's cover, hidden, not widened)
  const T = wearJewellery(figure({ cover: SHIRT, items: [shirt] }), ['neck-pendant~under'], 'silver', null);
  assert.ok(T.userData.parts.every((m) => !m.visible && m.userData.under), 'tucked under the shirt');
  // (the kit's old chain over the shirt too)
  const K = wearJewellery(figure({ cover: SHIRT, items: [shirt] }), ['chain'], 'gold', null);
  if (K?.userData.parts.length) assert.ok(K.userData.parts.every((m) => m.visible || m.userData.lift >= JEWEL_LAYERS.lift.max), 'the kit\'s chain over the shirt');
  // (a cloth far out (a coat's shoulders) is not in its way; a sheer one lies under nothing)
  const prof = jewelProfile(bindVerts(B.userData.parts), F, 'y');
  assert.equal(liftOver(F, 'y', prof, [{ pos: tube(F, 'y', 0.2), half: HALF }]).s, 1);
});

test('a bracelet under a long sleeve hidden, over it shown on the sleeve; past a short sleeve shown', () => {
  const F = bodyPointFrame('wristR');
  const sleeve = { g: COTTON, D: { pos: tube(F, 'z', 0.047) } };
  const under = wearJewellery(figure({ cover: SHIRT, items: [sleeve] }), ['wrist-cuff@wristR'], null, null);
  assert.ok(under.userData.parts.length && under.userData.parts.every((m) => !m.visible), 'under the long sleeve: hidden');
  const over = wearJewellery(figure({ cover: SHIRT, items: [sleeve] }), ['wrist-cuff@wristR~over'], null, null);
  const parts = over.userData.parts;
  assert.ok(parts.every((m) => m.visible), 'over the long sleeve: shown');
  const P = jewelProfile(bindVerts(parts), F, 'z', 24), C = jewelProfile([sleeve.D.pos], F, 'z', 24);
  for (let b = 0; b < 24; b++) if (P.r[b] > 0) assert.ok(P.r[b] >= C.r[b] + HALF - 1e-4, `bearing ${b}: on the sleeve`);
  // (a short or rolled sleeve: its cover ends before the wrist; the bracelet shown as made)
  const short = wearJewellery(figure({ cover: { ...SHIRT, arms: [-1, 0.6] } }), ['wrist-cuff@wristR'], null, null);
  assert.ok(short.userData.parts.every((m) => m.visible && Math.abs(m.scale.x - 1) < 1e-9));
  // (a cloth more than the rules' most out (a thick coat's cuff): hidden even over it)
  const coat = wearJewellery(figure({ cover: SHIRT, items: [{ g: COTTON, D: { pos: tube(F, 'z', 0.07) } }] }), ['wrist-bangle@wristR~over'], null, null);
  // (its size as made, not as drawn: the drawn one is already widened to the most, lift.max)
  const made = wearJewellery(figure(), ['wrist-bangle@wristR~over'], null, null);
  const cs = liftOver(F, 'z', jewelProfile(bindVerts(made.userData.parts), F, 'z'), [{ pos: tube(F, 'z', 0.07), half: HALF }]);
  assert.ok(cs.far && coat.userData.parts.every((m) => !m.visible), `more than ${JEWEL_LAYERS.lift.max} times its size needed: hidden`);
});

test('old saves load unchanged: their lists, entries and pieces as before, no layer written', () => {
  const old = ['ear-hoop-large', 'nose-stud:gold', 'ring-signet@indexR1', 'ring-stone', 'wrist-cuff@wristR', 'neck-torc:bronze', 'arm-coil@upperArmL', 'necklace', 'ring'];
  assert.deepEqual(normalizeJewellery(old), old);
  assert.deepEqual(normalizeAgent({ name: 'Old', kind: 'human', looks: { jewellery: old.join(', ') } }).looks.jewellery, old);
  for (const e of old) assert.ok(!('layer' in jewelEntry(e)), `${e}: no layer read`);
  assert.deepEqual(jewelEntry('ring-band@middleL2:silver'), { id: 'ring-band', point: 'middleL2', metal: 'silver' });
  // (on a figure with no garments by patterns: every piece where it was made, not widened, shown)
  const A = jewelMeshes(old, 'silver', null);
  const fig = figure();
  const J = wearJewellery(fig, old, 'silver', null);
  jewelsUnder(fig);
  const body = J.userData.parts.filter((m) => m.parent !== fig.headFrame);
  assert.ok(body.length);
  for (const m of body) {
    const a = A.find((x) => x.mesh.geometry === m.geometry && x.mesh.position.distanceTo(m.position) < 1e-6);
    assert.ok(a, 'in its made place');
    assert.ok(Math.abs(m.scale.x - a.mesh.scale.x) < 1e-9 && Math.abs(m.scale.y - a.mesh.scale.y) < 1e-9, 'not widened');
  }
});
