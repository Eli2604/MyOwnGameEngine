import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } from '../src/operator/ictHead.js';
import { strandArrays, scalpMask, ictSkull, bodyCapsules, insideCapsules } from '../src/operator/hairStrands.js';
import { HairChainSim } from '../src/operator/hairChains.js';
import { SWING, swingLevel, swingParams, affineInverse, HairSwing } from '../src/sim/hairSwing.js';
import { resolveGroom } from '../src/sim/groom.js';

// FEAT-289 (WP-HAIRSWING, the user's answer 483): the long hair's chains followed his head and chest in his figure's frame,
// not the world: walking, running or jumping it hung as if he stood still, and the wind only bent it in the shader. Now each
// link's free point is a damped spring in the world towards his pose: his body's motion swings it, the wind blows it, by
// the level of detail, kept out of the body.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H = ictShape(D, ictCoeffs(D)), n = D.n, se = skinEndOf(D), I = D.idx;
const P = headToFigure(H, n);
const N = new Float32Array(n * 3);
for (let i = 0; i < n; i++) N[i * 3 + 1] = 1;
const RAG = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human.ragdoll;
const caps = bodyCapsules(RAG);
const sm = (i) => scalpMask([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]]);
const BONES = { head: 5, neck: 4, chest: 3, nFig: 22 };
const src = { P, N, I, H, tri: (a, b, c) => (a < se && b < se && c < se ? Math.min(sm(a), sm(b), sm(c)) : 0), skull: ictSkull(H, se), caps, bones: BONES };
const built = {};
const chains = (style) => (built[style] ??= strandArrays(src, resolveGroom('human', { hair: style, hairColour: '#3b2a1a' }, null), style, { seed: 3 }).userData.chains);
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const HZ = 60, DT = 1 / HZ;

/** His figure's world matrix: at (x, y, z), turned yaw about the vertical (column-major). */
const world = (x, y, z, yaw = 0) => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, y, z, 1];
};
/** The used chains' mean tip offset from rest (figure space). */
function tipOffset(sim) {
  const { K, N: L } = sim.ch;
  let x = 0, y = 0, z = 0, k = 0;
  for (let i = 0; i < K; i++) {
    if (!sim.ch.chainUsed[i]) continue;
    const a = (i * (L + 1) + L) * 3;
    x += sim.p[a] - sim.r[a];
    y += sim.p[a + 1] - sim.r[a + 1];
    z += sim.p[a + 2] - sim.r[a + 2];
    k++;
  }
  return [x / k, y / k, z / k];
}
/** The deepest any used chain's link is in the body's colliders (m; < 0 clear). */
function deepest(sim) {
  const { K, N: L } = sim.ch;
  let d = -1;
  for (let i = 0; i < K; i++) {
    if (!sim.ch.chainUsed[i]) continue;
    for (let j = 1; j <= L; j++) {
      const a = (i * (L + 1) + j) * 3;
      d = Math.max(d, insideCapsules([sim.p[a], sim.p[a + 1], sim.p[a + 2]], caps));
    }
  }
  return d;
}
/**
 * Run a sim for `secs` with his figure moved by move(t) → world matrix, wind [x, y, z, gust]; level 'chain' by default.
 * → { sim, samples: [[t, tip offset]], deep }.
 */
function run(style, secs, move, o = {}) {
  const sim = new HairChainSim(chains(style));
  const env = { world: null, wind: o.wind ?? [0, 0, 0, 0], style, wet: o.wet ?? 0, shelter: o.shelter ?? 1, level: o.level ?? 'chain' };
  const out = [];
  let deep = -1;
  for (let f = 0; f <= secs * HZ; f++) {
    const t = f * DT;
    env.world = move(t);
    sim.step(DT, ID, ID, caps, o.mode ?? 'dyn', env);
    out.push([t, tipOffset(sim)]);
    deep = Math.max(deep, deepest(sim));
  }
  return { sim, samples: out, deep };
}
/** The strength of a series at frequency f (Hz): its DFT's magnitude there (the mean taken off). */
function at(series, f) {
  const m = series.reduce((s, [, v]) => s + v, 0) / series.length;
  let re = 0, im = 0;
  for (const [t, v] of series) (re += (v - m) * Math.cos(2 * Math.PI * f * t)), (im += (v - m) * Math.sin(2 * Math.PI * f * t));
  return (2 * Math.hypot(re, im)) / series.length;
}
const range = (series) => Math.max(...series.map((e) => e[1])) - Math.min(...series.map((e) => e[1]));
const comp = (samples, k, t0 = 0, t1 = Infinity) => samples.filter(([t]) => t >= t0 && t <= t1).map(([t, o]) => [t, o[k]]);

