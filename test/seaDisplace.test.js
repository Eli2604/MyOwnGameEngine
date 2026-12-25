// FEAT-265 (WP-SPLASH): big bodies move the sea through its one simulation (src/sim/seaDisplace.js): by their volume
// and speed, the near field (src/sim/waterWake.js) and the spray, rings and air, not a kraken's own effect.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capVolume, sectionRadius, domeHeight, runoffRate, seaBody, stepSeaBodies, DISPLACE } from '../src/sim/seaDisplace.js';
import { wakeField, stepWake, wakeCellFor, WAKE } from '../src/sim/waterWake.js';

/** A deep sea round (0, 0) and its field at the scale a ball of radius r asks for. */
function sea(r) {
  const w = { time: 0, sea: { level: 0 } };
  w.wakeCell = wakeCellFor(r);
  const F = wakeField(w);
  F.depthAt = () => ({ depth: 30, surface: 0 });
  w.wakeFocus = [0, 0];
  return { w, F };
}

/** The field's highest and lowest rise between radii r0 and r1 (m) of the middle. */
function ring(F, r0, r1) {
  let hi = -Infinity, lo = Infinity;
  for (let j = 0; j < F.n; j++)
    for (let i = 0; i < F.n; i++) {
      const d = Math.hypot(F.x0 + (i + 0.5) * F.cell, F.z0 + (j + 0.5) * F.cell);
      if (d < r0 || d > r1) continue;
      const e = F.eta[i + F.n * j];
      hi = Math.max(hi, e);
      lo = Math.min(lo, e);
    }
  return { hi, lo };
}

/** A ball of radius r moving from y0 at vy (m/s) for T s, then held for hold s. */
function run(r, y0, vy, T, hold = 0, more = {}) {
  const { w, F } = sea(r);
  const dt = 1 / 30;
  let y = y0;
  const log = [];
  for (let t = 0; t < T + hold; t += dt) {
    w.time = t;
    const v = t < T ? vy : 0;
    seaBody(w, { id: 'ball', balls: [[0, y, 0, r]], v: [0, v, 0], size: 2 * r, level: 0, ...more }, dt);
    stepWake(w, dt);
    stepSeaBodies({ world: w }, dt);
    log.push({ t, y, ring: w.wake ? ring(w.wake, r, r + 4) : { hi: 0, lo: 0 }, far: w.wake ? ring(w.wake, 3 * r, 6 * r) : { hi: 0, lo: 0 } });
    y += v * dt;
  }
  return { w, F: w.wake ?? F, log };
}

test('the pure parts: a ball’s volume under the surface, its section there, the dome over it, the water it brings up', () => {
  const r = 3, V = (4 / 3) * Math.PI * r ** 3;
  assert.equal(capVolume(r, -r), 0);
  assert.ok(Math.abs(capVolume(r, r) - V) < 1e-9);
  assert.ok(Math.abs(capVolume(r, 0) - V / 2) < 1e-9);
  assert.ok(capVolume(r, 1) > capVolume(r, 0.5));
  assert.equal(sectionRadius(r, 0), r);
  assert.equal(sectionRadius(r, 4), 0);
  assert.ok(domeHeight(3, 0.5, 4) > 0 && domeHeight(-3, 0.5, 4) < 0, 'rising: a dome; sinking: a hole');
  assert.ok(domeHeight(3, 0.5, 4) > domeHeight(3, 6, 4), 'less the deeper');
  assert.ok(domeHeight(30, 0, 4) <= DISPLACE.press.most * 4 + 1e-12, 'no higher than its most');
  assert.ok(runoffRate(2, 1) > 0 && runoffRate(2, -1) === 0);
  // (the field coarser for a big body: its window at least span × its radius)
  assert.equal(wakeCellFor(0.4), WAKE.cell);
  const c = wakeCellFor(7);
  assert.ok(c > WAKE.cell && WAKE.n * c >= DISPLACE.field.span * 7, `cell ${c} m for a 7 m body`);
});

test('a body pushed down through the surface raises the water round it and sends out waves', () => {
  const r = 4;
  const { w, log } = run(r, r + 1, -2, 8, 6);
  // (going in: the sea bulges on a ring round it)
  let bulge = 0;
  for (const q of log) if (q.y < r && q.y > -r) bulge = Math.max(bulge, q.ring.hi);
  assert.ok(bulge > 0.05, `the sea bulges round it as it goes in (${bulge.toFixed(3)} m)`);
  // (gone under: the rings run out, far from where it went down)
  let far = { hi: 0, lo: 0 };
  for (const q of log) if (q.y < -r && q.far.hi - q.far.lo > far.hi - far.lo) far = q.far;
  assert.ok(far.hi - far.lo > 0.01, `waves out at ${3 * r}–${6 * r} m (${(far.hi - far.lo).toFixed(3)} m crest to trough)`);
  // (and its own breaking-in: columns of spray and the rings of the splash)
  assert.ok(w.waveImpacts.some((e) => e.kind === 'splash' && e.displaced), 'columns where it went under');
  assert.ok(w.splashRings?.length || w.splashFx?.length, 'the rings of it');
});

test('one coming up under the surface lifts the sea in a dome; pulled up through it, the water runs off it, and drips on after', () => {
  const r = 4;
  // (rising under it: the dome over it, before it breaks through)
  const A = run(r, -3 * r, 2.5, (2 * r - 1) / 2.5);
  const dome = ring(A.F, 0, r * 0.5).hi;
  assert.ok(dome > 0.05, `the sea heaves over it (${dome.toFixed(3)} m)`);
  // (out of it: the sheets of water off it, and still some after it stopped)
  const B = run(r, -r, 2, 5, 4);
  const off = B.w.waveImpacts.filter((e) => e.runoff);
  assert.ok(off.length > 5, `water runs off it (${off.length} sheets)`);
  assert.ok(off.reduce((s, e) => s + e.spray, 0) > 50, 'tens of kilos of it');
  assert.ok(off.some((e) => e.time > 5.2), 'dripping on after it stopped rising');
  assert.ok(off.every((e) => e.v[1] <= 0 && e.vUp < 0), 'falling off it, not thrown up');
  // (and the water runs in under it as it comes out: the ring round it falls)
  let fall = 0;
  for (const q of B.log) if (q.y > -r && q.y < r) fall = Math.min(fall, q.ring.lo);
  assert.ok(fall < -0.02, `the sea drawn in under it (${fall.toFixed(3)} m)`);
});

test('a ship going down for good: her air bubbling up after her, the water swirling where she went', () => {
  const r = 6;
  const { w } = run(r, 0, -1, 30, 0, { size: 40, air: true, big: false });
  assert.ok((w.bubblePlumes?.length ?? 0) + (w.bubblePatches?.length ?? 0) > 0, 'her air on its way up');
  const S = w.seaSwirls?.[0];
  assert.ok(S && S.radius > 10 && S.strength > 0, 'a swirl where she went down');
  assert.ok(w.waveImpacts.some((e) => e.kind === 'wake'), 'white water going round on it');
});

test('the field goes back to its finest scale a while after the last big body', () => {
  const { w } = run(8, 9, -2, 1);
  assert.ok(w.wakeCell > WAKE.cell);
  w.time += DISPLACE.field.keep + 1;
  stepSeaBodies({ world: w }, 1 / 30);
  assert.equal(w.wakeCell, WAKE.cell);
});
