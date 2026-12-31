// FEAT-462 WP-BODYSCARS (the user's: "allow scars to appear not only on head but also belly, chest, knees, legs, arms"):
// sim/bodyScars.js (zones, the segment on the skin, the age as the slot's freshness), operator/sculptLayers.js bodyScarsOn (the
// slots: the body layer's scars, then the looks' body scars, four together), operator/rig.js showBruises (a wound takes the last
// scar's slot), the old body scar in the shader (sunken: below 0), saved with the agent's looks, human.html's scars tab.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  BODY_SCARS, BODY_SCAR_MAX, BODY_SCAR_ZONES, normalizeBodyScars, bodyZoneOf, scarFresh, bodyScarSegment, bodyScarSlots, bodyScarAt, bodyScarAdd, bodyScarNear, bodyScarsKey, zoneRho, zoneAt,
} from '../src/sim/bodyScars.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the zones the user named: belly, chest, back, upper and lower arms, thighs, knees, shins; at most four (the slots)', () => {
  for (const z of ['belly', 'chest', 'back', 'upperArmL', 'upperArmR', 'foreArmL', 'foreArmR', 'thighL', 'thighR', 'kneeL', 'kneeR', 'shinL', 'shinR']) assert.ok(BODY_SCAR_ZONES.includes(z), z);
  assert.equal(BODY_SCAR_MAX, 4, 'the skin\'s four slots (operator/skinShader.js uScA[4])');
  for (const [k, Z] of Object.entries(BODY_SCARS.zones)) {
    assert.ok(Z.label && Z.r > 0 && Z.a.length === 3 && Z.b.length === 3, k);
    assert.ok(Z.t > 0 && Z.t < 1 && Z.dir.length === 3, `${k}: its own spot`);
  }
  assert.ok(BODY_SCARS._.includes('FEAT-462'));
});

test('a zone\'s own spot lies in that zone; the head, a hand and a foot in none', () => {
  for (const z of BODY_SCAR_ZONES)
    for (const seed of [0, 1, 2, 5]) {
      const s = bodyScarAt(z, {}, seed);
      assert.ok(s, z);
      assert.equal(bodyZoneOf([s.x, s.y, s.z]), z, `${z} (seed ${seed}) at ${s.x}, ${s.y}, ${s.z}`);
    }
  assert.equal(bodyZoneOf([0, 1.62, 0.1]), null, 'his face: the head\'s scars');
  assert.equal(bodyZoneOf([0.07, 1.05, 0.29]), null, 'his left hand');
  assert.equal(bodyZoneOf([0.125, 0.05, 0.08]), null, 'his foot');
  assert.equal(bodyZoneOf([0, 1.3, -0.11]), 'back', 'the trunk facing back: his back');
  assert.equal(bodyZoneOf([0, 1.0, 0.12]), 'belly');
  assert.equal(bodyZoneOf([0, 1.32, 0.12]), 'chest');
  assert.equal(bodyZoneOf([0.115, 0.53, 0.1]), 'kneeL', 'the knee over the thigh and shin where they meet');
  assert.equal(bodyZoneOf(null), null);
});

test('made whole: a zone that exists, its point, each field within range; at most four; none → null', () => {
  assert.equal(normalizeBodyScars(null), null);
  assert.equal(normalizeBodyScars([]), null);
  assert.equal(normalizeBodyScars([{ zone: 'nose', x: 0, y: 1, z: 0 }]), null, 'no such zone');
  assert.equal(normalizeBodyScars([{ zone: 'belly', x: 0, y: 1 }]), null, 'no point');
  const L = normalizeBodyScars([{ zone: 'belly', x: 0.05, y: 1.0, z: 0.12, len: 9, w: -1, rot: 400, age: 3 }]);
  assert.deepEqual(L[0], { zone: 'belly', x: 0.05, y: 1, z: 0.12, len: BODY_SCARS.range.len[1], w: BODY_SCARS.range.w[0], rot: 180, age: 1 });
  const D = normalizeBodyScars([{ zone: 'chest', x: 0.05, y: 1.3, z: 0.12 }])[0];
  assert.equal(D.len, BODY_SCARS.defaults.len);
  assert.equal(D.age, BODY_SCARS.defaults.age);
  const many = normalizeBodyScars(BODY_SCAR_ZONES.map((z) => bodyScarAt(z)));
  assert.equal(many.length, BODY_SCAR_MAX);
  assert.equal(bodyScarsKey(null), '');
  assert.ok(bodyScarsKey(many).split(';').length === 4);
});

test('its age as the slot\'s freshness: fresh red (> 0) .. old (below 0: the shader\'s sunken, paler line)', () => {
  assert.equal(scarFresh(0), BODY_SCARS.fresh);
  assert.equal(scarFresh(1), BODY_SCARS.old);
  assert.ok(BODY_SCARS.fresh > 0 && BODY_SCARS.fresh < 0.5, 'fresh: red and still raised (below 0.5 the wound\'s sunken)');
  assert.ok(BODY_SCARS.old < 0, 'old: sunken');
  assert.ok(scarFresh(0.3) < scarFresh(0.1));
});

