import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { perceive, forget } from '../src/ai/perception.js';
import { makeSurface, bounceOf, quality, reflectedSight, glassContrast, carSurfaces, reflectionRisk, leastShown } from '../src/ai/reflect.js';
import { waryOfMirrors } from '../src/sim/surveil.js';

// A corner: a solid block between A (south-west) and B (north-east); a mirror north of A shows B round it.
const MIRROR_C = [10, 1.85, 16];
const A_P = [10, 0.25, 5], B_P = [20, 0.25, 15];
const bis = (() => {
  const a = [A_P[0] - MIRROR_C[0], A_P[2] - MIRROR_C[2]], b = [B_P[0] - MIRROR_C[0], B_P[2] - MIRROR_C[2]];
  const la = Math.hypot(...a), lb = Math.hypot(...b);
  const n = [a[0] / la + b[0] / lb, a[1] / la + b[1] / lb], l = Math.hypot(...n);
  return [n[0] / l, 0, n[1] / l];
})();
function corner({ mirror = true, kind = 'mirror', time = 13, pillar = false } = {}) {
  const sim = createSimulation({
    world: { size: [30, 5, 30], h: 0.25, ground: 'concrete' },
    weather: { time, day: 180, windSpeed: 0, sky: true },
    noFire: true,
    objects: [
      { type: 'wall', params: { length: 14, height: 4, thickness: 1, material: 'concrete' }, x: 18.5, z: 8, rotation: 0 },
      // (a pillar between the mirror's foot and A: the straight line from there to A blocked, not A's way to the mirror)
      ...(pillar ? [{ type: 'wall', params: { length: 0.3, height: 4, thickness: 0.3, material: 'concrete' }, x: 10.6, z: 10, rotation: 0 }] : []),
    ],
  });
  if (mirror) sim.world.mirrorSpecs = [{ kind, c: MIRROR_C, n: bis, width: 1, height: 1.2, owner: -1 }];
  sim.step(sim.dt);
  return sim;
}
const man = (p, yaw, extra = {}) => ({ p: p.slice(), yaw, anim: 'idle', ...extra });

test('reflection geometry: a flat mirror bounces by the law of reflection, inside its face only', () => {
  const S = makeSurface('mirror', [0, 1.6, 0], [0, 0, 1], 1, 1);
  const g = bounceOf(S, [-2, 1.6, 3], [2, 1.6, 3]);
  assert.ok(g, 'a bounce');
  assert.ok(Math.abs(g.b[0]) < 1e-9 && Math.abs(g.b[2]) < 1e-9, 'at the middle: equal angles');
  assert.equal(bounceOf(S, [-2, 1.6, 3], [2, 1.6, -3]), null, 'the target behind it: none');
  assert.equal(bounceOf(S, [-4, 1.6, 1], [-2, 1.6, 1]), null, 'off its edge (the bounce 3 m to the side): none');
  // both ways: the same point
  const g2 = bounceOf(S, [2, 1.6, 3], [-2, 1.6, 3]);
  assert.ok(Math.hypot(g.b[0] - g2.b[0], g.b[2] - g2.b[2]) < 1e-9);
  // a convex one shows a wide field (and the image is smaller: further off)
  const C = makeSurface('convex', [0, 2.4, 0], [0, 0, 1], 0.6, 0.6);
  assert.ok(bounceOf(C, [-6, 1.6, 1], [6, 1.6, 1.5]), 'round the corner in a convex mirror');
});

