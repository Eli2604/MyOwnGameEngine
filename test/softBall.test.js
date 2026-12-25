import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSimulation } from '../src/sim/createSimulation.js';
import { addGroundProp, stepGroundProps, kickBall, ballSoft, ballShape, PROP_RIGS, propGround } from '../src/sim/groundProps.js';
import { SOFT_BALL, softBallOf, patchForce, staticSquash, impactSquash, softState, softHit, softShape, deformPoint, springBackTime } from '../src/sim/softBall.js';
import { surfaceOf } from '../src/sim/contact.js';
import { groundPropsDrawing } from '../src/render/groundProps.js';

// ENG-16, WP-BALL: the football as a soft body (the user, 2026-12-25: "shell yes, but also soft body (the ball deforms)").
// Its rigid physics the hollow shell's on the core (test/rigidCore.test.js); its shell squashing at a bounce, a kick and
// under a foot by its pressure and its stiffness, springing back with a little wobble (sim/softBall.js,
// src/files/rules/softBall.json); drawn squashed (render/groundProps.js).

const G = 9.81;
const R = 0.11, M = 0.43;
const S = softBallOf(R, M);

function world(ground = 'concrete') {
  return createSimulation({ world: { size: [40, 4, 16], h: 0.2, ground }, weather: { ambient: 15, windSpeed: 0 }, noFire: true });
}
/** A ball dropped from H m on a ground (the core), stepped T s at dt: its hits and the heights it bounced to. */
function drop(H, ground = 'concrete', { dt = 1 / 120, T = 2.5 } = {}) {
  const sim = world(ground);
  const w = sim.world;
  w.time = 0;
  const b = addGroundProp(w, { kind: 'ball', p: [4, 0.2, 4] });
  b.physics = 'core';
  b.y = H;
  const hits = [], tops = [];
  let up = true, top = H;
  for (let t = 0; t < T; t += dt) {
    w.time += dt;
    stepGroundProps(sim, dt);
    const h = ballSoft(b).st.hit;
    if (h && h.t === w.time) hits.push({ ...h });
    if (b.y > 0) (up = true), (top = Math.max(top, b.y));
    else if (up) tops.push(top), (up = false), (top = 0);
  }
  return { b, w, hits, tops };
}

test('its numbers are the rules file\'s: pressure, stiffness, damping, the patch; sim/softBall.js reads no drawing', () => {
  assert.equal(S.p, SOFT_BALL.shell.pressure);
  assert.equal(S.ks, SOFT_BALL.shell.stiffness);
  assert.equal(S.c, SOFT_BALL.shell.damping);
  assert.ok(S.max <= SOFT_BALL.patch.max);
  // its stiffness at a small squash the pressure over the patch (2π·R·p) and the shell's
  assert.ok(Math.abs(S.k - (2 * Math.PI * R * S.p + S.ks)) < 1e-6);
  assert.ok(Math.abs(patchForce(S, 1e-4) / 1e-4 - S.k) < 0.01 * S.k, 'F(d) ≈ k·d at a small squash');
  const src = readFileSync(new URL('../src/sim/softBall.js', import.meta.url), 'utf8');
  for (const m of src.matchAll(/from '([^']+)'/g)) assert.ok(!/render|models|editor|ui\//.test(m[1]), m[1]);
  // the football's soft shell is its rig's: its radius and its mass
  const sim = world();
  const b = addGroundProp(sim.world, { kind: 'ball', p: [4, 0.2, 4] });
  const B = ballSoft(b);
  assert.equal(B.S.R, propGround(PROP_RIGS.ball).T.radius);
  assert.equal(B.S.m, 0.43);
  assert.ok(!Object.keys(b).includes('_soft'), 'not saved with the prop');
});

