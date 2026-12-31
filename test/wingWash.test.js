// FEAT-364: wing beats push the air (sim/wingWash.js, through sim/shake.js as a rotor's wash), and the air blowing
// over water shows on it (sim/airOverWater.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { inducedVelocity, groundEffect, wingSources, stepWingWash, washAtGround, WING } from '../src/sim/wingWash.js';
import { stepShake, airShakeAt } from '../src/sim/shake.js';
import { stepSand } from '../src/sim/sand.js';
import { dustStats } from '../src/sim/groundDust.js';
import { waterDisturbance, airWaterPatches, stepAirOverWater } from '../src/sim/airOverWater.js';
import { surfaceY } from '../src/sim/ground.js';

const RHO = 1.225, G = 9.81;
const momentum = (m, span) => Math.sqrt((m * G) / (2 * RHO * Math.PI * (span / 2) ** 2));

test('the downwash by momentum: √(W / 2ρA) over the wing disc; less flying on, more on the downstroke', () => {
  for (const [m, span] of [[0.02, 0.24], [0.33, 0.65], [4.5, 2.1], [3000, 11], [12000, 18]]) {
    const vi = inducedVelocity(m, span);
    assert.ok(Math.abs(vi - momentum(m, span)) < 1e-9 * vi, `${m} kg, ${span} m: ${vi.toFixed(3)} m/s`);
    // flying on at V it meets more air: vi (vi² + V²)^½ = vh² (Glauert)
    const V = 3 * vi, vf = inducedVelocity(m, span, V);
    assert.ok(vf < vi * 0.4 && Math.abs(vf * Math.sqrt(vf * vf + V * V) - vi * vi) < 1e-6 * vi * vi, 'forward flight');
    // the downstroke carrying 1.9 × its weight: √1.9 × the wash
    assert.ok(Math.abs(inducedVelocity(m, span, 0, 1.9) / vi - Math.sqrt(1.9)) < 1e-9);
  }
  // the numbers: a sparrow ~1.5 m/s, a pigeon ~2, the dragon (3 t, 11 m) ~11 (a helicopter's ~10)
  assert.ok(momentum(0.02, 0.24) > 1.2 && momentum(0.02, 0.24) < 2);
  assert.ok(Math.abs(inducedVelocity(3000, 11) - 11.2) < 0.2);
  assert.equal(inducedVelocity(0, 1), 0);
  assert.ok(groundEffect(0, 5) === 1 && groundEffect(10, 5) < 0.4);
});

