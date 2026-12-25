// FEAT-311: the kraken's film as scene data (its scene file's `film`: shots with their cameras, beats and keys), played
// by the one director as the intro's, the office raid's and the spell hall's are, and playing as the scene played
// without it (the kraken's rising, its seizing her, her masts, her crew abandoning her, dragging her under).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { runKraken } from '../src/cinema/filmRuns.js';
import { filmKindOf, filmOf } from '../src/cinema/films.js';
import { missingHooks } from '../src/cinema/filmScript.js';
import { frigateLocalBox } from '../src/editor/focusFrame.js';
import { mulberry32, simSource } from '../src/sim/rng.js';
import KRAKEN_FILE from '../public/examples/scenes/kraken/kraken.scene.json' with { type: 'json' };

const film = KRAKEN_FILE.scene.film;
/** The marks the test compares: the kraken's and her crew's (the film's marks of the world's events). */
const KEYS = ['kraken:surfaced', 'flees', 'kraken:seized', 'kraken:mastSnapped', 'abandon', 'kraken:draggedUnder', 'kraken:submerged'];

/**
 * The scene played without its film (the simulation alone, as test/kraken.test.js plays it), seeded as the film's
 * run is (cinema/filmStage.js runFilm: its director's seed): when each thing happened.
 */
function withoutFilm() {
  const rnd = Math.random;
  const gen = mulberry32(film.director.seed);
  Math.random = gen;
  const simGen = simSource(gen);
  try {
    return played();
  } finally {
    Math.random = rnd;
    simGen.restore();
  }
}
function played() {
  const sim = createSimulation(cloneScene(SCENARIOS.kraken));
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  const w = sim.world;
  const at = {};
  let seen = 0;
  for (let k = 0; k < 600 && !at['kraken:submerged']; k++) {
    sim.step(sim.dt);
    for (; seen < w.events.length; seen++) {
      const e = w.events[seen];
      const key = e.type === 'kraken' ? `kraken:${e.kind}` : e.type === 'seaBattle' && /flees from/i.test(e.name) ? 'flees' : e.type === 'seaBattle' && /abandon ship/i.test(e.name) ? 'abandon' : null;
      if (key && at[key] == null) at[key] = w.time; // (seen after the step, as the film sees it)
    }
  }
  return at;
}

test('the kraken\'s film is its scene file\'s: its beats, their keys and their cameras, no code of its own', () => {
  assert.equal(filmKindOf(KRAKEN_FILE.scene), 'kraken');
  assert.equal(KRAKEN_FILE.start.as, 'movie');
  assert.deepEqual(missingHooks(film, {}), [], 'no hooks: every action a generic one');
  assert.deepEqual(film.beats.map((B) => B.id), ['cruise', 'rises', 'arms', 'crew', 'under']);
  for (const B of film.beats) assert.ok(B.shots?.length && B.shots.every((S) => S.cam), `${B.id}: its cameras`);
  const acts = JSON.stringify(film);
  assert.match(acts, /"cruise":90/, 'the frigate\'s course a key');
  assert.match(acts, /"hold":true/, 'the kraken held for the film');
  assert.match(acts, /"attack":"ours"/, 'the kraken rising a key');
  assert.match(acts, /Abandon ship/, 'her crew\'s order a line');
  assert.ok(filmOf(cloneScene(KRAKEN_FILE.scene))?.script?.beats?.length === 5, 'played from the data');
});

test('the kraken\'s film plays as the scene played without it: the same rising, seizing, masts, abandoning and dragging under; a camera on it all through', () => {
  const want = withoutFilm();
  for (const k of KEYS) assert.ok(want[k] != null, `without the film: ${k}`);
  const box = frigateLocalBox();
  let shots = 0, framed = 0, inHull = 0, under = 0;
  const R = runKraken({
    onStep(I) {
      const f = I.frame(0.2);
      shots++;
      if (f.pos && !f.black) framed++;
      const F = I.ours();
      // (a camera on her deck is aboard her by design; the others off her)
      if (f.pos && F && I.shotNow()?.shot.cam !== 'ship') {
        const q = F.ship.toShip(f.pos);
        if (q.every((v, k) => v > box.min[k] && v < box.max[k])) inHull++;
        if (f.pos[1] < I.w.sea.level) under++;
      }
    },
  });
  assert.ok(R.I.done, 'played to its end');
  assert.equal(R.stage.handed?.walk, false, 'its end: the place as it is, no walk');
  // (the film's times on the world's clock: it began one step into the world's)
  const t0 = R.sim.world.time - R.I.t;
  const got = Object.fromEntries(R.I.log.map((e) => [e.kind, +(e.t + t0).toFixed(2)]));
  for (const k of KEYS) assert.ok(Math.abs(got[k] - want[k]) <= 0.6, `${k}: at ${got[k]} s with the film, ${want[k].toFixed(1)} s without it`);
  // (the beats one after the other on those marks)
  const beats = R.I.log.filter((e) => e.kind.startsWith('beat:')).map((e) => e.kind.slice(5));
  assert.deepEqual(beats, ['cruise', 'rises', 'arms', 'crew', 'under']);
  assert.ok(framed / shots > 0.97, `a camera on it (${framed} of ${shots} steps)`);
  assert.equal(under, 0, 'never under the sea');
  assert.ok(inHull <= 2, `no camera off her inside her hull or rig (${inHull} steps)`);
});
