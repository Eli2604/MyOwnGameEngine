import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCar } from '../src/sim/cars.js';
import { carWinter } from '../src/sim/carWinter.js';
import {
  wiperBlades, wiperState, stepWipersOf, stepCarWipers, setWiperMode, setRearWiper, wiperStatus, bladeAngle, advanceWiper, autoWiperMode, washer, splashGlass, intDelay, WIPERS,
} from '../src/sim/carWipers.js';
import { rigOf } from '../src/rig/rigFiles.js';
import { buildShapedCar, poseShapedWipers, SHAPED_OBJECTS } from '../src/render/carShape.js';
import { loadObjectFiles } from '../src/render/objectFiles.js';

// FEAT-356. The user, 2026-12-25: "the wipers of the cars are rigged and animated according to weather conditions."

await loadObjectFiles(SHAPED_OBJECTS);
const SIZES = { sedan: [4.2, 1.8, 1.45], suv: [4.4, 1.85, 1.8], van: [5.2, 2, 2], truck: [7.5, 2.4, 3] };
const carOf = (fam, params = {}) => {
  const [L, W, H] = SIZES[fam];
  return newCar({ length: L, width: W, height: H, ...params });
};
const DEG = Math.PI / 180;
const run = (c, s, env, dt = 0.02) => {
  for (let t = 0; t < s - 1e-9; t += dt) stepWipersOf(c, dt, env);
  return c;
};

test('the wipers are rigged parts of the shaped cars and vans (their rig file), parked low when dry; rear ones where the body has a rear wiper', () => {
  for (const fam of Object.keys(SIZES)) assert.ok(rigOf('shaped-cars', fam).wipers?.front, `${fam}: its wipers in shaped-cars.rig.json`);
  const rear = { sedan: false, suv: true, van: true, truck: false };
  for (const fam of Object.keys(SIZES)) {
    const c = carOf(fam);
    const B = wiperBlades(c);
    const front = B.filter((b) => b.front);
    assert.equal(front.length, 2, `${fam}: two arms on the windscreen`);
    assert.equal(B.some((b) => !b.front), rear[fam], `${fam}: a rear wiper ${rear[fam]}`);
    for (const b of B) {
      // (on the scuttle: just under the glass's foot; the blade within the pane's height)
      assert.ok(b.pivot[1] < 0 && b.pivot[1] > -0.1, `${fam} ${b.id}: pivot under the foot`);
      assert.ok(b.arm + b.len / 2 < b.h * 1.05, `${fam} ${b.id}: the blade on the glass`);
    }
    // dry, the ignition on: parked (at the park angle) and staying there
    c.running = true;
    run(c, 5, { rain: 0 });
    assert.equal(wiperStatus(c).mode, 'off');
    for (const b of B) assert.ok(Math.abs(bladeAngle(c, b) - b.park) < 1e-9, `${fam} ${b.id} parked`);
    // drawn: an arm and a blade per wiper on the body, parked along the foot
    const m = buildShapedCar(c, { detail: 2 });
    assert.equal(m.wipers.length, B.length);
    poseShapedWipers(m, c);
    for (const w of m.wipers) {
      assert.ok(m.body.getObjectByName(`car:wiper:${w.b.id}`), `${fam}: car:wiper:${w.b.id}`);
      assert.ok(Math.abs(w.spin.rotation.z - w.b.park) < 1e-9);
      assert.equal(w.spin.children.length, 2, 'an arm and a blade');
    }
    assert.ok(m.ownGlass, `${fam}: its glass's own material (the drops off behind the blades)`);
    m.dispose();
  }
  // tandem: parked the same way; opposed (the truck's file): from the ends, parked towards each other
  const sedan = wiperBlades(carOf('sedan')).filter((b) => b.front), truck = wiperBlades(carOf('truck')).filter((b) => b.front);
  assert.deepEqual(sedan.map((b) => b.dir), [1, 1]);
  assert.deepEqual(truck.map((b) => b.dir).sort(), [-1, 1]);
});

