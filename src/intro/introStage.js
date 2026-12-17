/**
 * The intro movie headless (node: test/introMovie.test.js, the costs): a stage for
 * src/intro/introMovie.js that builds the places it plays in from the intro's scene
 * (createSimulation of each zone, built the first time), runs the one that plays, and keeps
 * what would be on the screen (the captions, the lines, the hand-over).
 *
 *   const run = runIntro({ until: 'pirates' | null, from: 'dock', dt: 0.2 })
 *     → { I, stage, ms: { beatId: { steps, ms } } }
 */
import { cloneScene, zoneScene } from '../editor/sceneKeys.js';
// (its scene is its file: public/examples/scenes/intro/, PLAN3 HE)
import INTRO_FILE from '../../public/examples/scenes/intro/intro.scene.json' with { type: 'json' };
import { createSimulation } from '../sim/createSimulation.js';
import { IntroDirector, seeded } from './introMovie.js';
import { INTRO_SCRIPT } from './introScript.js';
import { DOCK_PLACE } from './introScene.js';
import { simSource } from '../sim/rng.js';

export function makeNodeStage(scene = cloneScene(INTRO_FILE.scene)) {
  const sims = {};
  const stage = {
    scene,
    place: scene.startZone ?? DOCK_PLACE,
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
 * Play the movie headless, the world stepped alongside at dt (s), Math.random seeded for the run.
 * from: the beat it starts at; until: the beat it stops before (null: to the end); eye: where the
 * camera is for the sails' level of detail (true: the shot's camera; false: far off, no cloth).
 * onStep(I, sim): after each step.
 */
export function runIntro({ from = null, until = null, dt = 0.2, eye = false, onStep = null, maxT = 1200, stage = makeNodeStage() } = {}) {
  // (one seeded generator for the film's Math.random and the simulation's stream: the same film each run)
  const rnd = Math.random;
  const gen = seeded(1780);
  Math.random = gen;
  const simGen = simSource(gen);
  const I = new IntroDirector(stage, { script: INTRO_SCRIPT });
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