test('the squash of a drop: from 2 m ~1.5 cm in a contact of ~8 ms; deeper from higher; the core\'s dropped ball squashed as much', () => {
  const v = Math.sqrt(2 * G * 2);
  const I = impactSquash(S, v);
  assert.ok(I.peak > 0.012 && I.peak < 0.018, `from 2 m: ${(I.peak * 1000).toFixed(1)} mm`);
  // (a spring and a light damper: the peak about v/ω, the contact about π/ω)
  assert.ok(Math.abs(I.peak - v / S.omega) < 0.1 * I.peak, `about v/ω (${((v / S.omega) * 1000).toFixed(1)} mm)`);
  assert.ok(I.contact > 0.006 && I.contact < 0.01, `in contact ${(I.contact * 1000).toFixed(2)} ms`);
  assert.ok(Math.abs(I.contact - Math.PI / S.omega) < 0.1 * I.contact);
  const low = impactSquash(S, Math.sqrt(2 * G * 0.5)), high = impactSquash(S, Math.sqrt(2 * G * 4));
  assert.ok(low.peak < I.peak && I.peak < high.peak, 'deeper from higher');
  assert.ok(Math.abs(high.peak / I.peak - Math.SQRT2) < 0.05, 'about as the speed (√2 for twice the height)');
  // on the core: its first hit on the floor squashes it on its underside by the same model at the speed it landed
  const r = drop(2);
  const h = r.hits[0];
  assert.ok(h, 'a hit');
  assert.ok(h.u[1] < -0.99, 'on its underside');
  assert.ok(Math.abs(h.v - v) < 0.05 * v, `landing at ${h.v.toFixed(2)} m/s (√(2gh) ${v.toFixed(2)})`);
  assert.ok(Math.abs(h.peak - I.peak) < 0.05 * I.peak, `squashed ${(h.peak * 1000).toFixed(1)} mm on the core`);
  // drawn: flattened at its patch while it holds, its middle lowered by it
  const sh = softShape({ hit: h, foot: { load: 0 } }, S, h.t + 0.01, true);
  assert.ok(sh.patches.some((q) => q.hit && Math.abs(q.d - Math.min(h.peak, S.max)) < 1e-9), 'its patch');
  assert.ok(Math.abs(sh.drop - Math.min(h.peak, S.max)) < 1e-9, 'its middle lowered by the squash');
});

test('spring-back: held a frame or two, then rung back to round with a little wobble in ~0.2 s', () => {
  const st = softState();
  const hit = softHit(st, S, [0, -1, 0], Math.sqrt(2 * G * 2), 0);
  assert.ok(hit.residual > 0 && hit.residual < 0.3 * hit.peak, 'it lets go still a little squashed (the damper\'s share)');
  const want = springBackTime(S, hit.peak, hit.ring);
  // held for the hold, deepest then
  assert.ok(softShape(st, S, S.ring.hold * 0.5, false).depth === Math.min(hit.peak, S.max));
  let last = 0, stretched = false, maxRing = 0;
  for (let t = 0; t < 1; t += 1 / 1000) {
    const sh = softShape(st, S, t, false);
    if (sh.ring) {
      maxRing = Math.max(maxRing, Math.abs(sh.ring.a));
      if (sh.ring.a < 0) stretched = true;
    }
    if (sh.depth >= 0.05 * hit.peak) last = t;
  }
  // (the last time it is squashed more than 5 % of its peak: within half a wobble of its ring's envelope)
  const back = last + 1 / 1000;
  assert.ok(back > 0.1 && back < 0.5, `round again after ${back.toFixed(3)} s`);
  assert.ok(back <= want + 1e-3 && want - back < 0.5 / S.ring.hz, `as its ring's damping says (${want.toFixed(3)} s)`);
  assert.ok(softShape(st, S, 1, false).depth < 0.05 * hit.peak, 'and round after');
  assert.ok(stretched, 'a wobble: past round to a little stretched along the hit');
  assert.ok(maxRing < 0.3 * hit.peak, 'a little one');
  // too slow a contact is resting on it: no hit
  assert.equal(softHit(softState(), S, [0, -1, 0], S.impactMin * 0.5, 0), null);
});