test('the automatic setting follows the rain on the glass: off dry, intermittent in drizzle, slow, fast as it grows; down with hysteresis; off with the ignition off', () => {
  const A = WIPERS.auto;
  assert.equal(autoWiperMode(0, 'off', A), 'off');
  assert.equal(autoWiperMode(0.5, 'off', A), 'int');
  assert.equal(autoWiperMode(4, 'off', A), 'slow');
  assert.equal(autoWiperMode(12, 'off', A), 'fast');
  // (stepping down only below down × its threshold)
  assert.equal(autoWiperMode(A.fast * 0.9, 'fast', A), 'fast');
  assert.equal(autoWiperMode(A.fast * A.down * 0.9, 'fast', A), 'slow');
  assert.equal(autoWiperMode(A.slow * 0.8, 'slow', A), 'slow');
  assert.equal(autoWiperMode(0, 'fast', A), 'off');
  // intermittent waits longer the lighter the rain
  assert.ok(intDelay(0.2) > intDelay(2));
  // a car: its ignition on, through the rain's rates
  const c = carOf('sedan');
  c.running = true;
  const seen = [];
  for (const rain of [0, 0.6, 4, 15, 0]) {
    run(c, A.hold + 1, { rain });
    seen.push(wiperStatus(c).mode);
  }
  assert.deepEqual(seen, ['off', 'int', 'slow', 'fast', 'off']);
  // driving into the rain: more on the glass, a faster setting
  const d = carOf('sedan');
  d.running = true;
  run(d, 1, { rain: 2 });
  assert.equal(wiperStatus(d).mode, 'int');
  d.u = 10;
  run(d, A.hold + 1, { rain: 2 });
  assert.equal(wiperStatus(d).mode, 'slow');
  // the ignition off, no one at the wheel: auto parks them
  c.running = false;
  run(c, 1, { rain: 15 });
  assert.equal(wiperStatus(c).mode, 'off');
  run(c, 2, { rain: 15 });
  assert.equal(c.wipers.ph, 'park');
});

test('a real wiper\'s sweep: up through its sweep fastest mid-way, a short pause at the top, back, a pause at park; intermittent waits at park', () => {
  const c = carOf('sedan');
  setWiperMode(c, 'slow');
  const b = wiperBlades(c)[0];
  const sp = WIPERS.speeds.slow;
  const dt = 0.005;
  const a = [];
  for (let t = 0; t < 3; t += dt) a.push(bladeAngle(run(c, dt, {}, dt), b));
  const top = Math.max(...a);
  assert.ok(Math.abs(top - (b.park + b.sweep)) < 1e-6, `to the top of its sweep: ${top / DEG}°`);
  // the pauses: the angle held at the top for pauseTop, at park for pausePark
  const held = (v) => {
    let best = 0, run = 0;
    for (const x of a) (run = Math.abs(x - v) < 1e-6 ? run + 1 : 0), (best = Math.max(best, run));
    return best * dt;
  };
  assert.ok(Math.abs(held(top) - sp.pauseTop) < 3 * dt, `held at the top ${held(top)} s`);
  assert.ok(Math.abs(held(b.park) - sp.pausePark) < 3 * dt, `held at park ${held(b.park)} s`);
  // eased like a crank: fastest in the middle of a sweep, slow at its ends
  const k0 = a.findIndex((x) => x > b.park + 1e-6);
  const v = (k) => Math.abs(a[k + 1] - a[k]) / dt;
  const mid = k0 + Math.round(sp.sweep / 2 / dt);
  assert.ok(v(mid) > 3 * v(k0 + 1), `mid-sweep ${v(mid).toFixed(2)} rad/s, starting ${v(k0 + 1).toFixed(2)}`);
  // one cycle's length: two sweeps and the two pauses
  const W = { ph: 'park', s: 0, pt: 0, f: 0, n: 0 };
  let t = 0;
  while (W.n < 1 && t < 10) (advanceWiper(W, 0.001, true, sp, 0), (t += 0.001));
  assert.ok(Math.abs(t - (2 * sp.sweep + sp.pauseTop + sp.pausePark)) < 0.01, `a cycle ${t.toFixed(3)} s`);
  // a long step: the same
  const W2 = advanceWiper({ ph: 'park', s: 0, pt: 0, f: 0, n: 0 }, 2 * sp.sweep + sp.pauseTop + sp.pausePark + 0.01, true, sp, 0);
  assert.equal(W2.n, 1);
  // switched off mid-sweep it finishes its sweep and parks
  const d = carOf('sedan');
  setWiperMode(d, 'slow');
  run(d, 0.6, {});
  setWiperMode(d, 'off');
  run(d, 0.2, {});
  assert.ok(d.wipers.f > 0, 'still sweeping');
  run(d, 2, {});
  assert.equal(d.wipers.f, 0);
  assert.equal(d.wipers.ph, 'park');
  // the two arms on one motor: the same share of their sweeps
  const B = wiperBlades(c).filter((q) => q.front);
  assert.ok(Math.abs((bladeAngle(c, B[0]) - B[0].park) / B[0].sweep - (bladeAngle(c, B[1]) - B[1].park) / B[1].sweep) < 1e-9);
});

