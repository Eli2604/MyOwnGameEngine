import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bulletPass, C_AIR } from '../src/audio/physics.js';
import { World } from '../src/sim/world.js';
import { Simulation } from '../src/sim/simulation.js';
import { MAT } from '../src/sim/materials.js';
import { defaultWeather } from '../src/sim/weather.js';
import { shoot, surfaceClass, BALLISTICS } from '../src/sim/wounds.js';
import { MATERIALS } from '../src/sim/materials.js';
import { explode } from '../src/sim/explosions.js';
import { SoundScape } from '../src/audio/sound.js';

test('a supersonic round cracks past you before its report arrives; a subsonic one only whizzes, close', () => {
  const from = [0, 1.5, 0];
  const end = [300, 1.5, 0];
  const me = [150, 1.5, 2];
  const r = bulletPass({ from, end, speed: 900, listener: me });
  assert.ok(r.supersonic && Math.abs(r.dmin - 2) < 1e-6);
  assert.ok(r.tCrack < r.tReport, `crack ${r.tCrack.toFixed(3)} s before the report ${r.tReport.toFixed(3)} s`);
  assert.ok(Math.abs(r.tReport - Math.hypot(150, 2) / C_AIR) < 1e-9);
  // nearer the line, louder; further, quieter (but carried far: an N-wave)
  assert.ok(bulletPass({ from, end, speed: 900, listener: [150, 1.5, 0.6] }).gain > r.gain);
  assert.ok(bulletPass({ from, end, speed: 900, listener: [150, 1.5, 20] }).gain > 0.1);
  // a pistol round (subsonic): no crack; a whizz only within a few metres
  const p = bulletPass({ from, end, speed: 340, listener: [30, 1.5, 1] });
  assert.ok(p && !p.supersonic && p.tWhizz > 0);
  assert.equal(bulletPass({ from, end, speed: 340, listener: [30, 1.5, 10] }), null);
  // behind the shooter: nothing of the round
  assert.equal(bulletPass({ from, end, speed: 900, listener: [-5, 1.5, 1] }), null);
  assert.ok(BALLISTICS.pistol.v < C_AIR && BALLISTICS.rifle.v > C_AIR);
});

/** A steel plate (x = 4) and a wooden wall (z = 6), a floor. */
function range() {
  const w = new World({ size: [8, 3, 8], h: 0.1, ambient: 15 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), MAT.concrete, { anchored: true });
  for (let z = 10; z < 50; z++) for (let y = 1; y < 25; y++) for (let x = 40; x < 42; x++) w.setVoxel(w.idx(x, y, z), MAT.steel, { anchored: true });
  for (let x = 5; x < 35; x++) for (let y = 1; y < 25; y++) for (let z = 60; z < 62; z++) w.setVoxel(w.idx(x, y, z), MAT.oak, { anchored: true });
  w.rebuildLists();
  return new Simulation(w, defaultWeather());
}

test('a shot is an event for the sound; a round into steel at a graze glances off, square on it does not', () => {
  const sim = range();
  const w = sim.world;
  const shooter = { p: [1, 0, 3], side: 'red', dead: false };
  shoot(sim, [1, 1.2, 3], [1, 0, 0], { shooter, weapon: 'mg' });
  const shot = w.events.find((e) => e.type === 'shot');
  assert.ok(shot && shot.by === 'ai' && shot.weapon === 'mg' && shot.speed === BALLISTICS.mg.v);
  const imp = w.events.find((e) => e.type === 'bulletImpact');
  assert.ok(imp && imp.surface === 'metal' && !imp.ricochet, 'square on: a hit, no ricochet');
  // grazing (about 8° to the plate): most glance off
  let ric = 0;
  for (let k = 0; k < 20; k++) {
    w.events.length = 0;
    shoot(sim, [3.6, 1.2, 1.2], [0.14, 0, 1], { shooter, weapon: 'rifle' });
    if (w.events.some((e) => e.type === 'bulletImpact' && e.ricochet)) ric++;
  }
  assert.ok(ric >= 10, `${ric} of 20 grazing rounds ricocheted`);
  assert.ok(w.events.some((e) => e.type === 'shot' && e.by === 'ricochet') || ric < 20);
});