test('the energy kept on a bounce is the squash\'s: e from its spring and damper, on the core mixed with the ground\'s', () => {
  const I = impactSquash(S, 5);
  assert.ok(Math.abs(I.kept - I.e * I.e) < 1e-12);
  // a spring and a light damper keep about exp(−2πζ/√(1−ζ²)) of the energy (lets go a little early: a little more)
  const lin = Math.exp((-2 * Math.PI * S.zeta) / Math.sqrt(1 - S.zeta * S.zeta));
  assert.ok(Math.abs(I.kept - lin) < 0.05, `kept ${I.kept.toFixed(3)}, a linear damper's ${lin.toFixed(3)}`);
  assert.ok(I.kept > 0.6 && I.kept < 0.85, 'a match ball\'s (FIFA\'s rebound from 2 m: 1.20 to 1.65 m)');
  // the energy lost is the damper's work and what stays in the squash as it lets go (rung out): ½·m·v²·(1 − e²)
  let d = 0, dv = 5, work = 0, elastic = 0;
  const h = 1e-6;
  for (let i = 0; i < 1e6; i++) {
    dv += (-(patchForce(S, d) + S.c * dv) / M) * h;
    d += dv * h;
    work += S.c * dv * dv * h;
    elastic += patchForce(S, d) * dv * h;
    if (d <= 0 || patchForce(S, d) + S.c * dv <= 0) break;
  }
  const lost = 0.5 * M * 25 * (1 - I.kept);
  assert.ok(Math.abs(work + elastic - lost) < 0.01 * lost, `lost ${lost.toFixed(3)} J: the damper's ${work.toFixed(3)} J, the squash left ${elastic.toFixed(3)} J`);
  assert.ok(work > 0.9 * lost, 'most of it the damper\'s');
  // softer (less pressure): squashes deeper and keeps less
  const soft = softBallOf(R, M, { ...SOFT_BALL, shell: { ...SOFT_BALL.shell, pressure: SOFT_BALL.shell.pressure * 0.4 } });
  assert.ok(impactSquash(soft, 5).peak > I.peak && soft.e < S.e, 'an underinflated ball squashes more and bounces less');
  // on the core: its body's restitution is its squash's, and the bounce keeps √(e·e_ground)² of the drop's height
  const r = drop(2, 'concrete');
  assert.ok(Math.abs(r.b._body.restitution - S.e) < 1e-12, 'its body\'s restitution its squash\'s');
  const eg = surfaceOf('concrete').restitution, mix = Math.sqrt(S.e * eg);
  const kept = r.tops[1] / r.tops[0];
  assert.ok(Math.abs(kept - mix * mix) < 0.1 * mix * mix, `on concrete it bounces to ${(kept * 100).toFixed(1)} % of its drop (√(e·e)²: ${(mix * mix * 100).toFixed(1)} %)`);
  assert.ok(r.hits[1].peak < r.hits[0].peak, 'its second bounce squashes it less');
});

