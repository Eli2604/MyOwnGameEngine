// FEAT-368 (WP-SCARBRUSH): a scar placed by a click on the head, the brush of FEAT-355: the Face tab's 〰 Scar lays one where
// clicked (on his ICT head, else the sculpted head taken into the head's frame) by the brush's length, width, turn and age
// (sim/faceScars.js scarAdd, faceScars.json brush), saved in his looks' face.scars and drawn by the same uMK slots on WebGL
// and WebGPU; ⌫ Erase takes a scar away too; human.html's lab.scarAt does the same at a screen point.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

const doc = installFakeDom();
const { FACE_SCARS, SCAR_MAX, scarAdd, scarNear, headLocal, inHeadBox, bodyScarsOnFace, normalizeFaceScars } = await import('../src/sim/faceScars.js');
const { brushFace, BRUSH_TOOLS } = await import('../src/sim/faceMakeup.js');
const { normalizeFace } = await import('../src/sim/faceSculpt.js');
const { headPointAt } = await import('../src/rig/headBrush.js');
const { faceTab } = await import('../src/rig/facePanel.js');

const SRC = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const SB = FACE_SCARS.brush;

test('the brush\'s numbers are faceScars.json\'s, each within its field\'s range', () => {
  for (const k of ['len', 'w', 'rot', 'age']) {
    assert.ok(Number.isFinite(SB[k]) && SB[k] >= FACE_SCARS.range[k][0] && SB[k] <= FACE_SCARS.range[k][1], k);
    assert.ok(SB.step[k] > 0, k + ' step');
  }
  assert.ok(SB.erase > 0 && SB.erase < 0.05);
});

test('the scar tool: one laid where clicked with the brush\'s length, width, turn and age, its depth kept; at most SCAR_MAX', () => {
  assert.ok(BRUSH_TOOLS.includes('scar'));
  assert.ok(BRUSH_TOOLS.indexOf('scar') < BRUSH_TOOLS.indexOf('erase'), 'erase stays last');
  const at = [0.04, -0.03, 0.085];
  const r = brushFace({ blush: 0.2 }, 'scar', at, { scar: { len: 0.03, w: 0.002, rot: 45, age: 0.1 } });
  assert.ok(r.done, r.why);
  assert.equal(r.face.blush, 0.2, 'the rest of the face kept');
  assert.deepEqual(r.face.scars, [{ x: 0.04, y: -0.03, z: 0.085, len: 0.03, w: 0.002, rot: 45, age: 0.1 }]);
  // (saved with the figure: normalizeFace keeps it, depth and all)
  assert.deepEqual(normalizeFace(r.face).scars, r.face.scars);
  // (no brush settings: the rules' defaults)
  const d = brushFace(null, 'scar', at);
  assert.equal(d.face.scars[0].len, FACE_SCARS.defaults.len);
  // (at most SCAR_MAX)
  let f = null;
  for (let i = 0; i < SCAR_MAX; i++) f = brushFace(f, 'scar', [0.01 * i - 0.03, 0, 0.09]).face;
  const full = brushFace(f, 'scar', at);
  assert.equal(full.done, null);
  assert.match(full.why, /at most/);
  assert.equal(brushFace(null, 'scar', [NaN, 0, 0]).done, null, 'not on his head');
});

test('erase: a hand-placed mark first, else the scar whose line passes nearest; none far off', () => {
  const s = brushFace(null, 'scar', [0.04, -0.03, 0.085], { scar: { len: 0.04, rot: 0 } }).face;
  // (near its end, not its middle: the line counts)
  const e = brushFace(s, 'erase', [0.056, -0.031, 0.085]);
  assert.equal(e.done, 'scar taken away');
  assert.equal(e.face.scars, undefined);
  assert.equal(brushFace(s, 'erase', [-0.04, 0.05, 0.09]).done, null);
  // (a wart by it goes first)
  const w = brushFace(s, 'wart', [0.04, -0.03, 0.085]).face;
  const e2 = brushFace(w, 'erase', [0.04, -0.03, 0.085]);
  assert.match(e2.done, /wart/);
  assert.equal(e2.face.scars.length, 1);
  // (the other side of his head in depth: not taken)
  assert.equal(scarNear(s.scars, [0.04, -0.03, -0.08]), -1);
  assert.equal(scarNear(s.scars, [0.04, -0.03, 0.085]), 0);
});

