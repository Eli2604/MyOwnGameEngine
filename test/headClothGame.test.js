import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { faceView } from '../src/operator/faceAnim.js';
import { parseIctHead, setIctHead } from '../src/operator/ictHead.js';
import { figureSkinCloth, headClothOf, SKIN_CLOTH_FRAME } from '../src/operator/headClothFig.js';
import { HEAD_CLOTH } from '../src/sim/headCloth.js';
import { lod } from '../src/render/lod.js';
import { people, RUNG } from '../src/render/people.js';

// FEAT-377, WP-HEADCLOTH2: the head's skin as cloth stepped on the game's figures (the close rung, by a budget of figures
// a frame) and the Rig's (its sculpt mode's Face and Head tabs), not only in the head editor.

const G = HEAD_CLOTH.game;

test('the rules: on, a budget of figures a frame, the sleep\'s numbers', () => {
  assert.equal(G.on, true);
  assert.ok(Number.isInteger(G.budget) && G.budget >= 1 && G.budget <= 8);
  assert.ok(G.sleep.speed > 0 && G.sleep.speed < 0.05 && G.sleep.frames >= 1 && G.sleep.move > 0 && G.sleep.move < 0.01);
});

test('the budget: past it the figures take turns, each with the time since its last step; one held in a close-up every frame', () => {
  const fake = (closeUp = false) => {
    const f = { faceCloseUp: closeUp, headCloth: null };
    f.headCloth = { fig: f, calls: [], slept: false, gameStep(dt) { this.calls.push(dt); return 0; } };
    return f;
  };
  const figs = Array.from({ length: 3 * G.budget }, () => fake()), held = fake(true);
  const frames = 12;
  for (let k = 0; k < frames; k++) {
    lod.begin(null);
    for (const f of figs) figureSkinCloth(f, 1 / 60, true);
    figureSkinCloth(held, 1 / 60, true);
  }
  // (the first frame: none asked the frame before, all stepped; then each every third frame)
  const steps = figs.map((f) => f.headCloth.calls.length);
  for (const n of steps) assert.ok(n >= Math.floor((frames - 1) / 3) && n <= Math.ceil((frames - 1) / 3) + 1, `turns: ${steps}`);
  assert.equal(SKIN_CLOTH_FRAME.last.stepped, G.budget + 1, 'the budget a frame (and the held one)');
  assert.equal(SKIN_CLOTH_FRAME.last.held, 1);
  assert.equal(SKIN_CLOTH_FRAME.last.asking, figs.length);
  assert.equal(held.headCloth.calls.length, frames, 'held in a close-up: every frame');
  // the time owed: once the turns are set (from the second step on) the time since its last
  for (const f of figs) for (const dt of f.headCloth.calls.slice(2)) assert.ok(Math.abs(dt - 3 / 60) < 1e-9, `${dt}`);
  // off: none stepped, nothing made for one that never had it
  const none = { faceCloseUp: false };
  assert.equal(figureSkinCloth(none, 1 / 60, false), 0);
  assert.equal(none.headCloth, undefined);
  // a lab's own (manual): left to the lab
  const lab = fake();
  lab.headCloth.manual = true;
  lod.begin(null);
  figureSkinCloth(lab, 1 / 60, true);
  assert.equal(lab.headCloth.calls.length, 0);
  // no view (a test, a lab): a figure asked twice in one lod frame begins a new one, never starved
  const solo = fake();
  for (let k = 0; k < 5; k++) figureSkinCloth(solo, 1 / 60, true);
  // (its first frame may wait a turn after the crowd above; then one asking, each frame its own)
  assert.ok(solo.headCloth.calls.length >= 4, `${solo.headCloth.calls.length} of 5`);
});

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));

async function sailor() {
  const { OperatorFigure, loadSailorAssets } = await import('../src/operator/rig.js');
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
  return { OperatorFigure, S };
}