test('its segment on the skin: the middle at its point, its length, the ends off the skin no more than sag × its width', () => {
  for (const z of BODY_SCAR_ZONES)
    for (const rot of [0, 45, 90, -120]) {
      const s = { ...bodyScarAt(z), rot, len: 0.04, w: 0.004 };
      const S = bodyScarSegment(s);
      const p = [s.x, s.y, s.z], rho = zoneRho(z, p);
      const m = S.a.map((v, k) => (v + S.b[k]) / 2);
      const gap = BODY_SCARS.sag * s.w + 1e-4;
      // (its ends a little out, its middle a little in: each off the skin (rho from the axis) within the gap)
      assert.ok(Math.abs(zoneRho(z, S.a) - rho) <= gap && Math.abs(zoneRho(z, S.b) - rho) <= gap, `${z} rot ${rot}: its ends on the skin`);
      assert.ok(dist(m, p) <= gap, `${z} rot ${rot}: its middle at its point (${dist(m, p)})`);
      assert.ok(Math.abs(dist(S.a, S.b) - S.len) < 2e-4 * 2 + S.len * 0.05, `${z} rot ${rot}: as long as said`);
      assert.equal(S.w, 0.004);
      assert.equal(S.l, scarFresh(s.age));
    }
  // along a forearm: its whole length; round it: shortened so the line stays on the skin
  const along = bodyScarSegment({ ...bodyScarAt('foreArmL'), rot: 90, len: 0.08, w: 0.004 });
  const round = bodyScarSegment({ ...bodyScarAt('foreArmL'), rot: 0, len: 0.08, w: 0.004 });
  assert.ok(Math.abs(along.len - 0.08) < 1e-4, 'along the limb: all of it');
  assert.ok(round.len < 0.05, `round the limb: shortened (${round.len})`);
  // (the operator's snap: a fatter man's skin further out, the scar with it)
  const s = bodyScarAt('belly');
  const fat = bodyScarSegment(s, zoneRho('belly', [s.x, s.y, s.z]) + 0.03);
  assert.ok(zoneRho('belly', fat.a) > zoneRho('belly', [s.x, s.y, s.z]) + 0.025, 'moved out to his skin');
  assert.ok(dist(zoneAt('belly', [s.x, s.y, s.z], 0.2), [0, s.y, 0]) > 0.19);
  assert.equal(bodyScarSegment({ zone: 'nose', x: 0, y: 0, z: 0 }), null);
});

test('into the slots from a slot on, at most n; the vec4s as the shader reads them', () => {
  const A = new Float32Array(16), B = new Float32Array(16);
  const list = ['belly', 'kneeL', 'chest'].map((z, i) => bodyScarAt(z, { age: i / 2 }, i));
  assert.equal(bodyScarSlots(list, 1, A, B, 2), 2, 'two of three (the slots left)');
  assert.deepEqual([...A.slice(0, 4)], [0, 0, 0, 0], 'slot 0 left as it was');
  const S0 = bodyScarSegment(list[0]);
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(A[4 + k] - S0.a[k]) < 1e-6 && Math.abs(B[4 + k] - S0.b[k]) < 1e-6);
  assert.ok(Math.abs(A[7] - S0.w) < 1e-7 && Math.abs(B[7] - scarFresh(0)) < 1e-6);
  assert.ok(Math.abs(B[11] - scarFresh(0.5)) < 1e-6);
});

test('laid by a click (a bind-pose point): its zone by where, at most four, why not off his body or on his head; the nearest taken', () => {
  const p = bodyScarAt('thighR');
  let r = bodyScarAdd(null, [p.x, p.y, p.z], { age: 0.1 });
  assert.equal(r.list.length, 1);
  assert.equal(r.list[0].zone, 'thighR');
  assert.equal(r.list[0].age, 0.1);
  assert.match(r.done, /right thigh/);
  assert.equal(bodyScarAdd(r.list, [0, 1.62, 0.1]).done, null);
  assert.match(bodyScarAdd(r.list, [0, 1.62, 0.1]).why, /head/);
  assert.match(bodyScarAdd(r.list, null).why, /not on his body/);
  let L = r.list;
  for (const z of ['belly', 'chest', 'kneeL']) {
    const q = bodyScarAt(z);
    L = bodyScarAdd(L, [q.x, q.y, q.z]).list;
  }
  assert.equal(L.length, 4);
  const q = bodyScarAt('shinL');
  r = bodyScarAdd(L, [q.x, q.y, q.z]);
  assert.equal(r.done, null);
  assert.match(r.why, /at most 4/);
  assert.equal(bodyScarNear(L, [p.x, p.y, p.z]), 0);
  assert.equal(bodyScarNear(L, [0, 2, 0]), -1);
});

