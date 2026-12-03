// PLAN3 DX: one engine for the bodies (sim/bodies.js) and the sound of a scene (audio/sceneSound.js, audio/ambience.js, audio/blades.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { BODIES, resolveBodies, avoidOthers, manBody, meantClose, stepBodies } from '../src/sim/bodies.js';
import { sceneSound } from '../src/audio/sceneSound.js';
import { SoundScape } from '../src/audio/sound.js';
import { sceneAmbience, sceneKit } from '../src/audio/ambience.js';
import { bladeHit, swingWhoosh, targetOf, bladeScrape, BLADES } from '../src/audio/blades.js';
import { impactSound } from '../src/audio/physics.js';
import { periodMan, periodShout } from '../src/ai/comms.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS } from '../src/scenarios.js';

const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const minGap = (L) => {
  let g = Infinity;
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) g = Math.min(g, Math.hypot(L[i].p[0] - L[j].p[0], L[i].p[2] - L[j].p[2]) - L[i].r - L[j].r);
  return g;
};

test('no two bodies overlap after a few steps in a crowd (60 men dropped on a 4 m square)', () => {
  const R = rng(7);
  const L = [];
  for (let k = 0; k < 60; k++) L.push({ p: [10 + R() * 4, 0, 10 + R() * 4], r: 0.27, m: 80, v: [0, 0], src: { id: k } });
  assert.ok(minGap(L) < -0.3, 'they start on top of each other');
  let o = {};
  for (let s = 0; s < 40; s++) resolveBodies(L, o);
  assert.ok(minGap(L) > -0.02, `apart: the worst overlap ${minGap(L).toFixed(3)} m`);
});

test('a running man into a standing one pushes him (and is slowed); a wall keeps the pushed one in', () => {
  const runner = { p: [0, 0, 0], r: 0.27, m: 85, v: [5, 0] };
  const stander = { p: [0.6, 0, 0], r: 0.27, m: 85, v: [0, 0] };
  const L = [runner, stander];
  const dt = 1 / 60;
  const shoves = [];
  let o = { shove: (a, b, J) => shoves.push(J), now: 0 };
  for (let s = 0; s < 30; s++) {
    runner.p[0] += runner.v[0] * dt; // (he keeps running at him)
    o.now = s * dt;
    resolveBodies(L, o);
  }
  assert.ok(stander.p[0] > 1.3, `pushed along: ${stander.p[0].toFixed(2)}`);
  assert.ok(runner.p[0] < 2.5 - 0.3, 'the runner slowed by him');
  assert.ok(stander.p[0] - runner.p[0] >= 0.53, 'not through him');
  assert.equal(shoves.length, 1, 'one shove felt (not one a step)');
  assert.ok(shoves[0] > BODIES.stagger, `hard enough to stagger: J ${shoves[0].toFixed(0)}`);
  // the runner drives: the stander moves more than half of the overlap
  const a = { p: [0, 0, 0], r: 0.27, m: 80, v: [3, 0] }, b = { p: [0.4, 0, 0], r: 0.27, m: 80, v: [0, 0] };
  resolveBodies([a, b], {});
  assert.ok(b.p[0] - 0.4 > -a.p[0], 'the one driving in pushes more than he gives');
  // a wall behind the stander: the runner is stopped instead
  const c = { p: [0, 0, 0], r: 0.27, m: 80, v: [3, 0] }, d = { p: [0.4, 0, 0], r: 0.27, m: 80, v: [0, 0], free: () => false };
  resolveBodies([c, d], {});
  assert.equal(d.p[0], 0.4);
  assert.ok(c.p[0] <= -0.13, 'he takes all of it');
});

test('an anchored body (down, seated) is pushed by nobody; a meant pair (a clinch, a throw pair) is left close', () => {
  const a = { p: [0, 0, 0], r: 0.27, m: 80, v: [0, 0], anchor: true }, b = { p: [0.3, 0, 0], r: 0.27, m: 80, v: [0, 0] };
  for (let s = 0; s < 5; s++) resolveBodies([a, b], {});
  assert.equal(a.p[0], 0);
  assert.ok(b.p[0] >= 0.53);
  const x = { id: 1 }, y = { id: 2, clinchedBy: x };
  assert.ok(meantClose(x, y));
  const p = { p: [0, 0, 0], r: 0.27, m: 80, src: x }, q = { p: [0.3, 0, 0], r: 0.27, m: 80, src: y };
  resolveBodies([p, q], {});
  assert.equal(q.p[0], 0.3);
  // one above the other (a floor up): no contact
  const u = { p: [0, 0, 0], r: 0.27, m: 80 }, v = { p: [0.1, 3, 0], r: 0.27, m: 80 };
  resolveBodies([u, v], {});
  assert.equal(u.p[0], 0);
});

