/**
 * One headless stage for a film of places (PLAN3 HE, FEAT-205; node: the films' tests and costs): the
 * places it plays in built from its scene (createSimulation of each zone, the first time, one step so its
 * frigates and yard are made), the one that plays stepped, what would be on the screen kept (captions,
 * lines, the hand-over, the weather's changes). The intro's (intro/introStage.js) and the office raid's
 * (office/officeStage.js) are this, with their scene file, director and seed.
 *
 *   const stage = makeFilmStage(scene, { place })
 *   runFilm({ Director, script, seed, stage, from, until, dt, eye, onStep, maxT }) → { I, stage, ms: { beatId: { steps, ms, max } } }
 */
import { zoneScene } from '../editor/sceneKeys.js';
import { createSimulation } from '../sim/createSimulation.js';
import { simSource, mulberry32 } from '../sim/rng.js';

/** A stage over a scene's places (place: where it starts when the scene does not say). */
export function makeFilmStage(scene, { place = null } = {}) {
  const sims = {};
  const stage = {
    scene,
    place: scene.startZone ?? place,
    captions: [],
    lines: [],
    handed: null,
    weatherLog: [],
    sim(name, build = true) {
      if (!sims[name] && build) {
        sims[name] = createSimulation(zoneScene(scene, name));
        sims[name].world.eye = [-5000, 0, -5000];
        // (one step: its frigates and its shipyard made, src/ship/frigateWorld.js, src/ship/shipyard.js)
        sims[name].step(sims[name].dt);
      }
      return sims[name] ?? null;
    },
    sims,
    current: () => stage.place,
    activate(name) {
      stage.place = name;
      stage.sim(name);
    },
    origin: (name) => scene.zones[name].origin,
    weather(patch) {
      Object.assign(stage.sim(stage.place).weather, patch);
      stage.weatherLog.push({ place: stage.place, ...patch });
    },
    caption: (t) => stage.captions.push(t),
    line: (L) => stage.lines.push(L),
    handOver: (h) => (stage.handed = h),
  };
  return stage;
}

/**
 * Play a film headless, the world stepped alongside at dt (s), Math.random seeded for the run (the same film
 * each run). from: the beat it starts at; until: the beat it stops before (null: to the end); eye: where the
 * camera is for the sails' level of detail (true: the shot's camera; false: far off, no cloth); onStep(I, sim).
 * → { I, stage, ms: { beat: { steps, ms (in all), max, each (ms a step) } } }
 */
export function runFilm({ Director, script, seed = 1, stage, from = null, until = null, dt = 0.2, eye = false, onStep = null, maxT = 1200 }) {
  const rnd = Math.random;
  const gen = mulberry32(seed >>> 0 || 1);
  Math.random = gen;
  const simGen = simSource(gen);
  const I = new Director(stage, { script });
  const ms = {};
  try {
    if (from) I.jump(from);
    while (!I.done && I.t < maxT) {
      const b = I.beat?.id ?? I.beats[0].id;
      if (until && b === until) break;
      const t0 = performance.now();
      I.update(dt);
      const sim = stage.sim(stage.current());
      if (eye) {
        const f = I.frame(dt);
        if (f.pos) sim.world.eye = f.pos;
      }
      sim.step(dt);
      const m = (ms[b] ??= { steps: 0, ms: 0, max: 0, each: [] });
      const d = performance.now() - t0;
      m.steps++;
      m.ms += d;
      m.max = Math.max(m.max, d);
      m.each.push(d); // (each step's: a cost read past the machine's spikes, test/introMovie.test.js)
      onStep?.(I, sim);
    }
  } finally {
    Math.random = rnd;
    simGen.restore();
  }
  return { I, stage, ms };
}
