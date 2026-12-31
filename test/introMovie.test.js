import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runIntro, makeIntroStage } from '../src/cinema/filmRuns.js';
import { FilmDirector as IntroDirector, seeded } from '../src/cinema/filmDirector.js';
import { INTRO_SCRIPT } from './introFrame.mjs';
import { SEA_PLACE, DOCK_PLACE, WRECK } from './introFrame.mjs';
import { SCENARIOS } from './scenes.js';
import { MODELS } from '../src/models/index.js';
import { wreckCoastAt, WRECK_COAST } from '../tools/authoring/lands/wreckCoast.js';
import { simSource } from '../src/sim/rng.js';
import { budgetScale, slowness } from './costBudget.js';

// (the machine's load before the film: the costs' budget, test/costBudget.js)
budgetScale();

const finite = (a) => Array.isArray(a) && a.every(Number.isFinite);

/** The whole film, played once headless (sim only): what happened, and whether anything went NaN. */
let RUN = null;
function film() {
  if (RUN) return RUN;
  const bad = [];
  const frames = { n: 0, bad: 0, black: 0 };
  const R = runIntro({
    onStep(I, sim) {
      const F = I.ours();
      const b = F?.ship.body;
      if (b && ![b.X, b.Y, b.Z, b.yaw, b.roll, b.pitch, b.vx, b.vz].every(Number.isFinite)) bad.push(`ours at ${I.t.toFixed(1)}`);
      const P = I.pirates();
      if (P && !P.wreck && !finite([P.ship.body.X, P.ship.body.Z, P.ship.body.roll])) bad.push(`pirates at ${I.t.toFixed(1)}`);
      for (const c of I.cast.values()) if (!finite(c.e.p) || !Number.isFinite(c.e.yaw)) bad.push(`${c.id} at ${I.t.toFixed(1)}`);
      // (the camera each step: where it is and what it looks at, or black between shots)
      const f = I.frame(0.2);
      frames.n++;
      if (f.pos && !(finite(f.pos) && finite(f.target))) frames.bad++;
      if (!f.pos) frames.black++;
    },
  });
  return (RUN = { ...R, bad, frames });
}
const at = (R, kind) => R.I.log.find((e) => e.kind === kind);

test('the intro is a scenario: the Fantasy world with Wreck Point, the frigate place without its cruiser', () => {
  const sc = SCENARIOS.intro;
  assert.ok(sc.intro && sc.zones[SEA_PLACE] && sc.zones[DOCK_PLACE]);
  assert.equal(sc.startZone, DOCK_PLACE);
  assert.ok(!sc.zones[DOCK_PLACE].objects.some((o) => o.type === 'frigate' && o.params?.nation === 'britain'), 'no British cruiser');
  assert.ok(sc.zones[SEA_PLACE].objects.some((o) => o.type === 'frigate' && o.params?.nation === 'pirates'), 'a pirate waiting off stage');
  assert.ok(MODELS.wreckCoast, 'the coast is a model');
  // the reef stands up to just under the sea where she is aimed, deep water outside it
  const p = Object.fromEntries(Object.entries(WRECK_COAST).map(([k, s]) => [k, s.value]));
  const g = wreckCoastAt(p, p.reefX, p.reefZ);
  assert.ok(g.top > p.seaLevel - 4 && g.kind === 'rock', 'rock under her keel at the reef');
  assert.ok(wreckCoastAt(p, p.reefX, p.reefZ + 30).top < p.seaLevel - 6, 'deep water outside');
  assert.ok(finite(WRECK.beach) && finite(WRECK.strike));
});