test('they clear what they cross: behind the blade the glass is clear, ahead of it wet; then the rain beads it again', () => {
  const c = carOf('sedan');
  c.running = true;
  carWinter(c, { Tamb: 12, RH: 0.8 });
  setWiperMode(c, 'off');
  run(c, 20, { rain: 4 });
  const P = c.winter.panes.ws;
  const B = wiperBlades(c);
  const b = B[0];
  // the cells of blade b's sweep by their angle
  const cellsAt = (lo, hi) => {
    const out = [];
    for (let r = 0; r < P.nv; r++)
      for (let q = 0; q < P.nu; q++) {
        const x = ((q + 0.5) / P.nu) * P.w - b.pivot[0] * P.w, y = ((r + 0.5) / P.nv) * P.h - b.pivot[1] * P.h;
        const d = Math.hypot(x, y), th = Math.atan2(y, b.dir * x);
        // (not under the other blade's sweep)
        if (d > b.arm - b.len / 2 && d < b.arm + b.len / 2 && th > lo && th < hi && (q + 0.5) / P.nu < 0.45) out.push(q + P.nu * r);
      }
    return out;
  };
  const mean = (I, k = 'wet') => I.reduce((s, i) => s + P[k][i], 0) / I.length;
  const wet0 = mean(cellsAt(0.4, 1.5));
  assert.ok(wet0 > 0.003, `the glass wet ${wet0}`);
  // one sweep, stopped half way up
  setWiperMode(c, 'once');
  const sp = WIPERS.speeds.slow;
  for (let t = 0; t < sp.pausePark + sp.sweep * 0.5; t += 0.01) stepWipersOf(c, 0.01, { rain: 4 });
  const a = bladeAngle(c, b);
  const behind = cellsAt(b.park + 0.15, a - 0.1), ahead = cellsAt(a + 0.1, b.park + b.sweep);
  assert.ok(behind.length > 3 && ahead.length > 3);
  assert.ok(mean(behind) < 0.6 * mean(ahead), `behind ${mean(behind)} ahead ${mean(ahead)}`);
  assert.ok(mean(behind, 'clear') > mean(ahead, 'clear'), 'clearer behind it');
  assert.ok(mean(behind, 'wipe') > 0.9 && mean(ahead, 'wipe') < 0.05, 'the drops off behind it (P.wipe)');
  // the rain beads it again behind it
  // (it finishes its sweep, back over them: then 0.3 s of rain)
  run(c, 0.83 + 0.3, { rain: 4 });
  const w1 = mean(behind, 'wipe');
  assert.ok(w1 > 0.4, `just wiped ${w1}`);
  run(c, 3, { rain: 4 });
  assert.ok(mean(behind, 'wipe') < w1 && mean(behind, 'wipe') < 0.2, `beading again ${w1} → ${mean(behind, 'wipe')}`);
  // the rear window's on an SUV: wiped every few seconds while the front ones run
  const s = carOf('suv');
  s.running = true;
  setRearWiper(s, 'auto');
  run(s, 12, { rain: 4 });
  assert.ok(s.wipers.R.n >= 1, `the rear wiper swept ${s.wipers.R.n}`);
  setRearWiper(s, 'off');
  const n = s.wipers.R.n;
  run(s, 12, { rain: 4 });
  assert.ok(s.wipers.R.n <= n + 1);
});

