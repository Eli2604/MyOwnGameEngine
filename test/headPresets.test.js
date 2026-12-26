import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { faceView } from '../src/operator/faceAnim.js';
import { parseIctHead, setIctHead, ictCoeffs, ictShape } from '../src/operator/ictHead.js';
import { HEAD_PRESET_IDS, headPresetId, headPreset } from '../src/objects/headPreset.js';
import { normalizeFace } from '../src/sim/faceSculpt.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { PRESETS, presetCoeffs } from '../tools/authoring/headPresets.mjs';

// FEAT-248 (WP-HEADP): head presets from the ICT head's identity modes: a man, a woman, older, younger, broader, leaner;
// library files, chosen by looks.face.head (the editor's looks, the assistant's setAgentLooks), the sliders on top.

const LIB = new URL('../public/library/objects/', import.meta.url);
const DIR = new URL('anatomy/heads/ict-face/', LIB);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const buf = BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength);
const D = setIctHead(parseIctHead(META, buf));

test('the presets are library files of data, named in the index, as the tool writes them; within the scans\' variance', () => {
  const index = JSON.parse(readFileSync(new URL('index.json', LIB), 'utf8'));
  const bare = parseIctHead(META, buf, { lashes: false });
  assert.equal(HEAD_PRESET_IDS.length, 6);
  for (const id of HEAD_PRESET_IDS) {
    const E = JSON.parse(readFileSync(new URL(id + '/entry.json', LIB), 'utf8'));
    assert.equal(E.id, id);
    assert.ok(index.items.some((it) => it.id === id), id + ' in the index');
    const P = E.headPreset;
    assert.equal(P.c.length, D.identity.K);
    assert.ok(P.c.every((v) => Number.isFinite(v) && Math.abs(v) <= 2.5));
    assert.ok(P.fit >= 0.9, `${id} fit ${P.fit}`);
    const spec = PRESETS.find((p) => `anatomy/heads/${p.id}` === id);
    assert.deepEqual(presetCoeffs(bare, spec).c, P.c, id + ' as the tool makes it');
  }
  assert.deepEqual(headPreset('male').c, D.look.c.map((v) => +(+v).toFixed(4)), 'the man: the default look');
  assert.equal(headPreset('female').woman, true);
});

test('a face names one: kept by the face\'s and the agent\'s normalizing; its coefficients under the sliders', () => {
  assert.equal(headPresetId('Female'), 'anatomy/heads/female');
  assert.equal(headPresetId('anatomy/heads/ict-face'), null);
  assert.equal(headPresetId(3), null);
  assert.deepEqual(normalizeFace({ head: 'older', chin: 0.4 }), { chin: 0.4, head: 'anatomy/heads/older' });
  const A = normalizeAgent({ name: 'Anna', kind: 'human', looks: { face: { head: 'female' } } });
  assert.equal(A.looks.face.head, 'anatomy/heads/female');
  const f = ictCoeffs(D, { head: 'female' });
  assert.deepEqual(Array.from(f, (v) => +v.toFixed(4)), headPreset('female').c);
  const g = ictCoeffs(D, { head: 'female', chin: 0.6 });
  assert.ok(g.some((v, i) => Math.abs(v - f[i]) > 1e-3), 'the chin slider on top');
});

test('their heads differ as named: the woman\'s jaw narrower, the broader wider, the leaner\'s cheeks narrower, the older\'s jowls lower', () => {
  const H = (head) => ictShape(D, ictCoeffs(D, head ? { head } : null));
  const skinEnd = D.parts.find((p) => p.name === 'headNeck').s + D.parts.find((p) => p.name === 'headNeck').c;
  // the widest |x| of the skin in a band of height (head-local y), ahead of the ears
  const width = (P, y0, y1) => {
    let w = 0;
    for (let i = 0; i < skinEnd; i++) if (P[i * 3 + 1] > y0 && P[i * 3 + 1] < y1 && P[i * 3 + 2] > 0.02) w = Math.max(w, Math.abs(P[i * 3]));
    return w;
  };
  const man = H('male'), woman = H('female'), broad = H('broader'), lean = H('leaner');
  const L0 = D.landmarks, jaw = (P) => P[L0.jawL * 3] - P[L0.jawR * 3], cheek = (P) => width(P, -0.04, -0.01);
  assert.ok(jaw(woman) < jaw(man) - 0.003, `the jaw ${jaw(woman).toFixed(4)} < ${jaw(man).toFixed(4)}`);
  assert.ok(jaw(broad) > jaw(man) + 0.003, `the broader jaw ${jaw(broad).toFixed(4)}`);
  assert.ok(cheek(lean) < cheek(man), `the leaner cheeks ${cheek(lean).toFixed(4)} < ${cheek(man).toFixed(4)}`);
  const old = H('older'), L = D.landmarks;
  assert.ok(old[L.jawL * 3 + 1] < man[L.jawL * 3 + 1] || old[L.jawR * 3 + 1] < man[L.jawR * 3 + 1], 'the older jowl lower');
});

test('on a figure: his ICT head built from his face\'s preset', async () => {
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let S;
  try {
    S = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  faceView.on = false;
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  // (WP-PERSON2: the preset alone, not a person's identity over it: person false)
  f.setLooks({ skin: 'light', person: false, face: { head: 'female' } });
  f.update(1 / 60);
  assert.deepEqual(Array.from(f.ictHead.c, (v) => +v.toFixed(4)), headPreset('female').c);
  f.setLooks({ skin: 'light', person: false, face: { head: 'broader' } });
  f.update(1 / 60);
  assert.deepEqual(Array.from(f.ictHead.c, (v) => +v.toFixed(4)), headPreset('broader').c);
  // (a person by default: his identity over the preset, the preset his own)
  f.setLooks({ skin: 'light', seed: 'p', face: { head: 'broader' } });
  f.update(1 / 60);
  assert.notDeepEqual(Array.from(f.ictHead.c, (v) => +v.toFixed(4)), headPreset('broader').c);
  assert.equal(f.looks.face.head, 'broader');
  f.setLooks({ skin: 'light', person: false, face: { head: 'broader' } });
  f.update(1 / 60);
  assert.deepEqual(Array.from(f.ictHead.c, (v) => +v.toFixed(4)), headPreset('broader').c);
  f.dispose();
});