test('the film runs from the docks to the hand-over without an exception or a NaN', () => {
  const R = film();
  assert.ok(R.I.done, `done (at ${R.I.t.toFixed(0)} s)`);
  assert.deepEqual(R.bad, []);
  assert.equal(R.frames.bad, 0, 'every camera finite');
  assert.ok(R.frames.black < R.frames.n * 0.25, `mostly a picture (${R.frames.black} of ${R.frames.n} black)`);
  assert.ok(R.I.t > 240 && R.I.t < 480, `${R.I.t.toFixed(0)} s long`);
  for (const B of INTRO_SCRIPT.beats) assert.ok(at(R, `beat:${B.id}`), `beat ${B.id} played`);
});

test('each beat’s key event happens, in order', () => {
  const R = film();
  const order = [
    'dialogue', // the captain asked, in the dialogue box
    'agreed',
    'passengersAboard', // up the brow
    'underWay', // she sails
    'stormPeak', // the gale at its height
    'pirateSighted',
    'engaged', // to quarters
    'broadside',
    'grapnels', // she grapples to board
    'kraken:surfaced',
    'fled', // our captain runs before it
    'kraken:seized', // its arms round the pirate
    'kraken:draggedUnder', // and down she goes
    'aground', // our ship on the reef
    'morning',
    'control', // the game begins
  ];
  let last = -1;
  for (const k of order) {
    const e = at(R, k);
    assert.ok(e, `${k} happened`);
    assert.ok(e.t >= last, `${k} after the one before (${e.t} s)`);
    last = e.t;
  }
  // the lines said: the player's question and the captain's yes
  const lines = R.I.log.filter((e) => e.kind === 'line');
  assert.ok(lines.length >= 7 && lines.some((L) => L.who === 'captain') && lines.some((L) => L.who === 'you'));
  // the kraken took the pirate, not us; we fled; she is on the reef
  assert.equal(R.I.kraken.target?.ship ?? R.I.kraken.target?.F ?? R.I.pirates(), R.I.pirates());
  const F = R.I.ours();
  assert.ok(F.aground, 'aground');
  const b = F.ship.body;
  assert.ok(Math.hypot(b.X - WRECK.strike[0], b.Z - WRECK.strike[1]) < 60, 'on the reef she was aimed at');
  assert.ok(R.stage.handed && R.stage.handed.place === SEA_PLACE && finite(R.stage.handed.p) && Number.isFinite(R.stage.handed.yaw), 'you walk from the beach');
  assert.ok(Math.hypot(R.stage.handed.p[0] - WRECK.beach[0], R.stage.handed.p[2] - WRECK.beach[2]) < 6, 'where you woke');
  assert.ok(!R.I.cast.has('player'), 'his figure gone: you are him');
  assert.equal(R.stage.current(), SEA_PLACE);
  assert.ok(!R.stage.sims[SEA_PLACE].thermoHold, 'the place runs in full again');
});

test('the costs per beat (node, 0.2 s steps, the camera far off: no cloth)', () => {
  const R = film();
  const out = {};
  // (a beat's cost: the mean of its steps but the slowest tenth, a collection or the machine paging out a
  // step at a time, once 119 ms a step for the pirates' beat; a beat dearer all through still counts whole)
  const trimmed = (a) => {
    const s = [...a].sort((x, y) => x - y).slice(0, Math.max(1, Math.ceil(a.length * 0.9)));
    return s.reduce((p, q) => p + q, 0) / s.length;
  };
  for (const [b, m] of Object.entries(R.ms)) out[b] = +(m.each?.length ? trimmed(m.each) : m.ms / m.steps).toFixed(1);
  // (40 ms on the laptop idle: 9-14 there. The film is the file's longest run, so the machine's load is measured
  // both before it and after it, the slower one taken: test/costBudget.js. On an idle machine the scale is 1 and
  // a beat three times dearer still fails.)
  const scale = Math.max(budgetScale(), slowness());
  console.log('ms a step by beat', out, `(budget ${(40 * scale).toFixed(0)} ms: the machine ${scale.toFixed(2)}× its idle)`);
  for (const b of ['night', 'pirates', 'kraken']) assert.ok(out[b] < 40 * scale, `${b}: ${out[b]} ms a step (budget ${(40 * scale).toFixed(0)})`);
});

