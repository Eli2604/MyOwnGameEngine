/**
 * The office movie headless (node: test/officeMovie.test.js, the costs): a stage for
 * src/office/officeMovie.js over the office movie's two places (createSimulation of each, built the
 * first time), the one that plays stepped, what would be on the screen kept (captions, lines, the
 * hand-over). As src/intro/introStage.js is the intro's.
 *
 *   const run = runOffice({ from, until, dt, onStep })  → { I, stage, ms: { beatId: { steps, ms, max } } }
 */
import { cloneScene, zoneScene } from '../editor/sceneKeys.js';
// (its scene is its file: public/examples/scenes/officeMovie/, PLAN3 HE)
import OFFICE_FILE from '../../public/examples/scenes/officeMovie/officeMovie.scene.json' with { type: 'json' };
import { createSimulation } from '../sim/createSimulation.js';
import { OfficeDirector, seeded } from './officeMovie.js';
import { OFFICE_SCRIPT } from './officeScript.js';
import { MOTORWAY_PLACE } from './officeScene.js';
import { simSource } from '../sim/rng.js';

export function makeOfficeStage(scene = cloneScene(OFFICE_FILE.scene)) {
  const sims = {};
  const stage = {
    scene,
    place: scene.startZone ?? MOTORWAY_PLACE,
    captions: [],
    lines: [],
    handed: null,
    weatherLog: [],
    sim(name, build = true) {
      if (!sims[name] && build) {
        sims[name] = createSimulation(zoneScene(scene, name));
        sims[name].world.eye = [-5000, 0, -5000];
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

/** Play the film headless, the world stepped alongside at dt, Math.random seeded (the same film each run). */
export function runOffice({ from = null, until = null, dt = 0.2, eye = false, onStep = null, maxT = 900, stage = makeOfficeStage() } = {}) {
  // (one seeded generator for the film's Math.random and the simulation's stream: the same film each run)
  const rnd = Math.random;
  const gen = seeded(1990);
  Math.random = gen;
  const simGen = simSource(gen);
  const I = new OfficeDirector(stage, { script: OFFICE_SCRIPT });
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
      const m = (ms[b] ??= { steps: 0, ms: 0, max: 0 });
      const d = performance.now() - t0;
      m.steps++;
      m.ms += d;
      m.max = Math.max(m.max, d);
      onStep?.(I, sim);
    }
  } finally {
    Math.random = rnd;
    simGen.restore();
  }
  return { I, stage, ms };
}
