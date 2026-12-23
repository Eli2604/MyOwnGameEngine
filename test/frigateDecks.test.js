import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/vehicles/water/frigateSim.js';
import { deckBoxes } from '../src/vehicles/water/frigateDecks.js';
import { bodyFloorAt, bodySolidAt, bodyAt, toBody, fromBody } from '../src/sim/walkBodies.js';

/** Row-major rotation: heading `yaw` about y, then heeled `heel` about her fore-and-aft axis (x). */
function rot(yaw, heel) {
  const c = Math.cos(yaw), s = Math.sin(yaw), ch = Math.cos(heel), sh = Math.sin(heel);
  // Ry · Rx
  const Ry = [c, 0, s, 0, 1, 0, -s, 0, c];
  const Rx = [1, 0, 0, 0, ch, -sh, 0, sh, ch];
  const R = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) R[i * 3 + j] += Ry[i * 3 + k] * Rx[k * 3 + j];
  return R;
}

test('her decks under way heel with her: a walker feels the slope, stands on it, does not fall through, and rides where he was in her', () => {
  const s = new Frigate({ heading: 0 });
  const B = { id: 'frigate', moving: true, boxes: deckBoxes(s.L), origin: [100, 0, -40], yaw: 0.7, R: rot(0.7, (10 * Math.PI) / 180) };
  const w = { walkBodies: [B] };
  // amidships on the upper deck, 2 m either side of her centreline
  const ys = [];
  for (const z of [-2, 2]) {
    const q = fromBody(B, 0, 3.75, z);
    const f = bodyFloorAt(w, q[0], q[2], q[1] + 0.5);
    assert.ok(Math.abs(f - q[1]) < 0.02, `the deck under him at z ${z} (${f.toFixed(3)} for ${q[1].toFixed(3)})`);
    assert.equal(bodyAt(w, q[0], f, q[2]), B);
    assert.ok(!bodySolidAt(w, q[0], f + 0.9, q[2]), 'room to stand');
    assert.ok(bodySolidAt(w, q[0], f - 0.1, q[2]), 'the planking under his feet');
    ys.push(f);
  }
  // 4 m across her heeled 10°: ~0.7 m of slope
  const slope = Math.abs(ys[1] - ys[0]);
  assert.ok(Math.abs(slope - 4 * Math.sin((10 * Math.PI) / 180)) < 0.05, `the slope across her (${slope.toFixed(2)} m in 4)`);
  // the frames round trip
  const l = toBody(B, 101, 4, -39);
  const p = fromBody(B, ...l);
  assert.ok(Math.hypot(p[0] - 101, p[1] - 4, p[2] + 39) < 1e-9);
  // unheeled, the rotation and yaw alone agree
  const B0 = { ...B, R: rot(0.7, 0) };
  const Byaw = { ...B, R: undefined };
  const a = fromBody(B0, 5, 3.75, 2), b = fromBody(Byaw, 5, 3.75, 2);
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-9, 'R as yaw alone, as yaw');
  assert.ok(Math.abs(bodyFloorAt({ walkBodies: [B0] }, a[0], a[2], a[1] + 0.5) - bodyFloorAt({ walkBodies: [Byaw] }, a[0], a[2], a[1] + 0.5)) < 1e-9);
});
