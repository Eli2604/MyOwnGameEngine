import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { fling, flungHit, standUp, FLUNG, ownLanding } from '../src/sim/flung.js';
import { jointsOf, bodyPartsOf } from '../src/sim/bodyRagdoll.js';
import { landingPart } from '../src/sim/thrown.js';
import { startThrown, stepThrown, lyingTilt } from '../src/ai/thrown.js';
import { blastThrow } from '../src/sim/bodyHarm.js';
import { MAT } from '../src/sim/materials.js';

/**
 * One model for a body flung (PLAN3 EK, sim/flung.js): the point body far from the camera, the
 * jointed ragdoll near it, one hand-off between them, one rule of harm, one getting up.
 */

/** A flat grass world (24 × 16 m) with one guard on it at (8, 8). */
function yard({ eye = null } = {}) {
  const sim = createSimulation({ world: { size: [24, 8, 16], h: 0.2, ground: 'grass' }, weather: { windSpeed: 0 }, objects: [{ type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 8, z: 8 }], noFire: true });
  sim.step(sim.dt);
  const w = sim.world;
  const m = w.enemies[0];
  m.p = [8, sim.ai.floorAt(8, 8, 3) ?? 0, 8];
  m.yaw = Math.PI / 2;
  if (eye) w.eye = eye;
  return { sim, w, m };
}

/** Step until he is up again (or t s): the tiers he went through, where he lay, how he ended. */
function run(sim, m, t = 15, each = null) {
  const w = sim.world, end = w.time + t;
  const seen = { tiers: new Set(), lying: null, up: null, maxX: -Infinity };
  while (w.time < end) {
    sim.step(sim.dt);
    each?.(w.time);
    const T = m.thrown;
    if (T) {
      seen.tiers.add(T.tier);
      if (T.c) seen.maxX = Math.max(seen.maxX, T.c[0]);
      if (T.phase === 'lying' && !seen.lying) seen.lying = { p: m.p.slice(), t: w.time, tilt: T.tilt };
    }
    if (seen.lying && !T && !seen.up) seen.up = { t: w.time, anim: m.anim, body: m.body };
    if (seen.up && w.time > seen.up.t + 0.5) break;
  }
  return seen;
}

test('no camera: a blast throws him as the point body (no physics), he lands, lies and gets up', () => {
  const { sim, w, m } = yard();
  assert.ok(blastThrow(sim, m, [85 * 6, 85 * 3, 0]));
  assert.equal(m.thrown.tier, 'point');
  assert.equal(m.thrown.cause, 'blast');
  const s = run(sim, m);
  assert.deepEqual([...s.tiers], ['point']);
  assert.equal(jointsOf(sim).length, 0, 'never in the physics');
  assert.ok(s.lying && s.lying.p[0] > 9, `thrown on (${s.lying?.p[0].toFixed(2)})`);
  assert.ok(s.up && s.up.anim === 'getUp', 'up again');
  assert.ok(w.events.some((e) => e.type === 'flungUp' && !e.hurt));
});

test('near the camera: the jointed ragdoll takes him; at rest it hands him back lying; the one getting up', () => {
  const { sim, w, m } = yard({ eye: [8, 2, 14] });
  m.body = 'bare';
  fling(sim, m, { v: [5, 3, 0], cause: 'push' });
  assert.equal(m.thrown.tier, 'joints');
  assert.ok(bodyPartsOf(sim, m), 'a body of parts in the physics');
  assert.ok(m.body?.bones?.hips, 'drawn from the ragdoll');
  assert.ok(w.events.some((e) => e.type === 'flung' && e.tier === 'joints'));
  const s = run(sim, m);
  assert.ok(s.tiers.has('joints') && s.tiers.has('point'), [...s.tiers].join());
  assert.ok(s.lying && s.lying.p[0] > 8.8, `lies on from where he was (${s.lying?.p[0].toFixed(2)})`);
  assert.ok(Math.abs(s.lying.p[1] - 0.2) < 0.25, `on the ground (${s.lying.p[1].toFixed(2)})`);
  assert.ok(m.thrown == null && s.up?.anim === 'getUp', 'up by the same rule');
  assert.equal(m.body, 'bare', 'his own body back (his flung one gone)');
  assert.equal(jointsOf(sim).length, 0);
});