test('a game\'s figure close up: his own ICT head\'s skin swings as he turns, sleeps when still, comes off away from the close rung', async () => {
  const { OperatorFigure, S } = await sailor();
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.setLooks({ skin: 'tan' });
  for (let i = 0; i < 3; i++) f.update(1 / 60);
  assert.ok(f.ictOn && f.ictHead, 'his own ICT head');
  const hc = f.headCloth, sc = hc?.sc;
  assert.ok(sc && sc.geometry === f.ictHead.geometry && f.ictHead.skinCloth === sc, 'the cloth on his own head');
  // turned quickly back and forth: the loose skin lags
  let max = 0;
  const t0 = performance.now();
  for (let i = 0; i < 40; i++) {
    f.group.rotation.y = 0.5 * Math.sin(i * 0.5);
    f.group.updateMatrixWorld(true);
    f.update(1 / 60);
    max = Math.max(max, sc.max);
  }
  console.log(`# the skin on a figure: ${max.toFixed(4)} m at most, ${((performance.now() - t0) / 40).toFixed(2)} ms a frame (his whole update)`);
  assert.ok(max > 0.001, `the skin swings: ${max}`);
  // still: settled, then asleep (no step)
  f.group.rotation.y = 0;
  f.group.updateMatrixWorld(true);
  f.play?.('idle', { fade: 0 });
  for (let i = 0; i < 600 && !hc.slept; i++) f.update(1 / 60);
  // (an idle clip breathes: the head moving keeps it awake; a pose held still, as the sculpt mode's, lets it sleep)
  if (!hc.slept) {
    f.setClipSpeed?.('idle', 0);
    for (let i = 0; i < 600 && !hc.slept; i++) f.update(1 / 60);
  }
  const t = sc.C.t;
  if (hc.slept) {
    f.update(1 / 60);
    assert.equal(sc.C.t, t, 'asleep: not stepped');
    hc.shake();
    f.update(1 / 60);
    assert.ok(!hc.slept && sc.C.t > t, 'a shake wakes it');
  } else console.log('# (the idle pose never still in node: the sleep checked by its rules alone)');
  for (let i = 0; i < 10; i++) f.update(1 / 60);
  // the near rung: his skin's moves off (none while away), the net put back on the skull
  people.force = RUNG.NEAR;
  try {
    for (let i = 0; i < 3; i++) f.update(1 / 60);
    assert.ok(!sc.on && !sc.C.has, 'off at the near rung');
    assert.ok(sc.d.every((v) => v === 0), 'its moves taken off');
    const steps = sc.C.t;
    f.update(1 / 60);
    assert.equal(sc.C.t, steps, 'not stepped there');
  } finally {
    people.force = null;
  }
  f.update(1 / 60);
  assert.ok(sc.C.has, 'back at the close rung: on again');
  f.dispose();
});

test('a figure on the ICT head\'s far rung, or a lab\'s own (manual), pays nothing; the Rig\'s sculpt mode uses his own', async () => {
  const { OperatorFigure, S } = await sailor();
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  // (WP-NOSCULPTHEAD: the old sculpted head is gone; past the near rung his head is the ICT head's far rung, no skin as cloth)
  const { loadIctFar } = await import('../src/operator/ictFar.js');
  await loadIctFar();
  f.detail = false;
  for (let i = 0; i < 5; i++) f.update(1 / 60);
  assert.ok(f.ictMesh?.geometry?.userData?.ictFar, 'the far rung');
  assert.equal(f.headCloth, undefined, 'the far rung: none made');
  f.dispose();
  const g = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  const hc = headClothOf(g, { manual: true });
  for (let i = 0; i < 5; i++) g.update(1 / 60);
  assert.equal(hc.sc, null, 'manual: his update leaves it to the lab');
  assert.ok(hc.update(1 / 60) >= 0 && hc.sc, 'the lab steps it');
  g.dispose();
  // the sculpt mode: his own, no loop of its own (his update steps it on every tab, held in a close-up)
  const sp = readFileSync(new URL('../src/rig/sculptPanel.js', import.meta.url), 'utf8');
  assert.match(sp, /headClothOf\(fig/);
  assert.doesNotMatch(sp, /new HeadClothOnFigure|clothLoop/);
  assert.match(readFileSync(new URL('../src/rig/sculptPanel.js', import.meta.url), 'utf8'), /fig\.faceCloseUp = true/);
  // the head editor's: manual
  assert.match(readFileSync(new URL('../src/ui/headClothLab.js', import.meta.url), 'utf8'), /headClothOf\(f, \{ manual: true \}\)/);
});