/** A dry field (sand or soil), still air, and what flies over it. */
function field(surface = 'sand', size = 40) {
  const sim = createSimulation({
    world: { size: [size, 4, size], h: 0.25, ground: 'soil' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: surface ? [{ type: 'terrain', params: { width: size, depth: size, base: 0.5, surface, areas: [] }, x: size / 2, z: size / 2 }] : [],
  });
  const w = sim.world;
  w.time = 0;
  const fake = { world: w, weather: { windSpeed: 0, windDir: 0, rain: 0, sunshine: 0.8, ambient: 18 } };
  return { sim, w, fake };
}
const dragonAt = (w, x, z, alt, o = {}) => ({ p: [x, surfaceY(w, x, z, 0) + alt, z], mode: 'air', flapPhase: o.phase ?? 0.3, flapAmp: 1, k: 1, health: 600 });
const sparrowAt = (w, x, z, alt) => ({ species: 'songbird', air: true, anim: 'takeoff', p: [x, surfaceY(w, x, z, 0) + alt, z], vel: [0, 1, 0], owner: 'hedge' });
/** The wash gathered (wingWash), the field's sources (shake), the sand stepped, a few times. */
function run(F, secs = 3) {
  const dt = 0.1;
  for (let t = 0; t < secs; t += dt) {
    F.w.time += dt;
    stepWingWash(F.fake, dt);
    stepShake({ world: F.w, rand: Math.random }, dt);
    if (Math.round(t * 10) % 10 === 0) stepSand(F.fake, 1);
  }
}

test("the dragon's gathered wash is the momentum law's at its mass and beat; a sparrow's is none", () => {
  const F = field(null, 40);
  F.w.dragons = [dragonAt(F.w, 20, 20, 3)];
  F.w.animals = [sparrowAt(F.w, 5, 5, 0.3)];
  const src = wingSources(F.fake);
  assert.equal(src.length, 1, 'the dragon only');
  const s = src[0];
  assert.equal(s.flyer, 'dragon');
  assert.equal(s.air.R, WING.kinds.dragon.span / 2);
  // its beat's lift share (its rig file's clip) × its weight, at rest: √(share W / 2ρA)
  assert.ok(Math.abs(s.air.vi - momentum(3000, 11) * Math.sqrt(s.share)) < 1e-6, `vi ${s.air.vi.toFixed(2)} (share ${s.share.toFixed(2)})`);
  // the downstroke pushes harder than the upstroke
  const up = wingSources({ world: { ...F.w, dragons: [dragonAt(F.w, 20, 20, 3, { phase: 0.85 })] } })[0];
  assert.ok(s.share > 1 && up.share < s.share, `downstroke ${s.share.toFixed(2)}, upstroke ${up?.share.toFixed(2)}`);
  // through the shake field: airAt's push outward along the ground round it
  F.w.wingSrc = src;
  stepShake({ world: F.w, rand: Math.random }, 0.2);
  const o = airShakeAt(F.w, [20 + 9, surfaceY(F.w, 29, 20, 0) + 0.5, 20], [0, 0, 0]);
  assert.ok(o[0] > 3, `the wall jet out from under it (${o[0].toFixed(1)} m/s)`);
  // higher up: less at the ground
  const high = wingSources({ world: { ...F.w, dragons: [dragonAt(F.w, 20, 20, 15)] } })[0];
  assert.ok(washAtGround(high) < washAtGround(s) * 0.5);
});

test('a dragon taking off from sand lifts it (and a dust cloud); a sparrow does nothing', () => {
  const D = field('sand');
  D.w.dragons = [dragonAt(D.w, 20, 20, 2.5)];
  run(D);
  assert.ok(D.w.sand.moving > 50, `sand moving under the dragon (${D.w.sand.moving} columns)`);
  assert.ok(D.w.wingDust > 0.05 && dustStats(D.w).kg > 0.01, `a cloud raised (${D.w.wingDust.toFixed(3)} kg)`);
  const S = field('sand');
  S.w.animals = [sparrowAt(S.w, 20, 20, 0.3), sparrowAt(S.w, 20.3, 20, 0.1)];
  run(S);
  assert.equal(S.w.sand.moving, 0, 'a sparrow: no sand moves');
  assert.ok(!(S.w.wingDust > 0), 'and no dust');
  // (and nothing flying: still)
  const N = field('sand');
  run(N);
  assert.equal(N.w.sand.moving, 0);
});

test('a pigeon flock landing on a dusty square stirs a little; one bird lumped with its flock', () => {
  const F = field(null);
  const flock = Array.from({ length: 20 }, (_, i) => ({ species: 'pigeon', air: true, anim: 'land', p: [20 + (i % 5) * 0.5, surfaceY(F.w, 20, 20, 0) + 1, 20 + Math.floor(i / 5) * 0.5], vel: [0.5, -0.8, 0], owner: 'square', seed: 0 }));
  F.w.animals = flock;
  const src = wingSources(F.fake);
  assert.equal(src.length, 1, 'the flock as one source');
  assert.equal(src[0].n, 20);
  assert.ok(Math.abs(src[0].air.R - 0.325 * Math.sqrt(20)) < 1e-9, 'their discs summed');
  run(F, 2);
  const kg = F.w.wingDust;
  assert.ok(kg > 0 && kg < 0.02, `a little dust (${(kg * 1000).toFixed(2)} g)`);
  // a dragon over the same ground: far more
  const D = field(null);
  D.w.dragons = [dragonAt(D.w, 20, 20, 2.5)];
  run(D, 2);
  // over powder snow in the cold: a white cloud; in a thaw it does not blow
  const snowy = (ambient) => {
    const Z = field(null);
    Z.fake.weather.ambient = ambient;
    Z.w.snow = { sh: 0.5, sx: 80, sz: 80, depth: new Float32Array(6400).fill(0.12) };
    Z.w.dragons = [dragonAt(Z.w, 20, 20, 2.5)];
    run(Z, 1);
    return Z.w.wingDust ?? 0;
  };
  assert.ok(snowy(-6) > 0.05 && snowy(4) === 0, 'powder snow lifted in the cold, not in a thaw');
  assert.ok(D.w.wingDust > kg * 50, `the dragon ${D.w.wingDust.toFixed(3)} kg against the flock's ${kg.toFixed(4)}`);
});

test("the water's disturbance grows with the air's speed and is none in still air", () => {
  assert.equal(waterDisturbance(0), 0);
  assert.equal(waterDisturbance(WING.water.U0), 0);
  let last = 0;
  for (const U of [1, 2, 4, 6, 8, 10]) {
    const d = waterDisturbance(U);
    assert.ok(d > last, `${U} m/s: ${d.toFixed(3)}`);
    last = d;
  }
  assert.equal(waterDisturbance(40), 1);
  // over the sea: still air, an eye on it: no patch
  const w = { time: 0, sea: { level: 0 }, eye: [50, 5, 50] };
  const sim = { world: w, weather: { windSpeed: 0 } };
  stepAirOverWater(sim, 0.2);
  assert.equal(w.airWater.patches.length, 0, 'still air: nothing');
  // a dragon low over it: a patch round its wash, spray off it; higher up a weaker one
  const at = (alt) => {
    const W = { time: 0, sea: { level: 0 } };
    const vi = inducedVelocity(3000, 11);
    W.wingSrc = [{ kind: 'wing', flyer: 'dragon', p: [50, 0, 50], hub: [50, alt, 50], alt, air: { type: 'wing', R: 5.5, vi, kH: groundEffect(alt, 5.5) }, ref: {}, moving: true }];
    const S = { world: W, weather: { windSpeed: 0 }, rand: Math.random };
    stepShake(S, 0.2);
    stepAirOverWater(S, 0.2);
    return W;
  };
  const low = at(3), high = at(25);
  const P = low.airWater.patches[0];
  assert.ok(P && P.amp > 0.3 && P.radial, `low: a strong wash out every way (${P?.amp.toFixed(2)}, ${P?.U.toFixed(1)} m/s)`);
  assert.ok(Math.hypot(P.x - 50, P.z - 50) < 3 && P.R > 8 && P.R < 60, `round it (R ${P.R.toFixed(1)} m)`);
  assert.ok(low.shake.fx.some((f) => f.kind === 'wash' && f.air), 'spray lifted');
  const Q = high.airWater.patches[0];
  assert.ok(!Q || Q.amp < P.amp, 'higher up: less');
});

// FEAT-364 (WP-WASH4): a bird of the library standing in on the Rig's stage blows its ground by its species, as the
// world's birds do (rig/birdFlyer.js through rig/rigWash.js), only while it flies, only with air and weight.
import { birdLift } from '../src/sim/wingWash.js';
import { birdFlyer } from '../src/rig/birdFlyer.js';
import { birdAirAct } from '../src/rig/standIn.js';
import { newRigWash, stepRigWash } from '../src/rig/rigWash.js';
import { SPECIES } from '../src/files/creatures.js';

/** A bird standing in on the stage (as rig/stage.js hands it in), its clip's clock run by the test. */
function standInBird({ species = 'eagle', act = 'takeoff', size = 1, alt = null } = {}) {
  const C = { t: 0 };
  const y = alt ?? (SPECIES[species]?.shoulder ?? 0.2) * size;
  const Y = birdFlyer({ species: () => species, size: () => size, act: () => act, time: () => C.t, pos: () => [0, y, 0], heading: () => [1, 0, 0] });
  return { Y, C };
}
const seededRand = (s = 11) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
/** T s of the stage's wash on it: the most U seen at the ground, the puffs, the last state. */
function rigBird(B, env = { environment: 'land', gravity: 9.81, weather: 'clear' }, soil = 'dust', T = 3) {
  const S = newRigWash();
  const rand = seededRand();
  let U = 0, src = 0;
  const puffs = [];
  for (let t = 0; t < T; t += 1 / 60) {
    B.C.t = t;
    const o = stepRigWash(S, { flyer: B.Y, env, soil, dt: 1 / 60, rand });
    U = Math.max(U, o.U);
    if (o.src) src++;
    puffs.push(...o.puffs);
  }
  return { U, src, puffs, S };
}

test("a bird's lift share: by its act, its slow beat pulsing (the downstroke the most), a fast one steady", () => {
  assert.equal(birdLift('flap', 0), WING.birdShare.flap);
  assert.equal(birdLift('takeoff', 0), WING.birdShare.takeoff);
  // a slow beat (an eagle's 2 Hz): 1 ± birdPulse over it, its mean the act's
  const n = 200;
  const xs = Array.from({ length: n }, (_, i) => birdLift('flap', 2, i / (n * 2)));
  assert.ok(Math.abs(Math.max(...xs) - (1 + WING.birdPulse)) < 0.01 && Math.min(...xs) < 1 - WING.birdPulse + 0.01);
  assert.ok(Math.abs(xs.reduce((a, b) => a + b, 0) / n - 1) < 0.02, 'its mean its weight');
  // a sparrow's 14 Hz: one steady push
  assert.equal(birdLift('flap', 14, 0.37), 1);
});

test('a bird standing in on the Rig blows the stage by its species: an eagle taking off lifts dust, a small bird hardly, gliding none', () => {
  // its act by the clip it plays (rig/standIn.js): a bird's air clips only, only while it plays
  const gull = { kind: 'animal', animal: { species: 'gull' } };
  assert.equal(birdAirAct(gull, 'fly'), 'flap');
  assert.equal(birdAirAct(gull, 'takeOff'), 'takeoff');
  assert.equal(birdAirAct(gull, 'glide'), 'glide');
  assert.equal(birdAirAct(gull, 'walk'), null);
  assert.equal(birdAirAct(gull, 'fly', false), null, 'held: not flying');
  assert.equal(birdAirAct({ kind: 'animal', animal: { species: 'deer' } }, 'fly'), null);
  assert.equal(birdAirAct({ kind: 'dog', dog: {} }, 'fly'), null);
  // the eagle beating hard on the spot over dust: a wash over the dust's threshold, puffs blown out along the ground
  const eagle = rigBird(standInBird({ species: 'eagle', act: 'takeoff' }));
  assert.ok(eagle.U > WING.dust.U, `the eagle's wash at the ground ${eagle.U.toFixed(2)} m/s`);
  assert.ok(eagle.puffs.length > 0 && eagle.puffs.every((f) => f.kind === 'dust'), `dust puffed (${eagle.puffs.length})`);
  assert.ok(eagle.puffs.every((f) => f.p[0] * f.v[0] + f.p[2] * f.v[2] > 0), 'blown outward');
  // by its species: a pigeon less, a songbird less still (its tiny disc), none puffing dust
  const pigeon = rigBird(standInBird({ species: 'pigeon', act: 'flap' }));
  const song = rigBird(standInBird({ species: 'songbird', act: 'flap' }));
  assert.ok(pigeon.U > 0 && pigeon.U < eagle.U, `pigeon ${pigeon.U.toFixed(2)} < eagle ${eagle.U.toFixed(2)}`);
  assert.ok(song.U < pigeon.U, `songbird ${song.U.toFixed(2)} < pigeon ${pigeon.U.toFixed(2)}`);
  assert.equal(song.puffs.length, 0);
  // its size: an eagle at 1.5 × pushes harder
  assert.ok(rigBird(standInBird({ species: 'eagle', act: 'takeoff', size: 1.5 })).U > eagle.U);
  // gliding on the spot: flying on at its speed, all but nothing at the ground (no puffs)
  assert.equal(rigBird(standInBird({ species: 'eagle', act: 'glide' })).puffs.length, 0);
  // not flying (on the ground, held), not a bird: nothing at all
  assert.equal(rigBird(standInBird({ species: 'eagle', act: null })).src, 0);
  assert.equal(rigBird(standInBird({ species: 'deer', act: 'flap' })).src, 0);
  // only with air and weight: none in space, none in the air (no ground), none weightless
  assert.equal(rigBird(standInBird(), { environment: 'space', gravity: 0 }).src, 0);
  assert.equal(rigBird(standInBird(), { environment: 'air', gravity: 9.81 }).src, 0);
  assert.equal(rigBird(standInBird(), { environment: 'land', gravity: 0 }).src, 0);
  // the sea: spray off it under the eagle low over it
  assert.ok(rigBird(standInBird({ species: 'eagle', act: 'takeoff', alt: 0.3 }), { environment: 'sea', gravity: 9.81, weather: 'clear' }).U > 0);
});