test('snow: they push it to the ends of their sweep and pile it there; too deep, they stall', () => {
  const c = carOf('sedan');
  const W = carWinter(c, { Tamb: -3, RH: 0.8 });
  const P = W.panes.ws;
  P.snow.fill(0.01);
  const b = wiperBlades(c)[0];
  const band = WIPERS.clear.pile * DEG;
  const zone = (f) => {
    let s = 0, n = 0;
    for (let r = 0; r < P.nv; r++)
      for (let q = 0; q < P.nu; q++) {
        const x = ((q + 0.5) / P.nu) * P.w - b.pivot[0] * P.w, y = ((r + 0.5) / P.nv) * P.h - b.pivot[1] * P.h;
        const d = Math.hypot(x, y), th = Math.atan2(y, b.dir * x);
        if (d < b.arm - b.len / 2 || d > b.arm + b.len / 2) continue;
        if (f(th)) (s += P.snow[q + P.nu * r]), n++;
      }
    return n ? s / n : 0;
  };
  const swept = (th) => th > b.park + band + 0.1 && th < b.park + b.sweep - 0.1, top = (th) => th > b.park + b.sweep && th <= b.park + b.sweep + band;
  const top0 = zone(top);
  setWiperMode(c, 'slow');
  for (let t = 0; t < 4; t += 0.02) stepWipersOf(c, 0.02, { snow: 0 });
  assert.ok(zone(swept) < 0.002, `swept ${zone(swept)}`);
  assert.ok(zone(top) > top0 * 1.5, `piled at the top of its sweep ${top0} → ${zone(top)}`);
  // deep snow: they stall (it barely moves)
  const d = carOf('sedan');
  carWinter(d, { Tamb: -3 }).panes.ws.snow.fill(0.045);
  setWiperMode(d, 'fast');
  for (let t = 0; t < 2; t += 0.02) stepWipersOf(d, 0.02, {});
  const S = d.winter.panes.ws.snow;
  assert.ok(S.reduce((s, x) => s + x, 0) / S.length > 0.03, 'still snowed in');
});

test('the driver\'s switch: off, int, slow, fast, once; the washer sweeps three times; a splash gets one sweep in auto; the world\'s step', () => {
  const c = carOf('sedan');
  assert.equal(wiperState(c).set, 'auto');
  for (const m of ['off', 'int', 'slow', 'fast']) {
    setWiperMode(c, m);
    run(c, 0.1, { rain: 20 });
    assert.equal(wiperStatus(c).mode, m);
  }
  assert.throws(() => setWiperMode(c, 'turbo'));
  // fast sweeps more often than slow
  const n = (mode) => {
    const d = carOf('sedan');
    setWiperMode(d, mode);
    run(d, 10, {});
    return d.wipers.n;
  };
  assert.ok(n('fast') > n('slow') && n('slow') > n('int'), `${n('fast')} ${n('slow')} ${n('int')}`);
  // once: one sweep, then as it was (off)
  const e = carOf('sedan');
  setWiperMode(e, 'off');
  setWiperMode(e, 'once');
  run(e, 5, {});
  assert.equal(e.wipers.n, 1);
  // the washer: three sweeps
  const g = carOf('sedan');
  setWiperMode(g, 'off');
  washer(g, 1);
  run(g, 8, {});
  assert.equal(g.wipers.n, WIPERS.once.washSweeps);
  // auto, the ignition on, dry: a splash on the windscreen gets one sweep
  const h = carOf('sedan');
  h.running = true;
  carWinter(h, { Tamb: 12 });
  run(h, 1, {});
  splashGlass(h, 0.03);
  run(h, 4, {});
  assert.equal(h.wipers.n, 1, 'one sweep for the splash');
  // a scene's file: params.wipers
  assert.equal(wiperState(carOf('van', { wipers: 'fast' })).set, 'fast');
  // the world's step: the cars in the rain, by the weather
  const k = carOf('van');
  k.running = true;
  const sim = { world: { cars: [k] }, weather: { ambient: 12, humidity: 0.8 } };
  for (let t = 0; t < 5; t += 0.05) stepCarWipers(sim, 0.05, { rainRate: 5 / 3600 });
  assert.equal(wiperStatus(k).mode, 'slow');
  assert.ok(k.winter?.panes.ws.wet.some((x) => x > 0), 'its glass wet');
});