test('holes look like what they are in: bright round a dent in steel, splintered wood; a blast leaves soot', () => {
  const sim = range();
  const w = sim.world;
  shoot(sim, [2, 1.2, 3], [0, 0, 1], { weapon: 'rifle' }); // into the oak wall
  const hole = w.decals.find((d) => d.kind === 'hole');
  assert.ok(hole?.tone && hole.tone[0] > hole.tone[2], 'a brownish hole in wood');
  assert.equal(surfaceClass(MATERIALS[MAT.oak]), 'wood');
  assert.equal(surfaceClass(MATERIALS[MAT.steel]), 'metal');
  assert.equal(surfaceClass(MATERIALS[MAT.concrete]), 'stone');
  explode(sim, [2, 0.4, 2], 4e5);
  assert.ok(w.decals.some((d) => d.kind === 'scorch'), 'scorched ground');
});

/** The Web Audio stand-in (as in soundphysics.test.js). */
function fakeAudio() {
  const param = (v = 0) => ({ value: v, setValueAtTime() {}, setTargetAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
  let made = 0;
  const node = () => {
    made++;
    return {
      connect: (n) => n, disconnect() {}, start() {}, stop() {},
      gain: param(1), frequency: param(440), Q: param(1), playbackRate: param(1), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(),
      positionX: param(), positionY: param(), positionZ: param(), set buffer(b) {}, loop: false, loopStart: 0, getChannelData: () => new Float32Array(8),
    };
  };
  class Ctx {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 4;
      this.destination = node();
      this.listener = { positionX: param(), positionY: param(), positionZ: param(), forwardX: param(), forwardY: param(), forwardZ: param(), upX: param(), upY: param(), upZ: param() };
    }
    createGain() { return node(); }
    createBiquadFilter() { return node(); }
    createOscillator() { return node(); }
    createBufferSource() { return node(); }
    createPanner() { return node(); }
    createDynamicsCompressor() { return node(); }
    createBuffer() { return node(); }
    close() {}
  }
  return { Ctx, made: () => made };
}

test('the sound plays other men\'s shots, the rounds past you, impacts and ricochets, within the voice budget (six MGs)', () => {
  const A = fakeAudio();
  globalThis.window = { AudioContext: A.Ctx };
  try {
    const s = new SoundScape();
    s.start();
    const ev = [];
    const state = { listener: { pos: [0, 1.6, 0], forward: [0, 0, -1], up: [0, 1, 0] }, effort: 0, heat: 0, airFraction: 1, events: ev, lineOfSight: () => true };
    const before = A.made();
    // one rifle shot from 80 m that passes 2 m from you
    ev.push({ type: 'shot', pos: [80, 1.5, 2], end: [-80, 1.5, 2], weapon: 'rifle', speed: 910, energy: 1750, by: 'ai' });
    s.update(state);
    const one = A.made() - before;
    assert.ok(one > 8, `a report and a crack: ${one} nodes`);
    // your own shot: no report from here (the walk-through plays it), no crack behind you
    const b2 = A.made();
    ev.push({ type: 'shot', pos: [0, 1.5, 0], end: [80, 1.5, 0], weapon: 'rifle', speed: 910, energy: 1750, by: 'player' });
    s.update(state);
    assert.ok(A.made() - b2 < 3);
    ev.push({ type: 'bulletImpact', pos: [3, 1, 0], n: [-1, 0, 0], material: 'steel', surface: 'metal', energy: 1750, speed: 910, ricochet: true });
    ev.push({ type: 'shot', pos: [3, 1, 0], end: [-10, 1.2, 1], weapon: 'rifle', speed: 540, energy: 500, by: 'ricochet' });
    ev.push({ type: 'glass', pos: [4, 1.2, 1] });
    // six machine guns, ten rounds each, in one go
    for (let g = 0; g < 6; g++) for (let k = 0; k < 10; k++) ev.push({ type: 'shot', pos: [40 + g * 5, 1.5, -20], end: [-40, 1.5, 5 + g], weapon: 'mg', speed: 850, energy: 3500, by: 'ai' });
    for (let t = 1; t < 4; t++) {
      s.ctx.currentTime = t * 0.05;
      s.update(state);
    }
    assert.ok(s.voiceEnds.length <= 28, `voice budget (${s.voiceEnds.length})`);
    s.stop();
  } finally {
    delete globalThis.window;
  }
});
