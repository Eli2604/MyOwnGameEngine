import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { seeThrough, paneTau, glassVeil, PANE_TAU } from '../src/ai/glass.js';
import { perceive } from '../src/ai/perception.js';

// a window (2 × 2 m) standing across the line from (15, 1.5, 6) to (15, 1.5, 14)
function pane(params = {}, time = 13) {
  const sim = createSimulation({
    world: { size: [30, 5, 20], h: 0.25, ground: 'concrete' },
    weather: { time, day: 180, windSpeed: 0, sky: true },
    noFire: true,
    objects: [{ type: 'window', params: { width: 2, height: 2.2, ...params }, x: 15, z: 10 }],
  });
  sim.step(sim.dt);
  return sim;
}
const EYE = [15.1, 1.5, 6], FAR = [15.1, 1.5, 14];

test('through glass: plain glass dims the line; dirty, tinted, misted dim it more; frosted, a blind or a curtain hide what is beyond', () => {
  const sim = pane();
  const w = sim.world;
  assert.equal(w.windows.length, 1);
  const W = w.windows[0];
  const at = (light = { lightEye: 0.5, lightFar: 0.5 }) => seeThrough(w, EYE, FAR, light);
  const clear = at();
  assert.ok(clear.clear && clear.glass, 'seen through the pane');
  // (with no glass between, nothing taken off)
  assert.equal(seeThrough(w, [5, 1.5, 6], [5, 1.5, 14]).glass, false);
  const trans = {};
  for (const s of ['clear', 'dirty', 'tinted', 'misted', 'frosted']) {
    W.glass = { surface: s };
    trans[s] = at();
  }
  assert.ok(trans.clear.trans > trans.dirty.trans && trans.dirty.trans > trans.tinted.trans && trans.tinted.trans > trans.misted.trans, JSON.stringify(Object.fromEntries(Object.entries(trans).map(([k, v]) => [k, +v.trans.toFixed(3)]))));
  assert.equal(trans.frosted.clear, false, 'frosted: no shapes through it');
  W.glass = { surface: 'clear', wet: true };
  assert.ok(at().trans < trans.clear.trans, 'rain running down it');
  W.glass = { surface: 'clear', blind: 0.5 };
  const half = at();
  assert.ok(half.clear && half.trans < trans.clear.trans, 'a blind half down');
  W.glass = { surface: 'clear', blind: 1 };
  assert.equal(at().clear, false, 'a blind down');
  W.glass = { surface: 'clear', curtain: 1 };
  assert.equal(at().clear, false, 'a curtain drawn');
  // a params set in the editor (library/models/window.json) counts the same
  assert.equal(paneTau({ surface: 'frosted' }), Infinity);
  assert.ok(PANE_TAU.misted > PANE_TAU.dirty);
});

test('the light either side: from the dark into a lit room one sees in, from the lit room into the dark one sees one\'s own reflection; glare by day', () => {
  const sim = pane();
  const w = sim.world;
  const intoLit = seeThrough(w, EYE, FAR, { lightEye: 0.03, lightFar: 0.6 });
  const outOfLit = seeThrough(w, FAR, EYE, { lightEye: 0.6, lightFar: 0.03 });
  assert.ok(intoLit.trans > 2 * outOfLit.trans, `into the lit room ${intoLit.trans.toFixed(3)}, out of it ${outOfLit.trans.toFixed(3)}`);
  assert.ok(glassVeil(1, 0.35, 0.65) < glassVeil(1, 0.35, 0), 'the sun on the glass: glare');
  // a guard in the dark outside makes out a man in the lit room sooner than the man makes him out
  const los = (L) => (a, b) => seeThrough(w, a, b, L);
  const g = { p: [15.1, 0.25, 6], yaw: 0, anim: 'idle' };
  const m = { p: [15.1, 0.25, 14], yaw: Math.PI, anim: 'idle' };
  const steps = (obs, tgt, L) => {
    for (let k = 1; k < 600; k++) if (perceive(obs, tgt, 0.05, { now: 0, los: los(L), light: 1, prof: { sightRange: 30, fov: 200, peripheral: 0.5, react: 0.3, nightSight: 1, hearing: 1, hearingPad: 0 }, reflect: false }).seen) return k;
    return Infinity;
  };
  const outside = steps(g, m, { lightEye: 0.03, lightFar: 0.6 });
  const inside = steps({ ...m, aware: null }, { ...g }, { lightEye: 0.6, lightFar: 0.03 });
  assert.ok(outside < inside, `from the dark ${outside} steps, from the lit room ${inside}`);
});

test('agents look through a glazed door or a window before they go in (the guards\' and the squads\' sight line lets glass through)', () => {
  const sim = pane();
  const r = sim.ai.seeLine([15.1, 1.6, 6], [15.1, 1.6, 14]);
  assert.ok(r.clear && r.glass && r.trans < 1, 'through the pane, dimmed');
  // the plain test (a round, a path) still stops at it
  assert.equal(sim.ai.sightLine([15.1, 1.6, 6], [15.1, 1.6, 14]), false);
});