test('a foot\'s load: a man standing still at it rests a foot on its top; the top and the ground under it squashed, eased, then let go', () => {
  // the static squash: F(d) = the load
  for (const F of [4, 150, 750]) {
    const d = staticSquash(S, F);
    assert.ok(Math.abs(patchForce(S, d) - F) < 1e-6 * Math.max(1, F), `${F} N: ${(d * 1000).toFixed(2)} mm`);
  }
  const foot = staticSquash(S, SOFT_BALL.foot.load);
  assert.ok(foot > 0.001 && foot < 0.004, `a resting foot (${SOFT_BALL.foot.load} N) ${(foot * 1000).toFixed(2)} mm`);
  assert.ok(staticSquash(S, 750) > 0.008 && staticSquash(S, 750) < 0.016, 'a man\'s whole weight on it ~1 cm');
  assert.equal(staticSquash(S, 1e9), S.max, 'at most its deepest');
  const sim = world('soil');
  const w = sim.world;
  w.time = 0;
  const b = addGroundProp(w, { kind: 'ball', p: [6, 0.2, 8] });
  const man = { p: [6.3, 0.2, 8] };
  (w.enemies ??= []).push(man);
  const dt = 1 / 60;
  for (let t = 0; t < 1; t += dt) (w.time += dt), stepGroundProps(sim, dt);
  const st = ballSoft(b).st;
  assert.ok(Math.abs(st.foot.load - SOFT_BALL.foot.load) < 1, `his foot's load eased in (${st.foot.load.toFixed(1)} N)`);
  assert.equal(st.footBy, 'man');
  const sh = ballShape(b, w.time);
  const top = sh.patches.find((q) => q.foot), under = sh.patches.find((q) => q.ground);
  assert.ok(top && top.u[1] === 1 && Math.abs(top.d - foot) < 1e-4, 'its top flattened by the foot');
  assert.ok(under && under.d > top.d, 'the ground under it bears the foot and its weight');
  assert.ok(Math.abs(sh.drop - under.d) < 1e-12, 'its middle lowered by the ground\'s patch');
  assert.ok(Math.hypot(b.v[0], b.v[1]) === 0, 'a foot resting on it does not move it');
  // he walks off: the load eased out
  for (let t = 0; t < 1; t += dt) (w.time += dt), (man.p = [man.p[0] - 1.2 * dt, 0.2, 8]), stepGroundProps(sim, dt);
  assert.equal(st.foot.load, 0, 'let go');
  assert.ok(!ballShape(b, w.time).patches.some((q) => q.foot));
});

test('a kick squashes it on its back, harder deeper; drawn: its mesh flattened at the patch, round again after', () => {
  const sim = world('soil');
  const w = sim.world;
  w.time = 1;
  const b = addGroundProp(w, { kind: 'ball', p: [6, 0.2, 8], owner: 2 });
  kickBall(w, b, Math.PI / 2, 9);
  const h1 = { ...ballSoft(b).st.hit };
  assert.ok(h1.u[0] < -0.99, 'on its back (kicked along +x)');
  kickBall(w, b, Math.PI / 2, 16, { loft: 0.25 });
  const h2 = ballSoft(b).st.hit;
  assert.ok(h2.peak > h1.peak && h2.peak > 0.015, `a hard kick ${(h2.peak * 1000).toFixed(1)} mm, a kick ${(h1.peak * 1000).toFixed(1)} mm`);
  assert.ok(h2.u[1] < 0, 'a lofted kick from under it');
  // a point on its back pushed in to the patch's plane; one on its side pushed out a little
  const sh = softShape(ballSoft(b).st, S, w.time, false);
  const back = deformPoint([-R, 0, 0], { patches: [{ u: [-1, 0, 0], d: 0.02 }], ring: null }, S);
  assert.ok(Math.abs(back[0] + (R - 0.02)) < 1e-12);
  const side = deformPoint([0, R, 0], { patches: [{ u: [-1, 0, 0], d: 0.02 }], ring: null }, S);
  assert.ok(side[1] > R && side[1] < R + 0.02, 'its sides out');
  assert.ok(sh.depth > 0.015);
  // the drawing: its own mesh squashed along the hit, then round again
  const d = groundPropsDrawing({ owner: 2 }, w);
  const ball = (() => { d.update(); return d.group.children[0]; })();
  let mesh = null;
  ball.traverse((o) => o.isMesh && !mesh && (mesh = o));
  assert.ok(mesh, 'its object drawn');
  const extent = () => {
    mesh.updateWorldMatrix(true, false);
    let lo = Infinity, hi = -Infinity;
    const P = mesh.geometry.attributes.position, v = mesh.position.clone();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld);
      lo = Math.min(lo, v.x), (hi = Math.max(hi, v.x));
    }
    return hi - lo;
  };
  const squashed = extent();
  w.time += 2;
  d.update();
  const round = extent();
  assert.ok(Math.abs(round - 2 * R) < 0.02, `round again: ${round.toFixed(3)} m across`);
  assert.ok(squashed < round - 0.01, `squashed along the kick: ${squashed.toFixed(3)} m across`);
  d.dispose();
});