// a walk: 1.4 m/s forward (+z), a step every 0.5 s (his body bobbing 2.5 cm and surging ±0.15 m/s), swaying side to side each stride
const walk = (t) => world(0.02 * Math.sin(2 * Math.PI * t), 0.025 * Math.sin(4 * Math.PI * t), 1.4 * t + 0.012 * Math.sin(4 * Math.PI * t));
// a run: 3.5 m/s, a step every 0.36 s, bobbing 6 cm, surging ±0.26 m/s (±4.6 m/s²: a runner's to and fro; the first
// version's ±0.87 m/s, ±1.5 g a step, shook the ponytail ±15 cm to and fro, more than any runner does)
const run_ = (t) => world(0.03 * Math.sin(Math.PI * t / 0.36), 0.06 * Math.sin(2 * Math.PI * t / 0.36), 3.5 * t + 0.015 * Math.sin(2 * Math.PI * t / 0.36));
const still = () => world(0, 0, 0);

test('the rules: a style\'s swing (wet heavier and stiffer), the level of detail by the chains\' mode and the distance', () => {
  for (const s of ['default', 'ponytail', 'long', 'braids']) {
    const S = SWING.styles[s];
    assert.ok(S.k[0] > S.k[1] && S.max[1] > S.max[0], `${s}: the root stiffer, the tip freer`);
  }
  const dry = swingParams('ponytail', 0), wet = swingParams('ponytail', 1);
  assert.ok(wet.k[1] > dry.k[1] && wet.drag < dry.drag && wet.max[1] < dry.max[1], 'wet hair stiffer, less blown, swinging less far');
  assert.deepEqual(swingParams('nothing'), swingParams('default'));
  assert.equal(swingLevel('dyn', 1), 'chain');
  assert.equal(swingLevel('dyn', SWING.lod.chainDist + 1), 'sway');
  // (WP-HAIRCHAINS: the shells' rung swings fully too within reach: the distance decides, by the tier)
  assert.equal(swingLevel('settle', 1), 'chain');
  assert.equal(swingLevel('settle', SWING.lod.chainDist + 1), 'sway');
  assert.equal(swingLevel('dyn', SWING.lod.swayDist + 1), 'none');
  assert.equal(swingLevel('rigid', 1), 'none');
  // the world matrix's inverse (turned, scaled, moved)
  const M = world(3, 1, -2, 0.7).map((v, k) => (k < 11 && k % 4 !== 3 ? v * 1.3 : v)), Mi = affineInverse(M);
  const p = [0.3, 1.5, -0.1], w = [0, 1, 2].map((r) => M[r] * p[0] + M[4 + r] * p[1] + M[8 + r] * p[2] + M[12 + r]);
  const b = [0, 1, 2].map((r) => Mi[r] * w[0] + Mi[4 + r] * w[1] + Mi[8 + r] * w[2] + Mi[12 + r]);
  assert.ok(Math.hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]) < 1e-9);
});

test('standing still in still air: nothing swings (the chains as WP-HAIR3 left them)', () => {
  const r = run('ponytail', 3, still);
  const a = new HairChainSim(chains('ponytail'));
  for (let f = 0; f <= 3 * HZ; f++) a.step(DT, ID, ID, caps, 'dyn');
  let d = 0;
  for (let k = 0; k < a.p.length; k++) d = Math.max(d, Math.abs(a.p[k] - r.sim.p[k]));
  assert.ok(d < 1e-6, `${(d * 1000).toFixed(3)} mm off the chains without the swing`);
});

test('a woman walking: her ponytail\'s tip moves with her steps (the stride\'s sway, the steps\' bob), out of her body', () => {
  const r = run('ponytail', 6, walk);
  const x = comp(r.samples, 0, 2), y = comp(r.samples, 1, 2), z = comp(r.samples, 2, 2);
  // (side to side once a stride, 1 Hz; up and down and to and fro each step, 2 Hz)
  const fx = [0.5, 1, 1.5, 3].map((f) => at(x, f)), fy = [0.5, 1, 2, 3].map((f) => at(y, f));
  assert.ok(fx[1] > 0.003 && fx[1] > fx[0] && fx[1] > fx[2] && fx[1] > fx[3], `side to side at the stride: ${fx.map((v) => (v * 1000).toFixed(1)).join(', ')} mm at 0.5, 1, 1.5, 3 Hz`);
  assert.ok(fy[2] > 0.001 && fy[2] > fy[0] && fy[2] > fy[1] && fy[2] > fy[3], `the bob at the step: ${fy.map((v) => (v * 1000).toFixed(1)).join(', ')} mm at 0.5, 1, 2, 3 Hz`);
  assert.ok(range(z) > 0.002, 'to and fro too');
  assert.ok(r.deep < 0.002, `a link ${(r.deep * 1000).toFixed(1)} mm in her body`);
  // (and still, the same chains: the swing is the walk's)
  const s = run('ponytail', 6, still);
  assert.ok(range(comp(s.samples, 0, 2)) < 0.0005, 'standing, nothing');
});