test('the operator: his body layer\'s scars, then his looks\' body scars, four slots together; scarBase their count; the bruises shown again', async () => {
  const { bodyScarsOn } = await import('../src/operator/sculptLayers.js');
  const U = { uScA: { value: new Float32Array(16) }, uScB: { value: new Float32Array(16) }, uSkM: { value: [0, 0, 0, 0] } };
  const fig = { mat: { userData: U }, lod: [], looks: { bodyScars: ['belly', 'kneeL', 'chest', 'shinR'].map((z, i) => bodyScarAt(z, { age: i / 3 }, i)) } };
  bodyScarsOn(fig, { layers: { skin: { scars: [[0, 1, 0.1, 0, 1.05, 0.1, 0.005]] } } });
  assert.equal(U.uSkM.value[0], 4);
  assert.equal(U.scarBase, 4);
  assert.deepEqual([...U.uScA.value.slice(0, 4)].map((v) => +v.toFixed(4)), [0, 1, 0.1, 0.005], 'the layer\'s first');
  assert.equal(U.uScB.value[3], 0, 'its line pale (freshness 0)');
  assert.ok(Math.abs(U.uScB.value[7] - scarFresh(0)) < 1e-6, 'then the looks\': the fresh belly');
  assert.ok(U.uScA.value[15] > 0, 'the fourth slot the third body scar');
  assert.ok(fig.bruisesShown && typeof fig.bruisesShown === 'object', 'his wounds and bruises shown again after them');
  fig.looks = {};
  bodyScarsOn(fig, null);
  assert.equal(U.uSkM.value[0], 0);
  assert.ok(U.uScA.value.every((v) => v === 0));
  const SL = read('src/operator/sculptLayers.js');
  assert.match(SL, /export function skinAgeOn\(fig\) \{[\s\S]*?if \(scarsKey\(fig, B\) !== fig\.scarsKey\) bodyScarsOn\(fig\);/, 'his looks\' scars put on when his looks change');
});

test('the slots shared: a wound takes the last scar\'s slot while it shows (put back after); a bruise only a free one', () => {
  const R = read('src/operator/rig.js');
  assert.match(R, /if \(this\.scarsDisplaced\) \(this\.scarsDisplaced = false\), bodyScarsOn\(this\);/);
  assert.match(R, /const nw = Math\.min\(4, this\.woundSlots\?\.length \?\? 0\);\r?\n\s*if \(n > 4 - nw\) \(n = 4 - nw\), \(this\.scarsDisplaced = true\);/);
});

test('the shader: an old body scar (freshness below 0) sunken, on WebGL and WebGPU alike; the program\'s key bumped', async () => {
  const { SKIN_FRAG_FN } = await import('../src/operator/skinShader.js');
  const { MARKS_GLSL } = await import('../src/render/tslBody.js');
  const line = 'sh+=.0005*s*(1.-d/w)*rl*(1.-2.*l+min(l,0.)*20.);';
  assert.ok(SKIN_FRAG_FN.includes(line), 'the GLSL');
  assert.ok(MARKS_GLSL.some((q) => q.includes(line)), 'the port\'s copy of it');
  assert.match(read('src/render/tslBody.js'), /\.mul\(rl\)\.mul\(float\(1\)\.sub\(l\.mul\(2\)\)\.add\(min\(l, 0\)\.mul\(20\)\)\)/);
  assert.match(read('src/operator/shader.js'), /'operator-v34'/);
});

test('saved with his looks (the agent: ai/agents.js), the Rig\'s Looks › Skin and human.html\'s scars tab (Where: head / body)', async () => {
  const { normalizeAgent } = await import('../src/ai/agents.js');
  const s = bodyScarAt('kneeR', { age: 0.2 });
  const a = normalizeAgent({ name: 'Scarred', kind: 'human', looks: { bodyScars: [s, { zone: 'nose', x: 0, y: 0, z: 0 }] } });
  assert.deepEqual(a.looks.bodyScars, [s]);
  assert.equal(normalizeAgent({ name: 'None', kind: 'human', looks: { bodyScars: [] } }).looks.bodyScars, undefined);
  // (an old save's face scars as they were)
  const face = { scars: [{ x: 0.04, y: -0.02, len: 0.03, w: 0.0018, rot: 70, age: 0.5 }] };
  assert.deepEqual(normalizeAgent({ name: 'Old', kind: 'human', looks: { face } }).looks.face.scars, face.scars);
  const K = read('src/rig/agentKitPanel.js');
  assert.match(K, /bodyScarAt\(spot\.value,/);
  const H = read('human.html');
  assert.match(H, /lab\.bodyScars = \(list\) =>/);
  assert.match(H, /if \(qs\.get\('bodyScars'\)\) lab\.bodyScars\(qs\.get\('bodyScars'\)\);/);
  // (WP-MOUSTACHE fb1f9232a: his moustache saved with them too)
  assert.match(H, /looks: \(\) => \(\{ face: fig\.looks\?\.face \?\? undefined, sight: sightValue\(fig\.looks\?\.sight\), bodyScars: fig\.looks\?\.bodyScars \?\? undefined, moustache: fig\.looks\?\.moustache \?\? undefined \}\)/);
  assert.match(H, /lab\.bodyScars\(L\.bodyScars \?\? null\);/);
  assert.match(H, /\['head', 'Head'\], \['body', 'Body'\]/);
  assert.match(H, /if \(where === 'body'\) drawBodyScars\(\);/);
  assert.match(H, /&bodyScars=<zone>\[:age\]/);
});