test('the hand-off both ways: the camera comes near in his flight; leaves while the ragdoll has him', () => {
  // far (the point body), then the camera comes over: the ragdoll from his middle and velocity
  const a = yard({ eye: [8, 2, 200] });
  fling(a.sim, a.m, { v: [4, 4, 0], cause: 'push' });
  assert.equal(a.m.thrown.tier, 'point');
  a.sim.step(a.sim.dt);
  const c0 = a.m.thrown.c.slice(), v0 = a.m.thrown.v.slice();
  a.w.eye = [8, 2, 12];
  a.sim.step(a.sim.dt);
  assert.equal(a.m.thrown.tier, 'joints');
  const pel = bodyPartsOf(a.sim, a.m).pelvis;
  // (one step on from there: dt s at his velocity, under gravity)
  const dt = a.sim.dt, at = [c0[0] + v0[0] * dt, c0[1] + v0[1] * dt - 4.9 * dt * dt, c0[2] + v0[2] * dt];
  assert.ok(Math.hypot(pel.pos[0] - at[0], pel.pos[1] - at[1], pel.pos[2] - at[2]) < 0.4, `where he was (${pel.pos.map((x) => x.toFixed(2))} against ${at.map((x) => x.toFixed(2))})`);
  assert.ok(Math.abs(pel.vel[0] - v0[0]) < 1, `as fast (${pel.vel[0].toFixed(2)} against ${v0[0].toFixed(2)})`);
  // the camera goes: the point body from the pelvis, on at its speed
  for (let i = 0; i < 6; i++) a.sim.step(a.sim.dt);
  const p1 = bodyPartsOf(a.sim, a.m).pelvis.pos.slice();
  a.w.eye = [8, 2, 300];
  a.sim.step(a.sim.dt);
  assert.equal(a.m.thrown.tier, 'point');
  assert.equal(bodyPartsOf(a.sim, a.m), null, 'out of the physics');
  assert.ok(Math.hypot(a.m.thrown.c[0] - p1[0], a.m.thrown.c[2] - p1[2]) < 0.3, 'from where the pelvis was');
  const s = run(a.sim, a.m);
  assert.ok(s.up, 'and on to his getting up');
});

test('at most FLUNG.joints ragdolls in the open: the rest fly as point bodies', () => {
  const { sim, w } = yard({ eye: [8, 2, 12] });
  const men = [];
  for (let i = 0; i < FLUNG.joints + 2; i++) {
    const m = { name: `m${i}`, p: [4 + i, 0.2, 8], yaw: 0, health: 100 };
    w.enemies.push(m);
    men.push(m);
    fling(sim, m, { v: [0, 3, 2], cause: 'blast' });
  }
  assert.equal(men.filter((m) => m.thrown.tier === 'joints').length, FLUNG.joints);
  assert.equal(men.filter((m) => m.thrown.tier === 'point').length, 2);
});

test('one rule of harm: the same blow on the same part does the same, whichever body; soft hits nothing; the throw\'s own landing no harm', () => {
  const S = { world: { time: 0, events: [] }, ai: null };
  const a = { p: [0, 0, 0], health: 100 }, b = { p: [0, 0, 0], health: 100 };
  flungHit(S, a, { part: 'torso', v: 9, surface: 'stone', mass: 30, event: false });
  flungHit(S, b, { part: 'torso', v: 9, surface: 'stone', mass: 30, event: false });
  assert.deepEqual(a.injuries.map((q) => q.what), b.injuries.map((q) => q.what));
  assert.ok(a.injuries.some((q) => /flail|ribs/.test(q.what)) && a.health < 100, `ribs at 9 m/s (${a.injuries.map((q) => q.what)})`);
  const c = { p: [0, 0, 0], health: 100 };
  const r = flungHit(S, c, { part: 'torso', v: 3, surface: 'grass', event: false });
  assert.ok(r.harm === 0 && !c.injuries?.length && c.health === 100, 'a 3 m/s landing on grass: nothing');
  const d = { p: [0, 0, 0], health: 100 };
  const own = ownLanding('hipThrow');
  assert.equal(flungHit(S, d, { part: 'torso', v: own, own, surface: 'stone', event: false }).harm, 0, 'a hip throw\'s own landing (a break-fall)');
  // critically hurt: he stays down
  const e = { p: [0, 0, 0], health: 100, name: 'e' };
  flungHit(S, e, { part: 'head', v: 8, surface: 'stone', event: false });
  standUp(S, e);
  assert.equal(e.anim, 'woundedDown');
});

