// The office raid's faults from the browser check (src/office/, src/sim/occupants.js, src/sim/suvParts.js,
// src/sim/exhaust.js, src/ai/squad.js, src/sim/surveil.js, src/render/worldSurface.js): a car put
// somewhere is no crash; nothing piles up in a held place's air; the radio says where the threat is
// only when it is news; the cables run square to the walls; a finish drawn over what a wall is made
// of; the windows' openings clear through their walls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crashWatch, TELEPORT } from '../src/sim/occupants.js';
import { stepWreck } from '../src/sim/suvParts.js';
import { stepExhaust } from '../src/sim/exhaust.js';
import { SquadAI as Squad, THREAT_NEWS } from '../src/ai/squad.js';
import { cableRoute, cutCable } from '../src/sim/surveil.js';
import { makeOfficeStage } from '../src/cinema/filmRuns.js';
import { FilmDirector as OfficeDirector, seeded } from '../src/cinema/filmDirector.js';
import { OFFICE_SCRIPT } from './officeFrame.mjs';
import { MATERIALS } from '../src/sim/materials.js';
import { finishLayers } from '../src/render/worldSurface.js';
import { PBR } from '../src/render/pbr.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { diskScene } from '../src/editor/sceneKeys.js';
import { simSource } from '../src/sim/rng.js';

/** A stand-in car for the crash watch: its place and speed set by hand each step. */
const car = (x = 0) => ({ x, z: 0, y: 0, yaw: 0, u: 0, vx: 0, vz: 0 });
const world = () => ({ time: 0, events: [] });

