// FEAT-2: the parachutes on the one cloth, cable and air physics (sim/parachute.js, sim/ejection.js Chute;
// their kinds src/files/rules/chutes.json): opening from the pack, a steady descent by the air law and not a fixed
// speed, the near net's descent the far form's, drift, a ram-air's glide, a drogue's drag, collapse and dragging
// on the ground, the water, a downdraught, a round through it, a snag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chute } from '../src/sim/ejection.js';
import { CHUTE_KINDS, CHUTE_BODY, steadyGlide, airDensity, canopyLaw, chuteDrift } from '../src/sim/parachute.js';

const DT = 1 / 60;
const flat = () => ({ y: 0, water: false });

/** A man falling free at 40 m/s from y0, his pack opening at once: stepped T s (env: near or far). → { c, sink, fwd } (means over the last `last` s). */
function fall({ kind = 'round', y0 = 1500, T = 30, last = 10, near = false, wind = [0, 0], heading = 0, env = {}, mass } = {}) {
  const c = new Chute({ p: [0, y0, 0], v: [0, -40, 0], heading, kind, mass });
  c.phase = 'free';
  c.t = 1.0;
  let sink = 0, fwd = 0, vx = 0, n = 0;
  const ev = [];
  for (let t = 0; t < T; t += DT) {
    ev.push(...c.step(DT, {}, wind, flat, { near, ...env }));
    if (t > T - last && c.open) (sink -= c.v[1]), (fwd += Math.hypot(c.v[0], c.v[2])), (vx += c.v[0]), n++;
  }
  return { c, ev, sink: sink / n, fwd: fwd / n, vx: vx / n };
}

test('the kinds are data: a round, a ram-air square, a drogue, a cargo round, the flares\' chutes', () => {
  for (const k of ['round', 'ramAir', 'drogue', 'cargo', 'signalFlare', 'illumFlare']) assert.ok(CHUTE_KINDS[k]?.S > 0, k);
  assert.equal(CHUTE_KINDS.ramAir.shape, 'square');
  assert.ok(CHUTE_KINDS.cargo.payload >= 1000);
  // (the air thins with height)
  assert.ok(airDensity(3000) < 0.75 * airDensity(0));
});

test('a round opens from its pack by the air coming past him (its net near the eye) and settles to a steady descent by the law', () => {
  const { c, ev, sink, fwd } = fall({ near: true });
  assert.ok(ev.includes('open'));
  assert.equal(c.phase, 'open');
  assert.equal(c.canopy.lod, 'near', 'its net simulated');
  assert.ok(c.canopy.net && c.canopy.lines.length >= 20, 'its lines cords of the net');
  // (its descent from its kind's drag and lift in the air there, not a set number)
  const G = steadyGlide('round', 100, airDensity(c.p[1] + 120));
  assert.ok(Math.abs(sink - G.sink) / G.sink < 0.12, `sink ${sink.toFixed(2)} m/s, the law's ${G.sink.toFixed(2)}`);
  assert.ok(sink > 4 && sink < 7, 'a believable rate');
  assert.ok(fwd > 1.5, `a steerable round drives forward (${fwd.toFixed(2)} m/s)`);
  // (the risers carry him: their pull about his weight)
  const F = Math.hypot(...c.canopy.F);
  assert.ok(F > 0.75 * 100 * 9.81 && F < 1.25 * 100 * 9.81, `the risers' pull ${F.toFixed(0)} N`);
});

test('the far form (the filled shape) comes down as the near net does: a round, a cargo round, a drogue', () => {
  for (const [kind, T] of [['round', 30], ['cargo', 40], ['drogue', 12]]) {
    const far = fall({ kind, T, last: kind === 'drogue' ? 4 : 10 });
    const near = fall({ kind, T, last: kind === 'drogue' ? 4 : 10, near: true });
    assert.equal(near.c.canopy.lod, 'near', kind);
    assert.ok(Math.abs(near.sink - far.sink) / far.sink < 0.12, `${kind}: near ${near.sink.toFixed(2)}, far ${far.sink.toFixed(2)} m/s`);
  }
});

test('it drifts with the wind', () => {
  // (heading square to the wind: its drive across it)
  const still = fall({ heading: Math.PI / 2, T: 25 });
  const blown = fall({ heading: Math.PI / 2, T: 25, wind: [6, 0] });
  assert.ok(Math.abs(still.vx) < 0.5);
  assert.ok(Math.abs(blown.vx - 6) < 0.6, `downwind at ${blown.vx.toFixed(2)} m/s in a 6 m/s wind`);
  const nearBlown = fall({ heading: Math.PI / 2, T: 25, wind: [6, 0], near: true });
  assert.ok(Math.abs(nearBlown.vx - 6) < 1, `near: ${nearBlown.vx.toFixed(2)} m/s`);
});

test('a ram-air square glides forward; its toggles brake it (a flare)', () => {
  const { c, sink, fwd } = fall({ kind: 'ramAir', T: 30 });
  const G = steadyGlide('ramAir', 100, airDensity(c.p[1] + 100));
  assert.ok(fwd / sink > 2, `glide ${(fwd / sink).toFixed(2)} (${fwd.toFixed(1)} forward, ${sink.toFixed(1)} down)`);
  assert.ok(Math.abs(fwd - G.forward) / G.forward < 0.12);
  // both toggles: its sink checked for a moment
  const s0 = -c.v[1];
  let least = s0;
  for (let t = 0; t < 2; t += DT) (c.step(DT, { flare: true }, [0, 0], flat), (least = Math.min(least, -c.v[1])));
  assert.ok(least < 0.6 * s0, `flared: ${least.toFixed(2)} m/s down (${s0.toFixed(2)} before)`);
  assert.equal(c.pose(), 'flare');
});