test('his orientation: over the hip he turns over and lies on his back; the part he lands on by it', () => {
  const host = { solid: (x, y) => y < 0, floor: () => 0 };
  const m = { p: [0, 0, 0], health: 100 };
  startThrown(m, 'hipThrow', [1, 0], 0, { stun: 2 });
  let lay = null;
  for (let t = 0; t < 6 && m.thrown; t += 1 / 60) {
    stepThrown(m, 1 / 60, host, t);
    if (m.thrown?.phase === 'lying' && lay == null) lay = m.thrown.tilt;
  }
  assert.ok(Math.abs(lay - 1.5 * Math.PI) < 1e-9, `on his back (${lay?.toFixed(2)})`);
  assert.equal(landingPart(0.1), 'shinL', 'feet first: his legs');
  assert.equal(landingPart(Math.PI), 'head', 'head first');
  assert.equal(landingPart(1.5 * Math.PI), 'torso', 'flat');
  assert.equal(lyingTilt(2.5), Math.PI / 2);
});

test('into deep water: the ragdoll hands him to the point body, which plunges him (sim/waterBody.js)', () => {
  const sim = createSimulation({ world: { size: [20, 4, 20], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 2, z: 10 }] });
  const w = sim.world;
  const g = 14;
  for (let x = 0; x < w.nx; x++) for (let z = 0; z < w.nz; z++) for (let y = 0; y < g; y++) w.setVoxel(w.idx(x, y, z), MAT.soil ?? 1);
  for (let x = 12; x < 68; x++) for (let z = 12; z < 68; z++) for (let y = g - 8; y < g; y++) w.setVoxel(w.idx(x, y, z), MAT.water, { liquid: true });
  w.rebuildLists?.();
  w.updateDerived?.();
  const m = w.enemies[0];
  m.p = [2, g * w.h, 10];
  m.yaw = Math.PI / 2;
  w.eye = [2, 5, 14];
  fling(sim, m, { v: [5, 3, 0], cause: 'push' });
  assert.equal(m.thrown.tier, 'joints');
  let plunged = false;
  for (let i = 0; i < 240 && !plunged; i++) {
    sim.step(sim.dt);
    plunged = !!m.plunge;
  }
  assert.ok(plunged, 'in the water, plunging');
  assert.equal(bodyPartsOf(sim, m), null, 'out of the physics');
  assert.ok(w.events.some((e) => e.type === 'fellInWater'));
});

test('a ship: her man down falls in her frame through the same fling (far from the camera: laid at once)', async () => {
  const { DECK_Y } = await import('../src/vehicles/water/frigateLayout.js');
  const F = { ship: { toWorld: (p) => p, body: { R: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, crew: { men: [] } };
  const m = { name: 'gunner', p: [0, DECK_Y.upper, 0], yaw: 0, dead: true };
  const sim = { world: { time: 0, events: [], eye: [500, 0, 0] } };
  const rec = fling(sim, m, { on: F, ship: F, cause: 'deck', v: [2, 0.4, 0] });
  assert.ok(rec.laid && rec.frame === 'ship' && m.body === rec, 'laid down on her deck');
  assert.ok(sim.world.events.some((e) => e.type === 'flung' && e.tier === 'laid'));
  const sim2 = { world: { time: 0, events: [], eye: [0, 0, 0] } };
  const n = { name: 'boy', p: [0, DECK_Y.upper, 0], yaw: 0, dead: true };
  const rec2 = fling(sim2, n, { on: F, ship: F, cause: 'deck', v: [2, 0.4, 0] });
  assert.ok(!rec2.laid && rec2.bones.hips && !rec2.still, 'near: a ragdoll in her frame');
});