test('running: a larger swing than walking, the hair streamed back by the air', () => {
  const w = run('ponytail', 6, walk), r = run('ponytail', 6, run_);
  const sw = Math.hypot(range(comp(w.samples, 0, 2)), range(comp(w.samples, 1, 2)), range(comp(w.samples, 2, 2)));
  const sr = Math.hypot(range(comp(r.samples, 0, 2)), range(comp(r.samples, 1, 2)), range(comp(r.samples, 2, 2)));
  assert.ok(sr > sw * 1.25, `running ${(sr * 1000).toFixed(0)} mm, walking ${(sw * 1000).toFixed(0)} mm`);
  const back = (S) => comp(S.samples, 2, 2).reduce((s, e) => s + e[1], 0) / comp(S.samples, 2, 2).length;
  assert.ok(back(r) < back(w) - 0.005, `streamed back: running ${(back(r) * 1000).toFixed(0)} mm, walking ${(back(w) * 1000).toFixed(0)} mm (z)`);
  assert.ok(r.deep < 0.002, `a link ${(r.deep * 1000).toFixed(1)} mm in her body`);
});

test('a jump: the hair lifts in the air, is thrown down on landing and settles within 3 s', () => {
  const t0 = 1, v0 = 2.5, air = (2 * v0) / 9.8;
  const jump = (t) => {
    const tau = t - t0;
    return world(0, tau > 0 && tau < air ? v0 * tau - 4.9 * tau * tau : 0, 0);
  };
  const r = run('ponytail', t0 + air + 4, jump);
  const y = comp(r.samples, 1);
  const lift = Math.max(...y.filter(([t]) => t > t0 + 0.15 && t < t0 + air).map((e) => e[1]));
  assert.ok(lift > 0.02, `the tip lifted ${(lift * 1000).toFixed(0)} mm in the air`);
  const landed = t0 + air;
  const after = r.samples.filter(([t]) => t > landed + 3);
  const worst = Math.max(...after.map(([, o]) => Math.hypot(...o)));
  assert.ok(worst < 0.01, `3 s after landing still ${(worst * 1000).toFixed(1)} mm off its rest`);
  const swingAfter = Math.max(...r.samples.filter(([t]) => t > landed && t < landed + 1).map(([, o]) => Math.hypot(...o)));
  assert.ok(swingAfter > 0.01, `it swings after landing (${(swingAfter * 1000).toFixed(0)} mm)`);
  assert.ok(r.deep < 0.002, `a link ${(r.deep * 1000).toFixed(1)} mm in her body`);
});

test('a turn swings it out; a cut (a teleport) does not', () => {
  // (a half turn in 0.6 s, then still)
  const turn = (t) => world(0, 0, 0, t < 1 ? 0 : t < 1.6 ? (Math.PI * (t - 1)) / 0.6 : Math.PI);
  const r = run('longWoman', 3, turn);
  const out = Math.max(...r.samples.filter(([t]) => t > 1 && t < 2).map(([, o]) => Math.hypot(o[0], o[2])));
  assert.ok(out > 0.01, `the tips swung ${(out * 1000).toFixed(0)} mm round`);
  assert.ok(r.deep < 0.002, `a link ${(r.deep * 1000).toFixed(1)} mm in her body`);
  const cut = run('longWoman', 2, (t) => world(t < 1 ? 0 : 40, 0, 0));
  const jumpOff = Math.max(...cut.samples.map(([, o]) => Math.hypot(...o)));
  assert.ok(jumpOff < 0.001, `a teleport swung it ${(jumpOff * 1000).toFixed(1)} mm`);
});