test('a car put somewhere else (a film’s jump back along the road) is no crash; a real stop into a wall still is', () => {
  assert.ok(TELEPORT.slack > 0 && TELEPORT.m > 0);
  const w = world();
  const sim = { world: w };
  const dt = 1 / 60;
  // driving at 21 m/s, then put back 300 m behind and set going at 21 again (the motorway beat's enter)
  const c = car();
  c.u = c.vx = 21;
  for (let k = 0; k < 60; k++) {
    w.time += dt;
    c.x += 21 * dt;
    crashWatch(sim, c, dt);
  }
  c.x -= 300;
  for (let k = 0; k < 60; k++) {
    w.time += dt;
    c.x += 21 * dt;
    crashWatch(sim, c, dt);
  }
  assert.equal(w.events.filter((e) => e.type === 'crash').length, 0, 'no crash from the jump');
  assert.ok(!c.wreck, 'not wrecked');
  // a stalled frame (a place loading): the step 0.25 s long, the car moved only its physics' 0.05 s
  for (const [step, moved] of [[0.25, 0.05], [1 / 60, 1 / 60], [1 / 60, 1 / 60], [0.3, 0.05], [1 / 60, 1 / 60]]) {
    w.time += step;
    c.x += 21 * moved;
    crashWatch(sim, c, step);
  }
  for (let k = 0; k < 30; k++) {
    w.time += dt;
    c.x += 21 * dt;
    crashWatch(sim, c, dt);
  }
  assert.equal(w.events.filter((e) => e.type === 'crash').length, 0, 'no crash from a stalled frame');
  // the same car into a wall: 21 to 0 in two frames
  for (const v of [8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) {
    w.time += dt;
    c.u = c.vx = v;
    c.x += v * dt;
    crashWatch(sim, c, dt);
  }
  const crash = w.events.find((e) => e.type === 'crash');
  assert.ok(crash && crash.dv > 15, `the wall a crash (Δv ${crash?.dv?.toFixed(1)})`);
});

test('the motorway beat jumped back to after the van has driven on: it does not start crashed', () => {
  const rnd = Math.random;
  const gen = seeded(1990);
  Math.random = gen;
  const simGen = simSource(gen); // (the simulation's stream from the same generator: the film as before, sim/rng.js)
  try {
    const stage = makeOfficeStage();
    const I = new OfficeDirector(stage, { script: OFFICE_SCRIPT });
    const dt = 1 / 30;
    const run = (s) => {
      for (let t = 0; t < s; t += dt) {
        I.update(dt);
        stage.sim(stage.current()).step(dt);
      }
    };
    run(6);
    I.jump('motorway');
    run(5);
    const van = I.car('van');
    assert.ok(van, 'the van');
    const crashes = (stage.sim('motorway').world.events ?? []).filter((e) => e.type === 'crash');
    assert.equal(crashes.length, 0, `no crash (${crashes.map((e) => e.dv.toFixed(0)).join(', ')})`);
    assert.ok(!van.dead && !van.wreck?.engine && !van.windscreen, 'its engine running, its windscreen whole');
    assert.ok(Math.abs(van.u) > 15, `on its way at speed (${van.u.toFixed(1)} m/s)`);
  } finally {
    Math.random = rnd;
    simGen.restore();
  }
});

test('nothing piles up in a held place’s air: a steaming wreck and a running engine put nothing in it while it is held, and a held van still puffs', () => {
  const N = 64;
  const w = { smoke: new Float32Array(N), smokeR: new Float32Array(N), smokeG: new Float32Array(N), smokeB: new Float32Array(N), steam: new Float32Array(N), airQ: new Float32Array(N), airT: new Float32Array(N).fill(10), ah: 1, anx: 4, any: 4, anz: 4, airIdx: (x, y, z) => x + 4 * (y + 4 * z), cars: [] };
  const sim = { world: w, weather: { ambient: 8, humidity: 0.95 }, airCellAt: (x, y, z) => w.airIdx(Math.floor(x), Math.floor(y), Math.floor(z)), thermoHold: true };
  const S = { L: 2, W: 1, H: 1.5, engine: { kind: 'diesel', bsfc: 7e-8, idleFlow: 0.8 / 3600, rho: 0.84 } };
  const c = { x: 1.5, y: 0, z: 1.5, yaw: 0, spec: S, running: true, power: 30e3, rpm: 1800, wreck: { steam: 1, smoke: 1, radiator: true, engine: false } };
  w.cars.push(c);
  for (let k = 0; k < 600; k++) {
    stepWreck(sim, c, 1 / 60);
    stepExhaust(sim, 1 / 60, { rh: 0.95 }, { air: false });
  }
  const total = w.smoke.reduce((a, b) => a + b, 0) + w.steam.reduce((a, b) => a + b, 0);
  assert.equal(total, 0, 'the held air took nothing');
  assert.ok(c.exhaust?.on && c.exhaust.p, 'its exhaust drawn all the same (its puffs off the pipe)');
  // the air let go: the wreck's steam goes in
  sim.thermoHold = false;
  stepWreck(sim, c, 0.1);
  assert.ok(w.smoke.some((v) => v > 0), 'into the moving air');
});

test('the radio says the threat has moved only when it is news: not for every metre a pacing guard walks', () => {
  const said = [];
  const sq = Object.create(Squad.prototype);
  Object.assign(sq, { time: 0, members: () => [{ p: [0, 0, 30] }] });
  const news = (p) => Squad.prototype.threatNews.call(sq, p);
  assert.ok(news([0, 0, 1]), 'the first is news');
  for (let k = 1; k <= 8; k++) {
    sq.time += 1;
    if (news([0, 0, 1 + k * 0.5])) said.push(k);
  }
  assert.equal(said.length, 0, `a pacing guard: nothing new (${said})`);
  sq.time += THREAT_NEWS.s;
  assert.ok(news([0, 0, 1 + THREAT_NEWS.m + 8]), 'moved off: news again');
});

test('the cameras’ cables run square to the walls under the ceiling (as drawn), and a cut is where it was made', () => {
  const cam = { p: [0, 2.7, 0], mount: 'wall', height: 2.7 };
  const L = cableRoute(cam, { p: [5, 0.9, 3] });
  assert.equal(L.pts.length, 5);
  for (let k = 2; k < 4; k++) {
    const [a, b] = [L.pts[k - 1], L.pts[k]];
    assert.ok([0, 2].filter((i) => Math.abs(b[i] - a[i]) > 1e-9).length <= 1, 'along x or z, not across');
    assert.ok(a[1] > cam.p[1] && b[1] > cam.p[1], 'up under the ceiling');
  }
  const D = cableRoute(cam, { p: [5, 0.9, 3] }, 0.04);
  assert.ok(Math.abs(D.pts[2][2] - L.pts[2][2]) > 0.03, 'a data cable beside its power cable');
  const w = { cctvs: [{ cables: { power: L, data: null } }], cabinets: [], events: [], time: 0 };
  cutCable({ world: w }, L.pts[2], 0.2);
  assert.ok(L.cut && L.at, 'cut, and where');
});

test('surveilPost: its walls a painted finish over their concrete; its office’s cables all there', () => {
  const sim = createSimulation(diskScene('surveilPost'));
  const w = sim.world;
  assert.ok(w.finish && w.finishNames.includes('plaster'), 'a finish on the office’s walls');
  const L = finishLayers(w);
  assert.equal(L[w.finishNames.indexOf('plaster')], PBR.plaster);
  let walls = 0;
  for (let i = 0; i < w.N; i++) if (w.finish[i] && MATERIALS[w.mat[i]].name === 'concrete') walls++;
  assert.ok(walls > 500, `its walls (${walls} voxels) concrete, drawn as plaster`);
  sim.step(0.1);
  const cams = w.cctvs ?? [];
  assert.ok(cams.length >= 5 && cams.every((c) => c.cables?.power && c.cables?.data), 'each camera cabled to its cabinet and its recorder');
});

test('the office building’s windows: their openings clear through the wall (no voxel of it left behind the glass)', () => {
  const stage = makeOfficeStage();
  const w = stage.sim('office').world;
  let bad = 0;
  for (const W of w.windows) {
    for (let s = -0.3; s <= 0.3; s += 0.05) {
      const i = w.voxelAt(W.origin[0] + W.out[0] * s, W.origin[1] + 1.0, W.origin[2] + W.out[2] * s);
      if (i >= 0 && w.mat[i] && MATERIALS[w.mat[i]].name !== 'glass') bad++;
    }
  }
  assert.ok(w.windows.length >= 30);
  assert.equal(bad, 0, 'nothing solid but its glass in any opening');
  // the lab's door: a security door; the fume hood's voxels hidden (drawn as a model)
  const d = w.doors.find((q) => q.name === 'Lab door');
  assert.equal(d?.style, 'security');
});
