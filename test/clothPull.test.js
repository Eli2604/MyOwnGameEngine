import { test } from 'node:test';
import assert from 'node:assert/strict';
import { templateGarment } from '../src/sim/clothPattern.js';
import { drapeGarment, LiveCloth, bodyCapsules } from '../src/sim/clothDrape.js';

// The Rig's ✋ Pull the cloth (sim/clothDrape.js LiveCloth { all }, hold, release, nearest;
// operator/clothFigure.js setPull, grab, drag, letGo): any garment pulled at with the mouse.

const caps = bodyCapsules().map((c) => ({ a: c.a, b: c.b, r: c.r }));
const at = (P, v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('a T-shirt (no live panel) pulled at: all of it live but its pins, the held point and its neighbours follow the hand, it falls back when let go', () => {
  const D = drapeGarment(templateGarment('tshirt'));
  assert.equal(new LiveCloth(D).active, 0, 'as worn: nothing of a T-shirt is live');
  const C = new LiveCloth(D, { all: true });
  assert.ok(C.active > D.n * 0.5, `pulled at: ${C.active} of ${D.n} live`);
  for (let i = 0; i < D.n; i++) if (D.pin[i]) assert.equal(C.live[i], 0, 'its pinned edges stay on him');
  for (let k = 0; k < 10; k++) C.step(1 / 30, D.pos, caps, [0, 0, 0, 0], { iters: 4 });
  // the chest, from in front: the ray finds a vertex on the cloth
  const front = [0, 1.3, 2], dir = [0, 0, -1];
  const h = C.nearest(front, dir, 0.08);
  assert.ok(h, 'a ray at his chest finds the shirt');
  const v = h.v, home = at(D.pos, v);
  // its nearest neighbour by the cloth
  let nb = -1;
  for (let e = 0; e < D.edges.length; e += 2) if (D.edges[e] === v || D.edges[e + 1] === v) { nb = D.edges[e] === v ? D.edges[e + 1] : D.edges[e]; break; }
  const nb0 = at(C.pos, nb);
  const hand = [home[0], home[1], home[2] + 0.15];
  assert.ok(C.hold(v, hand));
  for (let k = 0; k < 30; k++) C.step(1 / 30, D.pos, caps, [0, 0, 0, 0], { iters: 4 });
  assert.ok(dist(at(C.pos, v), hand) < 1e-6, 'held where the hand is');
  assert.ok(C.pos[nb * 3 + 2] - nb0[2] > 0.03, `its neighbour pulled along: ${(C.pos[nb * 3 + 2] - nb0[2]).toFixed(3)} m`);
  // too far: no further than the cloth reaches from his skin
  C.hold(v, [home[0], home[1], home[2] + 3]);
  C.step(1 / 30, D.pos, caps, [0, 0, 0, 0], { iters: 4 });
  assert.ok(dist(at(C.pos, v), home) < C.live[v] * 0.35 * 1.3 + 1e-6, 'held no further than its tether lets it');
  C.release(v);
  assert.equal(C.holds.size, 0);
  for (let k = 0; k < 90; k++) C.step(1 / 30, D.pos, caps, [0, 0, 0, 0], { iters: 4 });
  assert.ok(dist(at(C.pos, v), home) < 0.06, `let go, it falls back on him: ${dist(at(C.pos, v), home).toFixed(3)} m`);
  assert.ok(Array.from(C.pos).every(Number.isFinite));
});

test('a vertex that is not live cannot be held (a cape worn as it is: its collar)', () => {
  const D = drapeGarment(templateGarment('cloak'));
  const C = new LiveCloth(D);
  const still = [...Array(D.n).keys()].find((i) => !(D.live[i] > 0));
  assert.equal(C.hold(still, [0, 2, 0]), false);
  assert.equal(C.holds.size, 0);
});