test('a shield and armour make a wider, heavier body', () => {
  const bare = manBody({});
  const knight = manBody({ kit: { armour: 'plate', shield: true }, kitKg: 20 });
  assert.ok(knight.r > bare.r + 0.1 && knight.m > bare.m + 20);
});

test('steering: two walking at each other pass to the same side; one standing in the way is gone round', () => {
  const a = { p: [0, 0, 0] }, b = { p: [2, 0, 0.02], v: [-1.4, 0] };
  const s = avoidOthers(a, 1, 0, 1.4, (cb) => cb(b));
  assert.ok(s && Math.abs(s[1]) > 0.1, 'bent off');
  const c = { p: [0.62, 0, 0], v: [0, 0] };
  const t = avoidOthers(a, 1, 0, 1.4, (cb) => cb(c));
  assert.ok(t && t[2] < 1, 'slower behind one standing in his way');
  assert.equal(avoidOthers(a, 1, 0, 1.4, (cb) => cb({ p: [0, 0, 3], v: [0, 0] })), null, 'nobody in the way: straight on');
});

test('the world step: men of a squad overlapping are put apart, the knocked one goes down from a sprint into his back', () => {
  const men = [];
  for (let k = 0; k < 8; k++) men.push({ p: [10 + (k % 3) * 0.1, 0, 10 + Math.floor(k / 3) * 0.1], yaw: 0, squad: 'R', unit: 'Alpha', kit: { armour: 'soft' }, health: 100 });
  const w = { enemies: men, events: [], time: 5, size: [40, 6, 30] };
  const sim = { world: w, ai: { floorAt: () => 0, blocked: () => false } };
  for (let s = 0; s < 30; s++) stepBodies(sim, 1 / 60, men.map((e) => e.p.slice()));
  const L = men.map((e) => ({ p: e.p, r: manBody(e).r }));
  assert.ok(minGap(L) > -0.03, `apart: ${minGap(L).toFixed(3)}`);
  assert.ok(w.bodyStats.n === 8 && w.bodyStats.ms >= 0);
  // a sprinter (7 m/s) into a man's back
  const victim = { p: [20, 0, 20], yaw: Math.PI / 2, health: 100 }; // (facing +x, the sprinter comes from -x... into his back from behind)
  victim.yaw = Math.PI / 2;
  const sprinter = { p: [19.5, 0, 20], yaw: Math.PI / 2, health: 100 };
  const w2 = { enemies: [victim, sprinter], events: [], time: 1, size: [40, 6, 40] };
  const prev = [victim.p.slice(), [sprinter.p[0] - 7 / 60, 0, 20]];
  stepBodies({ world: w2, ai: { floorAt: () => 0, blocked: () => false } }, 1 / 60, prev);
  assert.ok(victim.knockedUntil > w2.time, 'knocked over');
  const thud = w2.events.find((e) => e.type === 'impact' && e.kind === 'body');
  assert.ok(thud && thud.materials.includes('flesh'), 'the thud of it');
});

/* ------------------------------------------------------------------ the sound */

