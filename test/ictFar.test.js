import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { BI } from '../src/operator/rig.js';
import { parseIctHead, setIctHead, skinEndOf, ICT_AG } from '../src/operator/ictHead.js';
import { loadIctFar, ictFarRest, ictFarRelease, ictFarRests, ictFarKey, farCapOf, FAR_BUILD, ICT_FAR, encodeIctFar, parseIctFar } from '../src/operator/ictFar.js';
import { bakeFar } from '../scripts/bakeIctFar.mjs';

// WP-NOSCULPTHEAD (FEAT-373; the user, 2026-12-30: "remove the old sculpted head"): past the near rung, and before the ICT
// head's files are read, a figure wears the ICT head's far rung (operator/ictFar.js), baked by scripts/bakeIctFar.mjs.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));

test('the bake: the head\'s own vertices, decimated under the old sculpted head\'s low mesh, the skin first; the files as the bake makes them', async () => {
  const F = await loadIctFar();
  assert.ok(existsSync(new URL('far/rung.json', DIR)) && existsSync(new URL('far/rung.bin', DIR)));
  assert.ok(F.nt <= ICT_FAR.faces && F.nt > ICT_FAR.faces * 0.9, `${F.nt} triangles`);
  // (the sculpted head's low meshes it stands in for: 5392 triangles bare, 6496 the soldier's: sculpt/index.json)
  const idx = JSON.parse(readFileSync(new URL('../public/library/objects/creatures/humans/human/sculpt/index.json', import.meta.url), 'utf8')).parts;
  assert.ok(F.nt < idx['faceBare@0.0095'].t && F.nt < idx['face@0.0095'].t, 'no more triangles than the sculpted low head');
  const se = skinEndOf(D);
  for (let k = 1; k < F.n; k++) assert.ok(F.src[k] > F.src[k - 1], 'sorted, each once');
  for (let k = 0; k < F.n; k++) assert.equal(F.src[k] < se, k < F.skinEnd, 'the skin first');
  for (let t = 0; t < F.idx.length; t++) assert.ok(F.idx[t] < F.n);
  // (no mouth's inside, gums, teeth or lash strips: unseen past a few metres)
  const out = D.parts.filter((p) => !ICT_FAR.parts.includes(p.name));
  for (let k = 0; k < F.n; k++) assert.ok(!out.some((p) => F.src[k] >= p.s && F.src[k] < p.s + p.c), `vertex ${F.src[k]} of a part left out`);
  // (the painted cap of hair taken over from the sculpted head's scalp: on top, not on the face)
  let top = 0, face = 0;
  for (let k = 0; k < F.skinEnd; k++) if (F.cap[k]) F.H[k * 3 + 1] > 0.05 ? top++ : F.H[k * 3 + 2] > 0.08 && F.H[k * 3 + 1] < 0 && face++;
  assert.ok(top > 100 && face === 0, `the cap: ${top} on the crown, ${face} on the face`);
  // the files as the bake makes them now (node scripts/bakeIctFar.mjs)
  const { F: B } = bakeFar(D);
  const E = encodeIctFar(B), P = parseIctFar(E.meta, E.bytes);
  assert.equal(P.nt, F.nt);
  assert.deepEqual(Array.from(P.src), Array.from(F.src));
  assert.deepEqual(Array.from(P.idx), Array.from(F.idx));
});

test('a far head: the near copy\'s attributes (one program, the same vertex outputs), skinned to his skeleton; shared by face and body; freed with its last wearer', async () => {
  const F = await loadIctFar();
  const body = new Float32Array(30);
  const a = ictFarRest(F, null, { BI, bodyPos: body, cap: true }), b = ictFarRest(F, null, { BI, bodyPos: body, cap: true });
  assert.equal(a, b, 'one for both');
  const g = a.geometry;
  for (const k of ['position', 'aRest', 'normal', 'aId', 'aUV', 'aAO', 'aCurv', 'aG', 'skinIndex', 'skinWeight']) assert.ok(g.getAttribute(k), k);
  assert.equal(g.getAttribute('aG').array[0], ICT_AG, 'drawn as the ICT head (faceRig.js fIct)');
  assert.ok(g.userData.ictFar);
  const ids = new Set(g.getAttribute('aId').array);
  assert.ok(ids.has(1) && ids.has(23) && ids.has(ICT_FAR.cap.id), `skin, eyeballs and the cap: ${[...ids]}`);
  assert.ok(!ids.has(22), 'no teeth');
  // (the cap under 0.999: not a lash card's, faceMakeup.js MK_LASH_ICT)
  const uv = g.getAttribute('aUV').array, id = g.getAttribute('aId').array;
  for (let k = 0; k < F.n; k++) if (id[k] === ICT_FAR.cap.id) assert.ok(uv[k * 2 + 1] < 0.999);
  // bald: no cap, another head
  const c = ictFarRest(F, null, { BI, bodyPos: body, cap: false });
  assert.notEqual(c, a);
  assert.ok(!c.geometry.getAttribute('aId').array.includes(ICT_FAR.cap.id));
  // his own identity: another head, its shape his
  const d = ictFarRest(F, D, { BI, bodyPos: body, face: { chin: 0.8, jaw: 0.6 }, cap: true });
  assert.notEqual(d, a);
  assert.notEqual(ictFarKey(F, D, { bodyPos: body, face: { chin: 0.8, jaw: 0.6 } }), ictFarKey(F, null, { bodyPos: body }));
  // skinned: the crown on the head bone
  let k0 = 0;
  for (let k = 0; k < F.skinEnd; k++) if (F.H[k * 3 + 1] > F.H[k0 * 3 + 1]) k0 = k;
  assert.equal(g.getAttribute('skinIndex').array[k0 * 4], BI.head);
  for (const R of [a, b, c, d]) ictFarRelease(R);
  assert.ok(![a, c, d].some((R) => ictFarRests().has(R.key)), 'freed');
});

test('his own identity\'s far heads built a few a frame (rules build.perFrame); the cap by his looks\' hair', () => {
  FAR_BUILD.frame = -1;
  const n = ICT_FAR.build.perFrame;
  for (let i = 0; i < n; i++) assert.ok(FAR_BUILD.take(5));
  assert.equal(FAR_BUILD.take(5), false, 'the frame\'s builds spent');
  assert.ok(FAR_BUILD.take(6), 'the next frame');
  assert.equal(farCapOf(null), false, 'no looks: bald, as the ICT head close up');
  assert.equal(farCapOf({ skin: 'tan' }), true, 'short hair by default');
  assert.equal(farCapOf({ hair: 'none' }), false);
  assert.equal(farCapOf({ hair: 'longWoman' }), true);
});
