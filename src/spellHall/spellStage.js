/**
 * The spell hall's film headless (node: test/spellHall.test.js): a stage over the hall's one place
 * (as src/office/officeStage.js is the office's), the world stepped alongside the film, what would
 * be on the screen kept (captions, the hand-over).
 *
 *   const run = runSpellHall({ from, only, dt, onStep })  → { I, stage, sim }
 *     from: a beat id to jump to; only: stop when the film leaves the beats listed
 */
import { cloneScene } from '../editor/sceneKeys.js';
// (its scene is its file: public/examples/scenes/spellHall/, PLAN3 HE)
import SPELL_FILE from '../../public/examples/scenes/spellHall/spellHall.scene.json' with { type: 'json' };
import { createSimulation } from '../sim/createSimulation.js';
import { seeded } from '../office/officeMovie.js';
import { SpellDirector } from './spellDirector.js';
import { spellScript } from './spellFilm.js';
import { simSource } from '../sim/rng.js';

export function makeSpellStage(scene = cloneScene(SPELL_FILE.scene)) {
  let sim = null;
  const stage = {
    scene,
    captions: [],
    handed: null,
    weatherLog: [],
    sim() {
      if (!sim) {
        sim = createSimulation(scene);
        sim.world.eye = [-5000, 0, -5000];
        sim.step(sim.dt);
      }
      return sim;
    },
    current: () => null,
    activate() {},
    origin: () => [0, 0, 0],
    weather(patch) {
      Object.assign(stage.sim().weather, patch);
      stage.weatherLog.push(patch);
    },
    caption: (t) => stage.captions.push(t),
    line: () => {},
    handOver: (h) => (stage.handed = h),
  };
  return stage;
}

/** Play the film headless, the world stepped at dt, Math.random seeded. */
export function runSpellHall({ from = null, only = null, dt = 0.2, onStep = null, maxT = 1200, stage = makeSpellStage(), script = spellScript(stage.scene.film ?? null) } = {}) {
  const rnd = Math.random;
  const gen = seeded(2412);
  Math.random = gen;
  const simGen = simSource(gen); // (the simulation's stream from the same generator: the film as before, sim/rng.js)
  const I = new SpellDirector(stage, { script });
  const sim = stage.sim();
  try {
    if (from) I.jump(from);
    while (!I.done && I.t < maxT) {
      if (only && I.bi >= 0 && !only.includes(I.beat.id)) break;
      I.update(dt);
      if (only && !only.includes(I.beat?.id)) break;
      for (let left = dt; left > 1e-6; ) {
        const d = Math.min(left, sim.dt);
        sim.step(d);
        left -= d;
      }
      onStep?.(I, sim);
    }
  } finally {
    Math.random = rnd;
    simGen.restore();
  }
  return { I, stage, sim };
}