/** A Web Audio stand-in: the sources it starts and stops, ended on stop (as the browser does). */
function fakeAudio() {
  const param = (v = 0) => ({ value: v, setValueAtTime() {}, setTargetAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
  const st = { made: 0, started: 0, stopped: 0, closed: 0 };
  class Ctx {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 4;
      this.state = 'running';
      this.destination = this.node();
      this.listener = { positionX: param(), positionY: param(), positionZ: param(), forwardX: param(), forwardY: param(), forwardZ: param(), upX: param(), upY: param(), upZ: param() };
    }
    node() {
      st.made++;
      const ctx = this;
      const ends = [];
      return {
        context: ctx, connect: (n) => n, disconnect() {},
        start() { st.started++; },
        stop() { st.stopped++; ends.splice(0).forEach((f) => f()); },
        addEventListener(k, f) { if (k === 'ended') ends.push(f); },
        gain: param(1), frequency: param(440), Q: param(1), playbackRate: param(1), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), detune: param(),
        positionX: param(), positionY: param(), positionZ: param(), buffer: null, loop: false, type: '', getChannelData: () => new Float32Array(8),
      };
    }
    createGain() { return this.node(); }
    createBiquadFilter() { return this.node(); }
    createOscillator() { return this.node(); }
    createBufferSource() { return this.node(); }
    createConstantSource() { return this.node(); }
    createPanner() { return this.node(); }
    createDynamicsCompressor() { return this.node(); }
    createConvolver() { return this.node(); }
    createBuffer() { return this.node(); }
    suspend() { this.state = 'suspended'; }
    resume() { this.state = 'running'; }
    close() { this.state = 'closed'; st.closed++; }
  }
  return { Ctx, st };
}

test('the sounds of a scene are all stopped and let go when it is left (the SoundScape, the radio sources, the speech)', () => {
  const { Ctx } = fakeAudio();
  const spoken = [];
  const prevSS = globalThis.speechSynthesis;
  globalThis.speechSynthesis = { speaking: false, pending: false, speak(u) { spoken.push(u); this.speaking = true; }, cancel() { spoken.length = 0; this.speaking = false; } };
  globalThis.window = { AudioContext: Ctx };
  try {
    // the page's one owner: the SoundScape registers with it as it starts
    const owner = sceneSound;
    owner.leave('before');
    owner.begin('arena');
    const S = new SoundScape();
    S.start();
    assert.ok(owner.owned.has('soundscape') && owner.info().contexts.includes('soundscape'));
    for (let k = 0; k < 5; k++) {
      const pl = S.place([1, 1, 1], 1, 0.3);
      if (pl) S.noiseTo(pl.out, pl.t0, 0.2, 'bandpass', 900, 1, 0.5); // (one-shots under way)
    }
    const radio = owner.context(new Ctx(), 'radio');
    radio.createOscillator().start();
    owner.speak({ text: 'moving!' });
    assert.ok(owner.playing() >= 10, `sources playing (the loops, the one-shots, the radio): ${owner.playing()}`);
    assert.ok(globalThis.speechSynthesis.speaking);
    const L = owner.leave('scene left');
    assert.equal(owner.playing(), 0, 'nothing left playing');
    assert.ok(L.stopped >= 10 && L.disposed === 1, JSON.stringify(L));
    assert.equal(S.running, false, 'the SoundScape stopped');
    assert.equal(S.ctx, null, 'its context closed and let go');
    assert.equal(radio.state, 'running', 'the radio context kept for the next scene (silent)');
    assert.equal(globalThis.speechSynthesis.speaking, false, 'the speech cancelled');
    assert.equal(spoken.length, 0);
    // held (the page hidden): suspended, then going again
    const S2 = new SoundScape();
    S2.start();
    owner.hold('hidden');
    assert.equal(S2.ctx.state, 'suspended');
    assert.equal(owner.speak({ text: 'x' }), false, 'no speech while held');
    owner.release();
    assert.equal(S2.ctx.state, 'running');
    S2.stop();
    assert.equal(owner.owned.has('soundscape'), false, 'stopped by itself: no longer owned');
  } finally {
    delete globalThis.window;
    globalThis.speechSynthesis = prevSS;
  }
});