test('reflection quality: a mirror clear, polished metal less, glass faint by day and clear against a dark room, water only still', () => {
  const g = { cosI: 0.8, d1: 4, d2: 4 };
  const q = (kind, o = {}, extra = {}) => quality(makeSurface(kind, [0, 1, 0], [0, 0, 1], 1, 1.2, extra), g, o);
  assert.ok(q('mirror') > 0.7);
  assert.ok(q('metal') < q('mirror') && q('metal') > 0.2);
  const day = q('glass', { lightFront: 1 }, { backLight: 0.35 });
  const night = q('glass', { lightFront: 0.3 }, { backLight: 0.02 });
  assert.ok(night > 2.5 * day, `glass: night ${night.toFixed(3)} against day ${day.toFixed(3)}`);
  assert.ok(glassContrast(0.1, 0.03, 0.4) < 0.05, 'dark this side, lit beyond: no reflection to speak of');
  assert.ok(q('water', { wind: 0 }) > q('water', { wind: 6 }), 'ripples break it up');
  // a small mirror far off: next to nothing
  const far = quality(makeSurface('carMirror', [0, 1, 0], [0, 0, 1], 0.2, 0.13), { cosI: 1, d1: 12, d2: 2 });
  const near = quality(makeSurface('carMirror', [0, 1, 0], [0, 0, 1], 0.2, 0.13), { cosI: 1, d1: 1, d2: 2 });
  assert.ok(far < near / 3);
  // a car's wing mirrors and paint, from its pose
  const cs = carSurfaces({ x: 10, y: 0, z: 10, yaw: 0, spec: { length: 4.4, width: 1.8 } });
  assert.equal(cs.filter((s) => s.kind === 'carMirror').length, 2);
});

test('seeing round a corner in a mirror: one bounce, less sure than direct, and both ways', () => {
  const sim = corner();
  const w = sim.world;
  assert.equal(w.mirrors.filter((s) => s.placed).length, 1, 'the mirror is in the world');
  const los = (a, b) => sim.ai.seeLine(a, b);
  const A = man(A_P, 0); // looking north, towards the mirror
  const B = man(B_P, -Math.PI / 2); // looking west, towards it
  // no straight line between them
  assert.equal(sim.ai.sightLine([A_P[0], 1.85, A_P[2]], [B_P[0], 1.85, B_P[2]]), false, 'the block between them');
  const ab = perceive(A, B, 0.1, { now: 0, los, mirrors: w.mirrors, light: 1, instant: true });
  assert.ok(ab.visible && ab.via, 'A sees B in the mirror');
  assert.equal(ab.unsure, true, 'and is less sure of it');
  const ba = perceive(B, A, 0.1, { now: 0, los, mirrors: w.mirrors, light: 1, instant: true });
  assert.ok(ba.visible && ba.via === ab.via, 'B sees A in the same mirror');
  // without the mirror: neither
  const plain = corner({ mirror: false });
  const r0 = perceive(man(A_P, 0), man(B_P, -Math.PI / 2), 0.1, { now: 0, los: (a, b) => plain.ai.seeLine(a, b), mirrors: plain.world.mirrors, light: 1, instant: true });
  assert.equal(r0.visible, false);
  // looking the other way he does not see the mirror, nor B in it
  const back = perceive(man(A_P, Math.PI), B, 0.1, { now: 0, los, mirrors: w.mirrors, light: 1, instant: true });
  assert.equal(back.visible, false, 'the mirror behind him shows him nothing');
  // less sure: it takes longer to make him out in the mirror than in plain sight at the same distance
  const t = (fn) => {
    for (let k = 1; k < 400; k++) if (fn().seen) return k;
    return Infinity;
  };
  forget(A);
  const viaMirror = t(() => perceive(A, B, 0.05, { now: 0, los, mirrors: w.mirrors, light: 1 }));
  const C = man([10, 0.25, 26], Math.PI); // in plain sight of A, the same way off (~21 m)
  const A2 = man(A_P, 0);
  const direct = t(() => perceive(A2, C, 0.05, { now: 0, los, mirrors: w.mirrors, light: 1 }));
  assert.ok(viaMirror > direct, `slower in a mirror (${viaMirror} steps against ${direct})`);
});

