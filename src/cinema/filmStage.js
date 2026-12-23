/**
 * One headless stage for a film of places (PLAN3 HE, FEAT-205; node: the films' tests and costs): the
 * places it plays in built from its scene (createSimulation of each zone, the first time, one step so its
 * frigates and yard are made), the one that plays stepped, what would be on the screen kept (captions,
 * lines, the hand-over, the weather's changes). The intro's, the office raid's and the
 * spell hall's (a scene of one place, no zones: cinema/filmRuns.js) are this, with their scene file and
 * the director's options from it (film.director: its seed).
 *
 *   const stage = makeFilmStage(scene, { place })
 *   runFilm({ Director, script, seed, stage, from, until, only, dt, substep, build, eye, onStep, maxT })
 *     → { I, stage, ms: { beatId: { steps, ms, max } } }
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
      // (a scene of one place, no zones: its world, whatever the name)
      const k = scene.zones ? name : '';
      if (!sims[k] && build) {
        sims[k] = createSimulation(scene.zones ? zoneScene(scene, k) : scene);
        sims[k].world.eye = [-5000, 0, -5000];
        // (one step: its frigates and its shipyard made, src/vehicles/ship/frigateWorld.js, src/world/transport/sea/shipyard.js)
        sims[k].step(sims[k].dt);
      }
      return sims[k] ?? null;
    },
    sims,
    current: () => stage.place,
    activate(name) {
      stage.place = name;
      stage.sim(name);
    },
    origin: (name) => (scene.zones ? scene.zones[name].origin : [0, 0, 0]),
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
 * each run). from: the beat it starts at; until: the beat it stops before (null: to the end); only: the beats
 * it plays (it stops when the film leaves them); substep: the world stepped at its own dt within each step (the
 * spell hall's); build: the place's world made before the jump to `from`; eye: where the camera is for the
 * sails' level of detail (true: the shot's camera; false: far off, no cloth); onStep(I, sim).
 * → { I, stage, ms: { beat: { steps, ms (in all), max, each (ms a step) } } }
 */
export function runFilm({ Director, script, seed = 1, stage, from = null, until = null, only = null, dt = 0.2, substep = false, build = false, eye = false, onStep = null, maxT = 1200 }) {
  const rnd = Math.random;
  const gen = mulberry32(seed >>> 0 || 1);
  Math.random = gen;
  const simGen = simSource(gen);
  const I = new Director(stage, { script });
  if (build) stage.sim(stage.current());
  const ms = {};
  try {
    if (from) I.jump(from);
    while (!I.done && I.t < maxT) {
      if (only && I.bi >= 0 && !only.includes(I.beat.id)) break;
      const b = I.beat?.id ?? I.beats[0].id;
      if (until && b === until) break;
      const t0 = performance.now();
      I.update(dt);
      if (only && !only.includes(I.beat?.id)) break;
      const sim = stage.sim(stage.current());
      if (eye) {
        const f = I.frame(dt);
        if (f.pos) sim.world.eye = f.pos;
      }
      if (substep) {
        for (let left = dt; left > 1e-6; ) {
          const d = Math.min(left, sim.dt);
          sim.step(d);
          left -= d;
        }
      } else sim.step(dt);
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