test('the arena: knights are men of a time before radio; no gunfire, radio or engines in its ambience; birds outdoors; no firefighter kit', () => {
  const sc = SCENARIOS.arena;
  const sim = createSimulation({ world: sc.world, objects: sc.objects, weather: sc.weather, noFire: true });
  const w = sim.world;
  const men = w.enemies.filter((e) => e.squad);
  assert.ok(men.length >= 8);
  assert.ok(men.every((e) => periodMan(e)), 'knights, samurai, kung-fu fighters: before radio (their archetype)');
  const A = sceneAmbience(w, { hour: 16, ground: 'grass', listener: [20, 0, 27] });
  assert.equal(A.guns, false, 'no gunfire without guns');
  assert.equal(A.radios, false, 'no radio without sets');
  assert.equal(A.engines, false, 'no engines without vehicles');
  assert.equal(A.birds, true, 'birds outdoors by day');
  assert.equal(sceneKit(w), 'civilian', 'no breathing set in the arena');
  // a modern squad's place keeps its radio and guns
  const B = SCENARIOS.ambushValley;
  const sim2 = createSimulation({ world: B.world, objects: B.objects, weather: B.weather, noFire: true });
  const A2 = sceneAmbience(sim2.world, { hour: 9 });
  assert.ok(A2.guns && A2.radios && !A2.period);
  assert.equal(sceneKit(sim2.world), null);
  // a fight in the arena for a while: no radio traffic, no drill calls shouted
  for (let k = 0; k < 60 * 25; k++) sim.step(1 / 60);
  const radio = w.events.filter((e) => e.type === 'radio');
  const drill = w.events.filter((e) => e.type === 'shout' && /moving|covering|frag|reload|no response/i.test(e.name ?? ''));
  assert.equal(radio.length, 0, `radio: ${radio.map((e) => e.name).slice(0, 3)}`);
  assert.equal(drill.length, 0, `drill calls: ${drill.map((e) => e.name).slice(0, 3)}`);
  assert.equal(periodShout('Moving!'), null);
  assert.equal(periodShout('Go, go, go!'), 'Forward!');
});

test('a sword clash is a metal-on-metal sound event (rings, scrapes); on armour it clangs, on flesh it thuds; the swing whooshes by its speed', () => {
  const clash = bladeHit({ blade: 'longsword', target: 'blade', other: 'katana' });
  assert.deepEqual(clash.materials, ['steel', 'steel']);
  assert.ok(clash.scrape && clash.scrape.dur > 0.03, 'the bind: a scrape');
  const S = impactSound(clash);
  const F = impactSound(bladeHit({ target: 'flesh' }));
  const P = impactSound(bladeHit({ target: 'plate' }));
  const ring = (X) => Math.max(0, ...X.partials.filter((p) => p.f > 150).map((p) => p.tau));
  assert.ok(ring(S) > 0.3, `blade on blade rings (${ring(S).toFixed(2)} s)`);
  assert.ok(ring(P) > 0.05, 'plate: a clang');
  assert.ok(F.noise.amp > S.noise.amp && F.noise.cutoff < S.noise.cutoff, 'flesh: a dull thud');
  assert.equal(targetOf({ archetype: 'knight', outfit: { id: 'knight' } }, 'thrust'), 'plate');
  assert.equal(targetOf({ archetype: 'knight' }, 'thrust'), 'plate');
  assert.equal(targetOf({ outfit: { id: 'samurai' } }, 'thrust'), 'lamellar');
  assert.equal(targetOf({}, 'cut'), 'flesh');
  assert.equal(targetOf({}, 'cut', true), 'blade');
  const slow = swingWhoosh({ blade: 'katana', speed: 6 }), fast = swingWhoosh({ blade: 'katana', speed: 18 });
  assert.ok(fast.db > slow.db + 25 && fast.f > slow.f * 2.5, 'faster: louder (v⁶) and higher (Strouhal)');
  assert.ok(BLADES.longsword.len > BLADES.katana.len && bladeScrape({ speed: 6 }).band > bladeScrape({ speed: 1 }).band);
  // in the arena: swings and the blows in the world's events (ai/soldier.js swordFight → sim/simulation.js slash)
  const sc = SCENARIOS.arena;
  const sim = createSimulation({ world: sc.world, objects: sc.objects, weather: sc.weather, noFire: true });
  const w = sim.world;
  for (let k = 0; k < 60 * 60 && !w.events.some((e) => e.type === 'impact' && e.kind === 'parry'); k++) sim.step(1 / 60);
  const swings = w.events.filter((e) => e.type === 'swing');
  const blades = w.events.filter((e) => e.type === 'impact' && (e.kind === 'slash' || e.kind === 'parry'));
  assert.ok(swings.length > 0, 'swings heard');
  assert.ok(blades.length > 0, 'blows heard');
  for (const e of blades) assert.equal(e.materials[0], 'steel');
  const clashes = blades.filter((e) => e.kind === 'parry');
  if (clashes.length) assert.ok(clashes.every((e) => e.materials[1] === 'steel' && e.scrape), 'a parry: steel on steel and the scrape');
});