test('the skip lands at the start of the game: the morning on the beach, control handed over', () => {
  const stage = makeIntroStage();
  const I = new IntroDirector(stage, { script: INTRO_SCRIPT });
  I.update(0.2);
  stage.sim(stage.current()).step(0.2);
  I.skip();
  assert.ok(I.done && I.saw('skipped') && I.saw('control'));
  assert.equal(stage.current(), SEA_PLACE);
  assert.ok(stage.handed && finite(stage.handed.p));
  assert.equal(stage.sim(SEA_PLACE).weather.rain, 0, 'the morning’s weather');
  // the world runs on from there: she strikes the reef where the skip put her
  const sim = stage.sim(SEA_PLACE);
  for (let k = 0; k < 30; k++) sim.step(0.2);
  assert.ok(I.ours().aground, 'the wreck on the rocks');
});

test('a mast over the side is drawn gone: a stump, its spars, yards, sails and rigging hidden, no more draw calls; stepped again, back', async () => {
  const { FrigateDrawing } = await import('../src/render/frigate.js');
  const d = new FrigateDrawing({ p: [0, 0, 0], params: {} }, null);
  const calls = d.drawCalls();
  const shown = () => Object.values(d.lines).filter((l) => !l.gone).length;
  const all = shown();
  d.setMastLost('fore');
  d.setMastLost('main');
  assert.equal(d.drawCalls(), calls, 'merged again: the same draw calls');
  assert.ok(shown() < all * 0.75, `${all - shown()} of ${all} lines gone with the masts`);
  assert.ok(['foreTopsail', 'mainCourse', 'jib'].every((id) => d.sails[id]?.hidden), 'their sails (and the headsails) gone');
  let bad = 0;
  d.group.traverse((o) => {
    if (o.isMesh) for (const v of o.geometry.attributes.position.array) if (!Number.isFinite(v)) return void bad++;
  });
  assert.equal(bad, 0, 'finite');
  d.setMastLost('main', false);
  d.setMastLost('fore', false);
  assert.equal(shown(), all, 'stepped again: all its rigging back');
  assert.equal(d.drawCalls(), calls);
});

test("a jump back to the kraken's beat after the wreck has played lands in it, the world as the beat wants it", () => {
  const rnd = Math.random;
  const gen = seeded(1780);
  Math.random = gen;
  const simGen = simSource(gen); // (the simulation's stream from the same generator: the film as before, sim/rng.js)
  try {
    const stage = makeIntroStage();
    const I = new IntroDirector(stage, { script: INTRO_SCRIPT });
    // (as fire.intro.jump: the beat set up, then `at` s of it played, the world stepped alongside)
    const jump = (id, at) => {
      I.jump(id);
      for (let t = 0; t < at && !I.done; t += 0.2) {
        I.update(0.2);
        stage.sim(stage.current()).step(0.2);
      }
    };
    jump('kraken', 20);
    jump('wreck', 40);
    assert.ok(I.ours().aground || I.saw('wrecked'), 'on the rocks');
    jump('kraken', 41);
    assert.equal(I.beat.id, 'kraken', `in the kraken's beat, not ${I.beat.id}`);
    const F = I.ours(), P = I.pirates();
    assert.ok(!F.aground && !F.wreck && !F.damage?.sunk, 'our ship off the rocks, afloat');
    assert.ok(!F.ship.mastLost?.fore && !F.ship.mastLost?.main, 'her masts stepped again');
    assert.ok(!P.wreck && !P.damage?.sunk, 'the pirate raised');
    assert.equal(stage.sim(SEA_PLACE).world.krakens.length, 1, 'one kraken: the one this beat raised');
    assert.ok(I.saw('kraken:seized'), 'it has her');
  } finally {
    Math.random = rnd;
    simGen.restore();
  }
});