test('the head\'s frame: headLocal and inHeadBox, the body\'s scars on the face as before', () => {
  const H = { o: [0, 1.6, 0.02], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  assert.deepEqual(headLocal([0.03, 1.58, 0.1], H).map((v) => +v.toFixed(6)), [0.03, -0.02, 0.08]);
  assert.ok(inHeadBox([0.03, -0.02, 0.08]));
  assert.ok(!inHeadBox([0.3, -0.02, 0.08]), 'off to the side');
  assert.ok(!inHeadBox([0, -0.4, 0.05]), 'down on his chest');
  assert.ok(!inHeadBox(null) && !inHeadBox([0, NaN, 0]));
  const b = bodyScarsOnFace([[0.02, 1.58, 0.1, 0.04, 1.6, 0.1, 0.004]], H);
  assert.equal(b.length, 1);
  assert.equal(b[0].body, true);
  assert.deepEqual([b[0].x, b[0].y, b[0].z], [0.03, -0.01, 0.08]);
});

test('headPointAt: the sculpted head (no ICT head shown) by the sculpt\'s pick in the head\'s frame; nothing off his head', () => {
  const frame = { o: [0, 1.6, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  const ray = new THREE.Ray(new THREE.Vector3(0.02, 1.58, 1), new THREE.Vector3(0, 0, -1));
  const fig = { ictOn: false };
  const hp = headPointAt(fig, ray, { frame, pick: (o, d) => ({ p: [0.02, 1.58, 0.09], world: [0.02, 1.58, 0.09], dist: 0.91 }) });
  assert.ok(hp?.sculpted);
  assert.deepEqual(hp.p.map((v) => +v.toFixed(6)), [0.02, -0.02, 0.09]);
  assert.ok(hp.world.isVector3);
  assert.equal(headPointAt(fig, ray, { frame, pick: () => ({ p: [0.02, 1.1, 0.09], world: [0, 0, 0], dist: 1 }) }), null, 'his chest');
  assert.equal(headPointAt(fig, ray, { frame, pick: () => null }), null, 'beside him');
  assert.equal(headPointAt(fig, ray, {}), null, 'no pick');
});

test('the Face tab: 〰 Scar picked tells the stage with the brush\'s scar; its four sliders shown only then', () => {
  const calls = [];
  const ft = faceTab({ stored: () => null, faceBrush: (t, o) => calls.push([t, o?.scar ? { ...o.scar } : null]) });
  const box = doc.createElement('div');
  ft.draw(box);
  assert.equal(box.querySelector('[data-id="faceBrushScar-len"]'), null);
  box.querySelector('[data-id="faceBrush-scar"]').click();
  assert.equal(ft.brush.tool, 'scar');
  assert.deepEqual(calls.at(-1), ['scar', { len: SB.len, w: SB.w, rot: SB.rot, age: SB.age }]);
  for (const k of ['len', 'w', 'rot', 'age']) assert.ok(box.querySelector(`[data-id="faceBrushScar-${k}"]`), k);
  // (a scar laid: shown and saved in his face)
  const r = brushFace(ft.face, 'scar', [0.03, -0.02, 0.09], { scar: ft.brush.scar });
  ft.paint(r.face, true, r.done);
  assert.equal(ft.face.scars.length, 1);
  ft.close();
  assert.equal(calls.at(-1)[0], null);
});

test('wired: the Rig\'s stage clicks a scar (one a click), human.html\'s lab.scarAt; no shader change (WebGL and WebGPU read the same uMK slots)', () => {
  const sp = SRC('src/rig/sculptPanel.js');
  assert.match(sp, /headPointAt\(fig, R, \{ pick: .*frame: SC\.P\.H \}\)/);
  assert.match(sp, /tool === 'scar'/);
  assert.match(sp, /scar: B\.scar/);
  assert.doesNotMatch(sp, /headPointOf\(/, 'the stage asks headPointAt (the sculpted head too)');
  const fh = SRC('human.html');
  assert.match(fh, /lab\.scarAt = \(x, y, o = \{\}\)/);
  assert.match(fh, /scarAdd\(best\.f\.looks\?\.face, best\.p/);
  // (the scars reach both renderers by the make-up uniform: applyMakeup's normalizeFaceScars, tslFace.js's uMK)
  assert.match(SRC('src/operator/faceMakeup.js'), /normalizeFaceScars\(face\?\.scars\)/);
  assert.match(SRC('src/render/tslFace.js'), /SCAR_MAX/);
  assert.ok(normalizeFaceScars([{ x: 0, y: 0, z: 0.1 }]));
});