test('a 10 m/s side wind bends it downwind (less under a hat, less when wet), never into the body', () => {
  const W = [10, 0, 0, 0];
  const r = run('ponytail', 4, still, { wind: W }), hat = run('ponytail', 4, still, { wind: W, shelter: SWING.wind.shelter }), wet = run('ponytail', 4, still, { wind: W, wet: 1 });
  const mx = (S) => comp(S.samples, 0, 2).reduce((s, e) => s + e[1], 0) / comp(S.samples, 0, 2).length;
  assert.ok(mx(r) > 0.05, `downwind ${(mx(r) * 1000).toFixed(0)} mm`);
  assert.ok(mx(hat) < mx(r) * 0.8 && mx(hat) > 0, `under a hat ${(mx(hat) * 1000).toFixed(0)} mm`);
  assert.ok(mx(wet) < mx(r), `wet ${(mx(wet) * 1000).toFixed(0)} mm`);
  // (turned round, his back to the wind: the hair blown about his neck, still out of him)
  const back = run('longWoman', 4, still, { wind: [0, 0, 10, 0.5] }), front = run('longWoman', 4, still, { wind: [0, 0, -10, 0.5] });
  for (const S of [r, hat, wet]) assert.ok(S.deep < 0.002, `a link ${(S.deep * 1000).toFixed(1)} mm in the body`);
  // (blown forward over the shoulders: in the crease where an arm meets the torso a link can be wedged a little, as WP-HAIR3's)
  for (const S of [back, front]) assert.ok(S.deep < 0.006, `a link ${(S.deep * 1000).toFixed(1)} mm in the body`);
  // the gusts move it (a moderate wind: at 10 m/s the hair is as far over as max lets it, gusting or not)
  const g = run('ponytail', 6, still, { wind: [4, 0, 0, 1] }), s4 = run('ponytail', 6, still, { wind: [4, 0, 0, 0] });
  assert.ok(range(comp(g.samples, 0, 2)) > range(comp(s4.samples, 0, 2)) + 0.002, 'the gusts move it more');
});

test('by detail level: the middle rung one spring for all (it still sways downwind), far off none', () => {
  const W = [10, 0, 0, 0];
  const mid = run('ponytail', 4, still, { wind: W, level: 'sway', mode: 'settle' });
  assert.ok(mid.sim.swing?.n === 1, 'one spring');
  const mx = comp(mid.samples, 0, 2).reduce((s, e) => s + e[1], 0) / comp(mid.samples, 0, 2).length;
  assert.ok(mx > 0.02, `the middle rung sways ${(mx * 1000).toFixed(0)} mm downwind`);
  assert.ok(mid.deep < 0.002, `a link ${(mid.deep * 1000).toFixed(1)} mm in the body`);
  // far off: no swing at all, the chains as without it
  const far = run('ponytail', 3, walk, { wind: W, level: 'none', mode: 'rigid' });
  assert.equal(far.sim.swing, null, 'no swing far off');
  const plain = new HairChainSim(chains('ponytail'));
  for (let f = 0; f <= 3 * HZ; f++) plain.step(DT, ID, ID, [], 'rigid');
  let d = 0;
  for (let k = 0; k < plain.p.length; k++) d = Math.max(d, Math.abs(plain.p[k] - far.sim.p[k]));
  assert.ok(d < 1e-9, 'far off, exactly the chains without the swing');
  // a level change starts again from the pose
  const sim = new HairChainSim(chains('ponytail'));
  const env = { world: world(0, 0, 0), wind: W, style: 'ponytail', level: 'chain' };
  for (let f = 0; f < 60; f++) sim.step(DT, ID, ID, caps, 'dyn', env);
  const a = sim.swing;
  sim.step(DT, ID, ID, caps, 'settle', { ...env, level: 'sway' });
  assert.ok(sim.swing !== a && sim.swing.n === 1, 'a new spring at the new level');
});

test('the swing alone: a free point sprung to a target that falls lifts off it, then settles back (HairSwing)', () => {
  const S = new HairSwing(1), par = swingParams('ponytail');
  const b = [0, 1.3, -0.1], out = [0, 0, 0];
  let lift = 0;
  for (let f = 0; f < 240; f++) {
    const t = f * DT, y = t > 0.5 && t < 1 ? -4.9 * (t - 0.5) ** 2 : t >= 1 ? -1.225 : 0;
    S.begin(DT, world(0, y, 0), [0, 0, 0, 0], par);
    S.point(0, b, 1, 0, out);
    S.commit(0, out);
    if (t < 1) lift = Math.max(lift, out[1] - b[1]);
    if (f === 239) assert.ok(Math.hypot(out[0] - b[0], out[1] - b[1], out[2] - b[2]) < 0.01, 'settled');
  }
  assert.ok(lift > 0.03 && lift <= par.max[1] + 1e-9, `lifted ${(lift * 1000).toFixed(0)} mm (at most max)`);
});
