// FEAT-364 (WP-WASH3): a flyer's trailing vortices in cruise (sim/wingVortex.js): their strength, sinking and decay by
// the rules; felt by the air grid (written into the awake cells, added by airAt elsewhere, not twice); the cost
// capped, nothing when nothing flies; and the wing wash on the Rig's stage (rig/rigWash.js): only with a flyer
// flying, only in an environment with a ground (or the sea), air and weight.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { VORTEX, trailPair, pairMotion, stepWingVortex, stirVortexAir, vortexAt, vortexSpots, trailSources, useBirdWing } from '../src/sim/wingVortex.js';
import { birdWing } from '../src/sim/animals.js';
useBirdWing(birdWing);
import { airAt } from '../src/sim/airAt.js';
import { surfaceY } from '../src/sim/ground.js';
import { rigWashOn, newRigWash, stepRigWash } from '../src/rig/rigWash.js';
import { WING } from '../src/sim/wingWash.js';

const close = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);

function field(size = 60) {
  const sim = createSimulation({ world: { size: [size, 24, size], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [] });
  const w = sim.world;
  w.time = 0;
  w.windNow = [0, 0];
  return { sim, w };
}
const dragonAt = (w, x, z, alt) => ({ p: [x, surfaceY(w, x, z, 0) + alt, z], mode: 'air', flapPhase: 0.3, flapAmp: 0, k: 1, health: 600 });
/** The dragon gliding along +x at V m/s, alt m up, for T s (the world's other steps not run). */
function glide(w, { V = 20, alt = 10, T = 1, x0 = 8, z = 30, dt = 0.05 } = {}) {
  const d = dragonAt(w, x0, z, alt);
  w.dragons = [d];
  for (let t = 0; t < T; t += dt) {
    w.time += dt;
    d.p[0] += V * dt;
    stepWingVortex({ world: w }, dt);
  }
  return d;
}

test('the trailing pair by the rules: Γ0 = W / (ρ V b0), b0 = π/4 span, sinking at Γ0 / 2πb0', () => {
  const P = trailPair(3000, 11, 20);
  const b0 = VORTEX.loadFactor * 11;
  assert.ok(close(P.b0, b0, 1e-9));
  assert.ok(close(P.gamma0, (3000 * VORTEX.g) / (VORTEX.rho * 20 * b0), 1e-9));
  assert.ok(close(P.w0, P.gamma0 / (2 * Math.PI * b0), 1e-9));
  assert.ok(P.gamma0 > 100 && P.gamma0 < 200, `the dragon's ~140 m²/s (${P.gamma0.toFixed(1)})`);
  // twice as fast: half the circulation; a gull's far weaker; a songbird's under the rules' floor; hovering none
  assert.ok(close(trailPair(3000, 11, 40).gamma0, P.gamma0 / 2, 1e-9));
  assert.ok(trailPair(1, 1.4, 10).gamma0 < 1);
  assert.ok(trailPair(0.02, 0.24, 10).gamma0 < VORTEX.minGamma);
  assert.equal(trailPair(3000, 11, VORTEX.minV * 0.5), null);
  // near the ground its images: it sinks slower and spreads
  const free = pairMotion(100, 8, Infinity), low = pairMotion(100, 8, 2);
  assert.ok(low.sink < free.sink * 0.5 && low.spread > 1, `sink ${low.sink.toFixed(2)} vs ${free.sink.toFixed(2)}, spread ${low.spread.toFixed(2)}`);
});

test('a gliding dragon sheds a trail that sinks at w0 and decays as e^(−t/τ), and is dropped past its life', () => {
  const { w } = field(80);
  glide(w, { V: 20, alt: 18, T: 1 });
  const segs = w.vortex.segs;
  assert.ok(segs.length >= 3, `segments shed (${segs.length})`);
  const s = segs[0];
  const P = trailPair(3000, 11, 20);
  assert.ok(close(s.G0, P.gamma0, 0.05), `its circulation ${s.G0.toFixed(1)} ~ ${P.gamma0.toFixed(1)}`);
  // the dragon gone, the trail left alone: it sinks, decays
  w.dragons = [];
  const y0 = s.c[1], G0 = s.G, a0 = s.age;
  for (let i = 0; i < 20; i++) {
    w.time += 0.05;
    stepWingVortex({ world: w }, 0.05);
  }
  const sink = (y0 - s.c[1]) / 1;
  assert.ok(close(sink, P.w0, 0.25), `sinks ~w0 (${sink.toFixed(2)} vs ${P.w0.toFixed(2)} m/s)`);
  assert.ok(close(s.G, G0 * Math.exp(-(s.age - a0) / s.tau), 1e-6), 'decays by its time constant');
  for (let i = 0; i < 400 && w.vortex.segs.length; i++) {
    w.time += 0.1;
    stepWingVortex({ world: w }, 0.1);
  }
  assert.equal(w.vortex.segs.length, 0, 'all gone past their life');
  assert.equal(w.vortex.box, null);
});

test('the air grid feels it: down between the tips, up outside; written into the awake cells, airAt not counting it twice', () => {
  const { w } = field(80);
  glide(w, { V: 20, alt: 12, T: 0.6 });
  w.dragons = [];
  const s = w.vortex.segs[w.vortex.segs.length - 1];
  // between the tips (under its middle) and just outside a tip: the swirl as the rules have it
  const mid = [s.c[0], s.c[1], s.c[2]];
  const v = vortexAt(w, mid, [0, 0, 0]);
  assert.ok(v[1] < -2, `down between them (${v[1].toFixed(2)} m/s)`);
  const out = [s.c[0], s.c[1], s.c[2] + s.b / 2 + 1.5];
  assert.ok(vortexAt(w, out, [0, 0, 0])[1] > 1, 'up outside a tip');
  // written into the grid's awake cells
  w.vx.fill(0);
  w.vy.fill(0);
  w.vz.fill(0);
  w.airAwake?.fill(1);
  stirVortexAir(w);
  const a = Math.floor(mid[0] / w.ah) + w.anx * (Math.floor(mid[1] / w.ah) + w.any * Math.floor(mid[2] / w.ah));
  assert.ok(w.vy[a] < -1, `the grid's own cell goes down (${w.vy[a].toFixed(2)})`);
  assert.ok(w.vortex.M[a], 'the cell marked');
  // airAt there reads the grid and adds nothing more of the written segments
  const P = [(Math.floor(mid[0] / w.ah) + 0.5) * w.ah, (Math.floor(mid[1] / w.ah) + 0.5) * w.ah, (Math.floor(mid[2] / w.ah) + 0.5) * w.ah];
  const A = airAt(w, P, {});
  const direct = vortexAt(w, P, [0, 0, 0], false, w.ah / 2);
  assert.ok(Math.abs(A.vy - direct[1]) < 0.35 * Math.abs(direct[1]) + 0.3, `once, not twice (${A.vy.toFixed(2)} vs ${direct[1].toFixed(2)})`);
  // asleep, the cell's air comes from airAt adding it on read
  w.airAwake?.fill(0);
  const B = airAt(w, P, {});
  assert.ok(B.vy < -1, `asleep: added on read (${B.vy.toFixed(2)})`);
});

test('nothing when nothing flies; the cost capped (segments, flyers); hovering sheds no trail', () => {
  const { w } = field(60);
  for (let i = 0; i < 10; i++) stepWingVortex({ world: w }, 0.05);
  assert.equal(w.vortex, undefined, 'no state at all');
  // a hovering dragon: its downwash, no trail
  const d = dragonAt(w, 30, 30, 8);
  w.dragons = [d];
  for (let i = 0; i < 10; i++) {
    w.time += 0.05;
    stepWingVortex({ world: w }, 0.05);
  }
  assert.equal(w.vortex.segs.length, 0, 'hovering: none');
  // a crowd of gulls cruising: at most maxFlyers trails, at most maxSegments segments
  w.dragons = [];
  w.animals = Array.from({ length: 30 }, (_, i) => ({ species: 'gull', air: true, anim: 'glide', p: [5 + i, 15, 10 + i], vel: [10, 0, 0], size: 1 }));
  assert.ok(trailSources(w).length <= VORTEX.maxFlyers);
  for (let i = 0; i < 400; i++) {
    w.time += 0.05;
    for (const a of w.animals) a.p[0] = 5 + ((a.p[0] + 0.5 - 5) % 50);
    stepWingVortex({ world: w }, 0.05);
  }
  assert.ok(w.vortex.segs.length > 0 && w.vortex.segs.length <= VORTEX.maxSegments, `capped (${w.vortex.segs.length})`);
});

test("the trail's footprints near the ground (the snow drift reads the air there)", () => {
  const { w } = field(80);
  glide(w, { V: 20, alt: 4, T: 0.8 });
  const spots = vortexSpots(w);
  assert.ok(spots.length > 0 && spots.length <= VORTEX.snow.maxSpots);
  assert.equal(spots[0].air.type, 'vortex');
  // high up: none
  const F = field(80);
  glide(F.w, { V: 20, alt: 20, T: 0.6 });
  assert.equal(vortexSpots(F.w).length, 0);
});

/** A flyer on the Rig's stage as rig/flyerEnv.js has it: a dragon hovering alt m over a flat stage. */
function stageFlyer({ alt = 3, airborne = true, mass = 3000, span = 11 } = {}) {
  const p = [0, alt, 0];
  return { name: 'dragon', spec: () => ({ mass, tracks: [] }), span: () => span, airborne: () => airborne, pos: () => p, ground: () => 0, phase: () => 0.3, beat: () => 1, power: () => 1, off: () => false };
}
const seeded = (s = 7) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
function runRig(Y, env, soil = null, T = 1) {
  const S = newRigWash();
  const puffs = [];
  let out = null;
  for (let t = 0; t < T; t += 1 / 60) {
    out = stepRigWash(S, { flyer: Y, env, soil, dt: 1 / 60, rand: seeded() });
    puffs.push(...out.puffs);
  }
  return { S, out, puffs };
}
const ENV = (environment = 'land', more = {}) => ({ environment, gravity: environment === 'space' ? 0 : 9.81, weather: 'clear', ...more });

test("the Rig's stage runs the wash only with a flyer flying and the environment on (a ground or the sea, air, weight)", () => {
  assert.ok(rigWashOn(ENV('land')) && rigWashOn(ENV('sea')));
  assert.ok(!rigWashOn(ENV('air')) && !rigWashOn(ENV('space')) && !rigWashOn(ENV('land', { gravity: 0 })));
  // the dragon low over dust: puffs blown out along the ground
  const { puffs, S } = runRig(stageFlyer({ alt: 3 }), ENV('land'), 'dust');
  assert.ok(puffs.length > 5, `dust puffed (${puffs.length})`);
  assert.ok(S.U > WING.dust.U);
  const outward = puffs.filter((f) => f.p[0] * f.v[0] + f.p[2] * f.v[2] > 0).length;
  assert.ok(outward > puffs.length * 0.9, 'blown outward');
  assert.ok(puffs.every((f) => f.kind === 'dust'));
  // grass: leaves; the sea: spray; mud, rain: nothing
  assert.ok(runRig(stageFlyer(), ENV('land'), 'grass').puffs.every((f) => f.kind === 'leaf'));
  assert.ok(runRig(stageFlyer({ alt: 2 }), ENV('sea')).puffs.some((f) => f.kind === 'spray'));
  assert.equal(runRig(stageFlyer(), ENV('land'), 'mud').puffs.length, 0);
  assert.equal(runRig(stageFlyer(), ENV('land', { weather: 'rain' }), 'dust').puffs.length, 0);
  // off: in the air, in space, standing, high up
  assert.equal(runRig(stageFlyer(), ENV('air'), 'dust').out.src, null);
  assert.equal(runRig(stageFlyer(), ENV('space'), 'dust').out.src, null);
  assert.equal(runRig(stageFlyer({ airborne: false }), ENV('land'), 'dust').out.src, null);
  assert.equal(runRig(stageFlyer({ alt: 80 }), ENV('land'), 'dust').puffs.length, 0);
  // a light flyer (the phoenix's size) pushes far less than the dragon
  const light = runRig(stageFlyer({ mass: 12, span: 2.4, alt: 1 }), ENV('land'), 'dust');
  assert.ok((light.S.U ?? 0) < S.U * 0.5);
});

// FEAT-364 (WP-WASH4): the trail near the ground rebounds (its secondary vortex), far from it links up (the Crow
// instability), every number the rules'; and with the air on the GPU the trail is written into the GPU grid too.
import { crossVel, groundStep, crowStep } from '../src/sim/wingVortex.js';
import { gpuAirPush } from '../src/sim/gpu/airPush.js';

const GRD = VORTEX.ground, CROW = VORTEX.crow;
/** A lone segment of the dragon's trail (20 m/s) h m over the ground (its top gy), as sim/wingVortex.js sheds it. */
function lone(h, { ph = 0, gy = 0 } = {}) {
  const P = trailPair(3000, 11, 20);
  return { c: [40, gy + h, 40], d: [1, 0, 0], L: 4, b: P.b0, b0: P.b0, G0: P.gamma0, G: P.gamma0, rc: P.rc, tau: P.tau, t0: P.t0, life: P.life, age: 0, gy, written: false, sec: null, A: P.b0 * CROW.seed, ph, tl: null, Gl: 0, bA: P.b0, yA: gy + h };
}

test("the pair's motion as point vortices with their images: alone, as pairMotion; a secondary vortex slows its sinking", () => {
  const G = 140, b = 8.6;
  for (const h of [3, 6, 12, 40]) {
    const u = crossVel([[b / 2, h, G]], 0, 1e-4);
    const m = pairMotion(G, b, h);
    assert.ok(Math.abs(-u[1] - m.sink) < 1e-6 * G && Math.abs(u[0] - m.spread) < 1e-6 * G, `h ${h}: sink ${(-u[1]).toFixed(3)} / ${m.sink.toFixed(3)}, spread ${u[0].toFixed(3)} / ${m.spread.toFixed(3)}`);
  }
  // the ground's secondary vortex (the other way round, outboard and under it): the primary sinks slower
  const h = 5;
  const alone = crossVel([[b / 2, h, G]], 0, 0.5);
  const withSec = crossVel([[b / 2, h, G], [b / 2 + GRD.out * h, GRD.z * h, -GRD.secShare * G]], 0, 0.5);
  assert.ok(withSec[1] > alone[1] + 0.3, `slowed: ${withSec[1].toFixed(2)} vs ${alone[1].toFixed(2)} m/s`);
});

test('near the ground the trail rebounds: it stops sinking, climbs back a little and spreads (its secondary vortex)', () => {
  const { w } = field(80);
  const s = lone(GRD.sepH * 8.6 * 1.2, { gy: surfaceY(w, 40, 40, 0) });
  w.vortex = { segs: [s], t: 0, gatherT: 0, M: null, cells: [], stirT: -1e9, box: null };
  const hs = [];
  for (let t = 0; t < 6 * s.t0; t += 0.05) {
    w.time += 0.05;
    stepWingVortex({ world: w }, 0.05);
    if (!w.vortex.segs.length) break;
    hs.push(s.c[1] - s.gy);
  }
  assert.ok(s.sec, 'a secondary vortex rolled up under it');
  let min = Infinity, climb = 0;
  for (const h of hs) {
    min = Math.min(min, h);
    climb = Math.max(climb, h - min);
  }
  assert.ok(min > 2 * s.rc, `it never reaches the ground (lowest ${min.toFixed(2)} m)`);
  assert.ok(climb > 0.05 * s.b0, `it climbs back (${climb.toFixed(2)} m over its lowest)`);
  assert.ok(s.b > 1.2 * s.b0, `spread (${s.b.toFixed(1)} m apart, from ${s.b0.toFixed(1)})`);
  // the secondary is felt by the air: near it the swirl differs from the primary pair's alone
  const q = lone(5, { gy: s.gy });
  q.sec = { y: q.b / 2 + GRD.out * 5, z: GRD.z * 5, G: GRD.secShare * q.G, age: 0 };
  Object.assign(q, { R: Math.min(VORTEX.grid.maxReach, VORTEX.grid.reachB * q.b0), rad: 1e9 });
  w.vortex = { segs: [q], box: [-1e9, -1e9, -1e9, 1e9, 1e9, 1e9] };
  const p = [q.c[0], q.gy + q.sec.z + 0.5, q.c[2] + q.sec.y];
  const withIt = vortexAt(w, p, [0, 0, 0]);
  q.sec = null;
  const without = vortexAt(w, p, [0, 0, 0]);
  assert.ok(Math.hypot(withIt[0] - without[0], withIt[1] - without[1], withIt[2] - without[2]) > 1, 'its secondary swirls the air by it');
});

test('far from the ground the pair links up (Crow): growing as e^(0.83 t / t0) from the seed, linked near 5 t0, then decaying faster', () => {
  const s = lone(400);
  const A0 = s.A;
  const dt = 0.05;
  let t = 0;
  for (; t < s.t0 && s.tl == null; t += dt) {
    s.age += dt;
    crowStep(s, 400, dt);
  }
  assert.ok(close(s.A, A0 * Math.exp((CROW.growth * t) / s.t0), 1e-6), 'its growth rate the rules\'');
  for (; t < 12 * s.t0 && s.tl == null; t += dt) {
    s.age += dt;
    crowStep(s, 400, dt);
  }
  assert.ok(s.tl != null, 'linked');
  assert.ok(s.tl / s.t0 > 3.5 && s.tl / s.t0 < 7, `linked at ${(s.tl / s.t0).toFixed(2)} t0`);
  // pinched at its station (the lines met), apart half a wavelength on: the far field of the pinched one far weaker
  const { w } = field(80);
  const pin = lone(12, { ph: 0 }), apart = lone(12, { ph: Math.PI });
  for (const q of [pin, apart]) Object.assign(q, { A: s.A, tl: 0, Gl: q.G0, age: 0 });
  crowStep(pin, 12, 0);
  crowStep(apart, 12, 0);
  assert.ok(pin.bA < apart.bA && pin.yA < apart.yA, 'in and down where pinched, out and up between');
  const at = (q) => {
    w.vortex = { segs: [q], box: [-1e9, -1e9, -1e9, 1e9, 1e9, 1e9] };
    q.R = Math.min(VORTEX.grid.maxReach, VORTEX.grid.reachB * q.b0);
    q.rad = 1e9;
    return Math.hypot(...vortexAt(w, [q.c[0], q.yA, q.c[2] + 1.2 * q.b0], [0, 0, 0]));
  };
  assert.ok(at(pin) < 0.5 * at(apart), `the rings' far field ${at(pin).toFixed(2)} vs ${at(apart).toFixed(2)} m/s`);
  // once linked its circulation decays by ringDecay t0, faster than the pair's own decay t0
  assert.ok(CROW.ringDecay < VORTEX.decay);
  const { w: W2 } = field(80);
  const r = lone(20);
  Object.assign(r, { tl: 0, Gl: r.G0 });
  W2.vortex = { segs: [r], t: 0, gatherT: 0, M: null, cells: [], stirT: -1e9, box: null };
  W2.time += 1;
  stepWingVortex({ world: W2 }, 1);
  assert.ok(close(r.G, r.G0 * Math.exp(-1 / (CROW.ringDecay * r.t0)), 1e-9));
  // the seed by the air's turbulence: in a wind the trail starts nearer linking
  const calm = field(80), windy = field(80);
  windy.w.windNow = [8, 0];
  glide(calm.w, { alt: 18, T: 1 });
  glide(windy.w, { alt: 18, T: 1 });
  assert.ok(windy.w.vortex.segs[0].A > calm.w.vortex.segs[0].A);
  // the cap: still at most maxSegments
  assert.equal(VORTEX.maxSegments, 96);
});

test('with the air on the GPU the trail is written into the GPU grid too (its pushed velocity), as the CPU grid has it', () => {
  const { w } = field(80);
  glide(w, { V: 20, alt: 12, T: 0.6 });
  w.dragons = [];
  w.airAwake?.fill(1);
  // the CPU's: into vx, vy, vz
  w.vx.fill(0);
  w.vy.fill(0);
  w.vz.fill(0);
  stirVortexAir(w);
  const cpu = [Float32Array.from(w.vy), Float32Array.from(w.vx)];
  // the GPU's: into w.airPush (3 a cell), the cells marked the same, the kernel told to add it
  const P = gpuAirPush(w);
  assert.ok(P && w.airPushOn, 'pushed');
  let most = 0, diff = 0;
  for (let a = 0; a < w.NA; a++) {
    most = Math.max(most, Math.abs(cpu[0][a]));
    diff = Math.max(diff, Math.abs(P[a * 3 + 1] - cpu[0][a]), Math.abs(P[a * 3] - cpu[1][a]));
  }
  assert.ok(most > 1 && diff < 1e-3 * most, `the same push (${diff.toExponential(2)} off of ${most.toFixed(2)})`);
  assert.ok(w.vortex.cells.length > 0 && w.vortex.cells.every((a) => w.vortex.M[a]));
  // the trail gone: the push cleared, the kernel adds nothing
  w.vortex.segs.length = 0;
  w.vortex.box = null;
  gpuAirPush(w);
  assert.ok(!w.airPushOn && w.airPush.every((v) => v === 0), 'cleared');
});