test('a man who thinks the enemy watches him in a mirror breaks it (a round; a blow within reach), or keeps out of it', () => {
  const sim = corner();
  const w = sim.world;
  const los = (a, b) => !!sim.ai.sightLine(a, b);
  // a guard where B stands; he thinks the enemy is where A is (he heard him there)
  const e = { p: B_P.slice(), yaw: -Math.PI / 2, anim: 'idle', side: 'red', lastSeen: A_P.slice(), weapon: 'rifle', primary: 'rifle' };
  w.enemies.push(e);
  const S = w.mirrors.find((s) => s.placed);
  assert.equal(S.broken, false);
  const did = waryOfMirrors(sim, e, los);
  assert.equal(did, 'shoot', 'he shoots it');
  assert.equal(S.broken, true, 'the mirror is broken');
  assert.ok(w.events.some((ev) => ev.type === 'mirrorBroken'));
  // now nothing shows in it
  const r = perceive(man(A_P, 0), man(B_P, -Math.PI / 2), 0.1, { now: 0, los: (a, b) => sim.ai.seeLine(a, b), mirrors: w.mirrors, light: 1, instant: true });
  assert.equal(r.visible, false, 'broken: no reflection');
  // within reach, unarmed: a blow
  const sim2 = corner({ pillar: true });
  const S2 = sim2.world.mirrors.find((s) => s.placed);
  // (in the mirror's view of A: on the line from the mirror towards B, a step from it)
  const e2 = { p: [MIRROR_C[0] + (B_P[0] - MIRROR_C[0]) * 0.12, 0.25, MIRROR_C[2] + (B_P[2] - MIRROR_C[2]) * 0.12], yaw: 0, anim: 'idle', side: 'red', lastSeen: A_P.slice(), weapon: 'none' };
  sim2.world.enemies.push(e2);
  const did2 = waryOfMirrors(sim2, e2, (a, b) => !!sim2.ai.sightLine(a, b));
  assert.equal(did2, 'blow');
  assert.equal(S2.broken, true);
  // unarmed and out of reach: he keeps out of what it shows
  const sim3 = corner();
  const e3 = { p: B_P.slice(), yaw: -Math.PI / 2, anim: 'idle', side: 'red', lastSeen: A_P.slice(), weapon: 'none' };
  sim3.world.enemies.push(e3);
  const los3 = (a, b) => !!sim3.ai.sightLine(a, b);
  assert.equal(waryOfMirrors(sim3, e3, los3), 'avoid');
  const to = e3.mirrorAct.to;
  const foe = [A_P[0], A_P[1] + 1.6, A_P[2]];
  const riskHere = reflectionRisk(sim3.world.mirrors, [e3.p[0], e3.p[1] + 1.6, e3.p[2]], [foe], los3);
  const riskThere = reflectionRisk(sim3.world.mirrors, [to[0], to[1] + 1.6, to[2]], [foe], los3);
  assert.ok(riskThere <= riskHere, `the spot he picks shows him less (${riskThere.toFixed(3)} ≤ ${riskHere.toFixed(3)})`);
  // (a sneaking man's own reflection: of the places he could step to, the least on show)
  const pick = leastShown(sim3.world.mirrors, [[B_P[0], 1.85, B_P[2]], [B_P[0] + 3, 1.85, B_P[2] - 4]], [foe], los3);
  assert.ok(pick.risk <= riskHere);
});

test('dangers and hiding places are spotted in a mirror round the corner', async () => {
  const { spotDangers } = await import('../src/sim/surveil.js');
  const sim = corner();
  const w = sim.world;
  // a charge where B would stand, a laser dot on the ground there, a hiding place
  w.charges = [{ p: [B_P[0], 1.2, B_P[2]], armed: true }];
  w.laserDots = [{ p: [B_P[0] + 1, 0.3, B_P[2]] }];
  w.hides = [{ p: [B_P[0] - 1, 1, B_P[2] + 1] }];
  const e = { p: A_P.slice(), yaw: 0, anim: 'idle', side: 'red' };
  const seen = spotDangers(sim, e, (a, b) => !!sim.ai.sightLine(a, b));
  const kinds = seen.map((s) => s.thing.kind).sort();
  assert.ok(kinds.includes('explosive'), `the charge seen (${kinds})`);
  assert.ok(seen.every((s) => s.via), 'all of it in the mirror');
  assert.ok(e.dangers.size >= 1);
  assert.ok(w.events.some((ev) => ev.type === 'spotted' && ev.via));
});