test("a drogue's drag: q·S·Cd, a fall it slows only to its own steady speed", () => {
  const K = CHUTE_KINDS.drogue;
  const F = canopyLaw(K, 1, [0, 40, 0], 1.225);
  assert.ok(Math.abs(F[1] - 0.5 * 1.225 * 1600 * K.S * K.Cd) < 1e-6 && Math.abs(F[0]) < 1e-9);
  const { sink } = fall({ kind: 'drogue', T: 12, last: 4 });
  const want = Math.sqrt((2 * 100 * 9.81) / (airDensity(1000) * (K.S * K.Cd + CHUTE_BODY.CdA)));
  assert.ok(sink > 20 && Math.abs(sink - want) / want < 0.15, `${sink.toFixed(1)} m/s (≈ ${want.toFixed(1)})`);
  // (a flare's little chute: chuteDrift, the same law)
  const v = [0, 0, 0];
  for (let t = 0; t < 5; t += 0.05) chuteDrift(v, 'signalFlare', null, 0.05, [3, 0, 0]);
  assert.ok(Math.abs(-v[1] - steadyGlide('signalFlare', undefined, undefined, 0).sink) < 0.1 && Math.abs(v[0] - 3) < 0.1);
});

/** Down onto flat ground (or water) from 60 m, then on for T s after; → { c, ev, x0 (where he came down) }. */
function land({ near, wind = [0, 0], water = false, T = 30 }) {
  const c = new Chute({ p: [0, 60, 0], v: [0, -5, 0], heading: 0 });
  c.phase = 'free';
  c.t = 1.0;
  const ground = () => ({ y: 0, water });
  const ev = [];
  let x0 = null, t = 0, minCy = Infinity;
  for (; t < 60 && (x0 == null || t < x0.t + T); t += DT) {
    ev.push(...c.step(DT, {}, wind, ground, { near }));
    if (c.down && x0 == null) x0 = { x: c.p[0], t };
    if (c.down && c.canopy.net) minCy = Math.min(minCy, c.canopy.measure().c[1]);
  }
  return { c, ev, x0: x0.x, minCy };
}

test('on the ground in still air the canopy falls in on itself; in a wind it fills and drags him until he gets it off', () => {
  for (const near of [true, false]) {
    const calm = land({ near, T: 15 });
    assert.ok(calm.ev.includes('plf') || calm.ev.includes('land'));
    assert.ok(Math.abs(calm.c.p[0] - calm.x0) < 0.1, `${near ? 'near' : 'far'}: not dragged in still air`);
    if (near) assert.ok(calm.minCy < 1, `its cloth down on the ground (${calm.minCy.toFixed(2)} m)`);
    else assert.ok(calm.c.canopy.fill < 0.15, `fallen in (${calm.c.canopy.fill.toFixed(2)})`);
    const blown = land({ near, wind: [10, 0], T: 10 });
    const d = blown.c.p[0] - blown.x0;
    assert.ok(d > 3, `${near ? 'near' : 'far'}: dragged ${d.toFixed(1)} m in a 10 m/s wind`);
    assert.ok(blown.ev.includes('released') && !blown.c.attached, 'he got it off');
    assert.equal(blown.c.dragged, false);
  }
});

test('into the water: afloat, the canopy coming down over him in a light wind', () => {
  for (const near of [true, false]) {
    const { ev } = land({ near, water: true, T: 15 });
    assert.ok(ev.includes('splashdown') && ev.includes('canopyOver'), `${near ? 'near' : 'far'}: ${ev.join(', ')}`);
  }
});

test('a downdraught takes the air out of its mouth: it collapses, then fills again', () => {
  for (const near of [false, true]) {
    let T = 0, least = 1;
    const windAt = (p, out) => ((out[0] = 0), (out[1] = T > 20 && T < 22 ? -10 : 0), (out[2] = 0), out);
    const c = new Chute({ p: [0, 1500, 0], v: [0, -40, 0], kind: 'round' });
    c.phase = 'free';
    c.t = 1;
    for (; T < 32; T += DT) {
      c.step(DT, {}, [0, 0], flat, { near, windAt });
      if (T > 20 && T < 24) least = Math.min(least, c.canopy.fill);
    }
    assert.ok(least < 0.85, `${near ? 'near' : 'far'}: collapsed to ${least.toFixed(2)}`);
    assert.ok(c.canopy.fill > 0.9, 'filled again');
  }
});

test('near: a round holes its cloth; a branch snags it (it holds or tears)', () => {
  const { c } = fall({ near: true, T: 12, y0: 300 });
  const N = c.canopy.net;
  const M = c.canopy.measure();
  assert.ok(c.shoot([M.c[0] + 30, M.c[1] + 0.3, M.c[2] + 0.2], [-1, 0, 0], 60) >= 1);
  assert.equal(N.holes?.length, 1);
  const snags = [{ p: [M.c[0] + c.v[0], M.c[1] + c.v[1] + 1.5, M.c[2]], r: 0.6, strength: 0, name: 'a branch' }];
  for (let t = 0; t < 6; t += DT) c.step(DT, {}, [0, 0], flat, { near: true, snags });
  const ev = c.canopy.events.map((e) => e.type);
  assert.ok(ev.includes('canopySnagged'), ev.join(', '));
  // (his weight on one caught point: it holds him there, or it rips)
  assert.ok(Math.abs(c.v[1]) < 1.5 || ev.includes('clothTorn'));
});
