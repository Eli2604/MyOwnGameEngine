// The human figure's sculpted parts baked to files (WP-RIGFAST, FEAT-372; scripts/bakeFigureParts.mjs,
// files/figureSculpt.js): the files are the sculpt's output to the bit (a change to sculpt.js, faceRig.js or
// faceTeeth.js fails here till they are baked again), and the figure's assets are read from them, not sculpted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bakeList, checkParts, readIndex, DIR } from '../scripts/bakeFigureParts.mjs';
import { encodePart, decodePart, partKey, partCodeVersion, loadBakedParts, FIGURE_FILES } from '../src/files/figureSculpt.js';
import { SC } from '../src/operator/sculpt.js';
import { sculptParts, sculptStatus, LOD } from '../src/operator/rig.js';

test('the baked parts are what the sculpt makes now (every part at low; the two faces, their rig, at game): bakeFigureParts --check', async () => {
  const list = [...bakeList({ lods: new Set(['low']) }), ...bakeList({ lods: new Set(['game']), only: new Set(['face', 'faceBare']) })];
  assert.ok(list.length >= 13, 'the parts checked');
  const bad = await checkParts(list);
  assert.deepEqual(bad, [], 'node scripts/bakeFigureParts.mjs (--only <part>) to bake them again');
});

test('every part the figures are built from has its file at game and low, listed in the index', () => {
  const I = readIndex();
  assert.equal(I?.format, 'figure-sculpt/1');
  for (const it of bakeList()) {
    assert.ok(I.parts[it.key], `${it.key} in the index`);
    assert.ok(fs.existsSync(`${DIR}/${it.file}`), `${it.file} there`);
    assert.equal(fs.statSync(`${DIR}/${it.file}`).size, I.parts[it.key].bytes, `${it.key}: the index's size`);
  }
  // (the soldier's parts and the bare body's, at the two levels every figure uses)
  for (const n of ['person', 'carrier', 'legs', 'face', 'hands', 'gun', 'mag', 'personBare', 'faceBare', 'handsBare', 'anat']) for (const lod of ['game', 'low']) assert.ok(bakeList({ lods: new Set([lod]), only: new Set([n]) }).length === 1, `${n}@${lod}`);
});

test('a part read back from its .glb is the sculpt\'s data exactly: every array, its type, the face rig\'s numbers', () => {
  for (const [n, h] of [['mag', 0.01], ['face', 0.0095], ['carrier', 0.021]]) {
    const d = SC.polygonize(n, null, h);
    const r = decodePart(encodePart(d, { part: n, h }));
    for (const k of ['pos', 'nrm', 'uv', 'id', 'ao', 'idx', 'lb', 'sk']) {
      if (!d[k]) {
        assert.equal(r[k], undefined, `${n}: no ${k}`);
        continue;
      }
      assert.equal(r[k].constructor, d[k].constructor, `${n}.${k}: ${d[k].constructor.name}`);
      assert.deepEqual(r[k], d[k], `${n}.${k} the same`);
    }
    assert.deepEqual(r.face, d.face);
    assert.equal(r.meta.part, n);
  }
});

test('sculptParts reads the baked parts (no sculpt) and they are what the sculpt makes; live sculpts', async () => {
  const names = ['person', 'carrier', 'legs', 'face', 'hands', 'gun', 'mag'];
  const was = SC.polygonize;
  let calls = 0;
  SC.polygonize = (...a) => (calls++, was(...a));
  try {
    const before = sculptStatus().fromFiles;
    const F = await sculptParts(names, LOD.low, { sync: true });
    assert.equal(calls, 0, 'nothing sculpted');
    assert.equal(sculptStatus().fromFiles - before, names.length, 'all read from their files');
    const S = await sculptParts(['mag', 'face'], LOD.low, { sync: true, live: true });
    assert.equal(calls, 2, 'live: sculpted');
    for (const n of ['mag', 'face']) for (const k of ['pos', 'nrm', 'id', 'uv', 'ao', 'idx']) assert.deepEqual(F[n][k], S[n][k], `${n}.${k}`);
    // (switched off: sculpted as before)
    FIGURE_FILES.off = true;
    assert.deepEqual(Object.keys(await loadBakedParts(['mag'], LOD.low)), []);
  } finally {
    SC.polygonize = was;
    FIGURE_FILES.off = false;
  }
});

test('a part is keyed by the code it is sculpted by: the faces by the face rig too, the rest by sculpt.js only', async () => {
  const body = await partCodeVersion('person'), face = await partCodeVersion('face');
  assert.ok(body && face && body !== face);
  assert.equal(await partCodeVersion('gun'), body, 'the kit and the body: one version');
  assert.equal(await partCodeVersion('faceBare'), face);
  assert.equal(readIndex().parts[partKey('face', LOD.game.face)].code, face, 'the face baked by the face rig now');
});
