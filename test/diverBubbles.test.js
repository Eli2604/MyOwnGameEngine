import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { MAT } from '../src/sim/materials.js';
import { breathOut, releaseAir, stepBubbles, stepBubblePatches, surfaceLitres, BREATH, PATCH, patchRadius, surfaceClutter, patchShow, patchOf } from '../src/sim/waterBody.js';
import { noticePatch, perceive, hears } from '../src/ai/perception.js';
import { breathState } from '../src/ai/swim.js';
import { tiersOf, QUALITY_LEVELS } from '../src/render/quality.js';

/** A pool `depth` m deep (h 0.25) over the middle of a 20 × 20 m world (as test/oneWater.test.js's). */
function pool(depth = 3) {
  const sim = createSimulation({ world: { size: [20, 5, 20], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [] });
  const w = sim.world;
  const g = 16;
  for (let x = 0; x < w.nx; x++) for (let z = 0; z < w.nz; z++) for (let y = 0; y < g; y++) w.setVoxel(w.idx(x, y, z), MAT.soil ?? 1);
  const n = Math.round(depth / w.h);
  for (let x = 8; x < 72; x++) for (let z = 8; z < 72; z++) for (let y = Math.max(0, g - n); y < g; y++) w.setVoxel(w.idx(x, y, z), MAT.water, { liquid: true });
  w.rebuildLists?.();
  w.updateDerived?.();
  w.time = 0;
  return { sim, w, surface: g * w.h };
}

/** Run a breathing pattern for T s at dt, stepping the bubbles and patches; returns the litres let go and when. */
function breathe(w, st, T, o, { dt = 0.05, at = (t) => [10, o.surface - o.depth, 10], weather = {}, each } = {}) {
  const out = [];
  for (let t = 0; t < T; t += dt) {
    w.time = t;
    const l = breathOut(w, st, at(t), dt, typeof o === 'function' ? o(t) : o);
    if (l > 0) out.push({ t, l });
    stepBubbles(w, dt);
    stepBubblePatches(w, dt, weather);
    each?.(t);
  }
  return out;
}

test('scuba: a breath out every breath, faster and bigger working hard; the same lungful deeper is more air at the surface and a wider patch', () => {
  const { w, surface } = pool(3);
  const rest = breathe(w, {}, 60, { kind: 'scuba', effort: 0, depth: 2, surface });
  const hard = breathe(pool(3).w, {}, 60, { kind: 'scuba', effort: 1.2, depth: 2, surface });
  assert.ok(rest.length >= 11 && rest.length <= 13, `resting ~12 a minute (${rest.length})`);
  assert.ok(hard.length >= 24 && hard.length <= 28, `working hard ~26 a minute (${hard.length})`);
  assert.ok(hard[0].l > 2 * rest[0].l * 0.95, `a bigger breath working (${rest[0].l.toFixed(2)} → ${hard[0].l.toFixed(2)} l)`);
  // deeper: (1 + d/10.33) times the air, and its patch wider
  assert.ok(surfaceLitres(2, 10) > 1.9 * surfaceLitres(2, 0), 'Boyle');
  assert.ok(patchRadius(8, surfaceLitres(2, 8)) > patchRadius(1, surfaceLitres(2, 1)) + 0.8, 'wider the deeper');
});

test('the patch boils up after the rise from his depth, by its size; a still diver feeds one patch, a moving one leaves a trail', () => {
  const { w, surface } = pool(3);
  let first = null;
  breathe(w, {}, 12, { kind: 'scuba', effort: 0.4, depth: 2.7, surface }, { each: (t) => (first ??= w.bubblePatches?.length ? t : null) });
  const firstBreath = 60 / (BREATH.rate + BREATH.rateWork * 0.4);
  const delay = first - firstBreath;
  assert.ok(Math.abs(delay - 2.7 / PATCH.rise) < 0.2, `up from 2.7 m in ${delay.toFixed(2)} s (${(2.7 / PATCH.rise).toFixed(2)})`);
  const still = w.bubblePatches.length;
  assert.equal(still, 1, `a still diver: one patch, fed (${still})`);
  assert.ok(w.bubbles.n > 10 && w.bubbles.popped > 0, 'and its bubbles drawn rising and bursting under it');
  // swimming along at 0.8 m/s: a trail of patches along his way, the newest last
  const M = pool(3);
  const diver = {};
  const made = new Map();
  let most = 0;
  breathe(M.w, diver, 20, { kind: 'scuba', effort: 0.8, depth: 2, surface: M.surface }, { at: (t) => [4 + 0.6 * t, M.surface - 2, 10], each: () => {
    for (const p of M.w.bubblePatches ?? []) made.set(p.id, p.x);
    most = Math.max(most, (M.w.bubblePatches ?? []).filter((p) => patchShow(p, M.w.time) > 0.05).length);
  } });
  const xs = [...made.values()];
  assert.ok(xs.length >= 5 && most >= 2, `a trail (${xs.length} patches, ${most} showing at once)`);
  for (let k = 1; k < xs.length; k++) assert.ok(xs[k] > xs[k - 1], 'along his way');
  const P = M.w.bubblePatches;
  assert.equal(patchOf(M.w, diver), P[P.length - 1], 'his newest');
  // its burble: heard at the surface close by, not across the water
  const n = M.w.noises.filter((q) => q.kind === 'bubbles');
  assert.ok(n.length >= 3 && n.every((q) => Math.abs(q.p[1] - M.surface) < 1e-6), `burbles at the surface (${n.length})`);
  const near = hears({ p: [n[0].p[0] + 6, M.surface, n[0].p[2]] }, n[0], { at: [n[0].p[0] + 6, M.surface + 1.6, n[0].p[2]] });
  const far = hears({ p: [n[0].p[0] + 30, M.surface, n[0].p[2]] }, n[0], { at: [n[0].p[0] + 30, M.surface + 1.6, n[0].p[2]] });
  assert.ok(near && !far, 'heard 6 m off, not 30');
});

test('a held breath: nothing at first, a trickle once the urge comes, a burst on his way up before he surfaces', () => {
  const { w, surface } = pool(3);
  const st = {};
  // 60 s held: the urge after 40 % of it; up from 2.5 m after 50 s
  const o = (t) => ({ kind: 'hold', effort: 0.5, depth: t < 50 ? 2.5 : Math.max(0.3, 2.5 - (t - 50) * 0.5), surface, held: t / 60, rising: t >= 50 });
  const out = breathe(w, st, 55, o);
  assert.ok(out.every((r) => r.t > 0.4 * 60 - 0.1), `nothing before the urge (first at ${out[0]?.t.toFixed(1)} s)`);
  const trickle = out.filter((r) => r.t < 50);
  assert.ok(trickle.length >= 5 && trickle.every((r) => r.l < 0.15), `a trickle (${trickle.length} puffs)`);
  const burst = out.filter((r) => r.t >= 50 && r.l > 1);
  assert.equal(burst.length, 1, 'one burst on the way up');
  assert.ok(o(burst[0].t).depth < BREATH.burstDepth, 'shallower than 3 m');
  // ai/swim.js gives the same rules to a soldier: his state for the simulation
  const m = { underDepth: 2, breath: 10 };
  assert.deepEqual(Object.keys(breathState(m, false, 0.5, 60, true, 3)).sort(), ['depth', 'effort', 'held', 'kind', 'rising', 'surface']);
  assert.equal(breathState(m, false, 0.5, 60, true, 3).kind, 'hold');
});

test('a rebreather: no bubbles, but for a leak, the loop vented on the way up, a purge and a bad seal', () => {
  const { w, surface } = pool(3);
  const base = { kind: 'rebreather', effort: 0.5, depth: 2.5, surface };
  assert.equal(breathe(w, {}, 60, base).length, 0, 'none on a good set');
  assert.ok(breathe(pool(3).w, {}, 30, { ...base, leak: 0.5 }).length >= 10, 'a leak: a stream');
  assert.ok(breathe(pool(3).w, {}, 30, { ...base, seal: true }).length >= 5, 'a bad seal: a puff each breath');
  // up from 2.5 m to 0.5: its loop's gas expanding, vented
  const up = breathe(pool(3).w, {}, 10, (t) => ({ ...base, depth: Math.max(0.5, 2.5 - 0.3 * t), rising: true }));
  const vented = up.reduce((a, r) => a + r.l, 0);
  assert.ok(up.length >= 1 && Math.abs(vented - (BREATH.loop * 2) / 10.33) < 0.35, `vented ${vented.toFixed(2)} l on the way up`);
  // a purge: half the loop at once
  const st = {};
  const p = breathe(pool(3).w, st, 1, { ...base, purge: true });
  assert.ok(p.length && p[0].l >= BREATH.loop * 0.5, 'a purge');
  // the soldier's set: ai/swim.js breathState
  const m = { underDepth: 3, diveGas: { kind: 'rebreather', leak: 0.2 }, kit: { badSeal: true } };
  const s = breathState(m, true, 0.4, 60, false, 4);
  assert.ok(s.kind === 'rebreather' && s.leak === 0.2 && s.seal, JSON.stringify(s));
});

test('the surface hides it: calm water shows it; rain, wind, chop and stirred water hide it', () => {
  assert.equal(surfaceClutter({}, { kind: 'pond', flow: [0, 0] }), 0);
  const rain = surfaceClutter({ rain: 8 }), wind = surfaceClutter({ windSpeed: 12 }, { kind: 'sea' }), chop = surfaceClutter({}, { kind: 'river', flow: [1.6, 0] });
  assert.ok(rain > 0.8 && wind > 0.7 && chop > 0.6, `rain ${rain.toFixed(2)}, wind ${wind.toFixed(2)}, chop ${chop.toFixed(2)}`);
  assert.ok(surfaceClutter({ windSpeed: 8 }, { kind: 'pond' }) < surfaceClutter({ windSpeed: 8 }, { kind: 'sea' }), 'a pond calmer than the sea in the same wind');
  assert.ok(surfaceClutter({ rain: 8, windSpeed: 12 }, { kind: 'sea' }) > 0.95, 'both: nothing to be seen');
});

/** A patch as the water makes it, `r` m wide, `litres` of air of late, made at t0. */
const patch = (x, z, { r = 0.8, litres = 2.5, t0 = 0, hide = 0, src = 'diver' } = {}) => ({ id: 1, x, z, s: 0, t0, tLast: 1e9, amt: litres, litres, depth: 3, r, boil: 2, src, hide });
/** How long (s) a watcher at the origin takes to notice P (Infinity: not in 20 s). */
function noticeTime(obs, P, ctx = {}) {
  for (let t = 0; t < 20; t += 0.1) if (noticePatch(obs, P, 0.1, { now: t, light: 1, ...ctx }).seen) return t;
  return Infinity;
}
const guard = (o = {}) => ({ p: [0, 2, 0], yaw: 0, senseKind: 'guard', ...o });

test('noticed only by one looking at it: by its size and how long it shows, the light, the surface and his alertness', () => {
  const ahead = noticeTime(guard(), patch(0, 15));
  const behind = noticeTime(guard(), patch(0, -15));
  assert.ok(ahead < 4 && behind === Infinity, `ahead ${ahead.toFixed(1)} s, behind him never`);
  // further off, smaller: later or never
  assert.ok(noticeTime(guard(), patch(0, 20)) > ahead, 'further, later');
  assert.ok(noticeTime(guard(), patch(0, 15, { r: 0.3, litres: 0.4 })) > ahead * 1.5, 'a small one, later');
  // at night (the naked eye) not at all; in the rain or a chop hardly
  assert.equal(noticeTime(guard(), patch(0, 15), { light: 0.02 }), Infinity, 'at night');
  assert.ok(noticeTime(guard(), patch(0, 15, { hide: 0.9 })) > 3 * ahead, 'rain on the water');
  // alert he looks for it: sooner
  assert.ok(noticeTime(guard({ alerted: true }), patch(0, 15)) < ahead * 0.75, 'alert, sooner');
  // a patch gone flat (its boil over) shows nothing
  const old = patch(0, 10);
  old.tLast = -10;
  assert.equal(patchShow(old, 0), 0);
  assert.equal(noticeTime(guard(), old), Infinity);
});

test('in a world a diver is located by his bubbles only once the patch is noticed; the player\'s by the same rule', () => {
  const { w, surface } = pool(3);
  const diver = { p: [10, surface - 2.5, 16], submerged: 2.3, bubbles: true, key: 'd', breathOut: { kind: 'scuba' } };
  const obs = { p: [10, surface, 2], yaw: 0, squad: 'R1' };
  // no patch yet: hidden (his bubbles still on their way up)
  const r0 = perceive(obs, diver, 0.1, { now: 0, light: 1, patchWorld: w, at: [10, surface - 2.3, 16] });
  assert.equal(r0.visible, false, 'no patch: not made out');
  // his patch up and showing: noticed, then he is
  let seenAt = null;
  breathe(w, diver, 20, { kind: 'scuba', effort: 0.6, depth: 2.5, surface }, { at: () => diver.p, each: (t) => { if (perceive(obs, diver, 0.05, { now: t, light: 1, patchWorld: w, at: [10, surface - 2.3, 16] }).seen) seenAt ??= t; } });
  assert.ok(seenAt != null && seenAt > 2.5 / PATCH.rise, `seen by his bubbles once they showed (${seenAt?.toFixed(1)} s)`);
  // the player's: the walk-through hands its own object as bubbleSrc
  const me = {};
  releaseAir(w, [5, surface - 2, 5], 2, { surface, src: me });
  for (let t = 20; t < 26; t += 0.1) (w.time = t), stepBubblePatches(w, 0.1, {});
  assert.ok(patchOf(w, me), 'your breath makes your patch');
});

test('drawn bubbles only near the eye (the quality tier\'s reach); the plume and patch always; patches capped', () => {
  const { w, surface } = pool(3);
  w.eye = [100, 10, 100];
  w.bubbleLod = { near: 40 };
  assert.equal(releaseAir(w, [10, surface - 2, 10], 1, { surface, src: 'a' }), 0, 'far from the eye: no bubbles to step');
  assert.equal(w.bubblePlumes.length, 1, 'its plume still rising');
  w.eye = [12, 5, 12];
  assert.ok(releaseAir(w, [10, surface - 2, 10], 1, { surface, src: 'a' }) > 10, 'near: drawn');
  // many divers: never more than PATCH.max patches, PATCH.plumes plumes
  for (let k = 0; k < 200; k++) releaseAir(w, [2 + (k % 16), surface - 1, 2 + Math.floor(k / 16)], 1, { surface, src: `d${k}` });
  assert.ok(w.bubblePlumes.length <= PATCH.plumes);
  for (let t = 0; t < 4; t += 0.1) (w.time = t), stepBubblePatches(w, 0.1, {});
  assert.ok(w.bubblePatches.length <= PATCH.max, `${w.bubblePatches.length} patches`);
  // the tiers: each draws fewer, nearer, plainer down the ladder
  const T = tiersOf('bubbles');
  for (let k = 1; k < QUALITY_LEVELS.length; k++) {
    const a = T[QUALITY_LEVELS[k - 1]], b = T[QUALITY_LEVELS[k]];
    assert.ok(a.near >= b.near && a.patches >= b.patches && a.far >= b.far && a.rings >= b.rings && a.patches <= 8, QUALITY_LEVELS[k]);
  }
});

test('the cost: 32 patches and 96 plumes stepped, 12 guards watching them, well under a millisecond a step', (t) => {
  const { w, surface } = pool(3);
  for (let k = 0; k < 32; k++) releaseAir(w, [3 + (k % 8) * 1.8, surface - 2, 3 + Math.floor(k / 8) * 3], 2, { surface, src: `d${k}` });
  for (let t = 0; t < 5; t += 0.1) (w.time = t), stepBubblePatches(w, 0.1, {});
  for (let k = 0; k < 96; k++) releaseAir(w, [10, surface - 2.5, 10], 0.5, { surface, src: `d${k % 32}` });
  const guards = Array.from({ length: 12 }, (_, k) => guard({ p: [k, surface, 0] }));
  const N = 200;
  const t0 = performance.now();
  for (let i = 0; i < N; i++) {
    w.time = 5 + i * 0.05;
    stepBubblePatches(w, 0.05, {});
    // (a guard looks four times a second: ai/enemies.js watchWater)
    if (i % 5 === 0) for (const g of guards) for (const P of w.bubblePatches) noticePatch(g, P, 0.25, { now: w.time, light: 1 });
  }
  const ms = (performance.now() - t0) / N;
  t.diagnostic(`${ms.toFixed(3)} ms a step`);
  assert.ok(ms < 1, `${ms.toFixed(3)} ms a step`);
});

test('the showcase (?scenario=diverBubbles): two scuba divers along the channel, the guard notices their patches and fires into them', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.diverBubbles));
  const w = sim.world;
  const divers = w.enemies.filter((e) => e.kit?.breather === 'scuba');
  assert.equal(divers.length, 2);
  let under = 0;
  for (let i = 0; i < 30 / sim.dt && !(w.bubbleLog ?? []).some((l) => /fires/.test(l.text)); i++) {
    sim.step(sim.dt);
    if (divers.some((d) => d.submerged > 1.5 && d.breathOut?.kind === 'scuba')) under++;
  }
  assert.ok(under > 10, 'they swim under on their sets');
  assert.ok(w.bubblePatches?.length > 0 || w.bubblePlumes?.length > 0, 'their patches');
  const log = (w.bubbleLog ?? []).map((l) => `${l.t.toFixed(1)} ${l.text}`);
  assert.ok(log.some((s) => /notices bubbles/.test(s)), log.join('\n'));
  assert.ok(log.some((s) => /fires into the bubbles/.test(s)), log.join('\n'));
});
