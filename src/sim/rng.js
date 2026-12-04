/**
 * Random numbers (PLAN3 phases BU and DZ; audit #4). Three kinds, kept apart so that what the
 * renderer and the audio draw never changes what the simulation does:
 *
 * - **The simulation's stream**: `simRandom()` in place of `Math.random()` everywhere in sim/, ai/
 *   and ship/ (the simulation's own `sim.rand()` and physics' `world.rng` are seeded too). A seeded
 *   sfc32 whose state is four numbers; a saved game keeps it (sim/snapshot.js), so a game loaded
 *   plays on as it would have, and a test or a replay does not depend on the frame rate or the
 *   quality tier.
 * - **`Math.random`**: the browser's own, for the renderer, the audio and the UI (sparks, grain,
 *   voices: never saved, never replayed). Tests seed it as well (test/seed.js), on a stream of its
 *   own.
 * - **Seeded generators for placement** (a model's rocks, a wall's pattern, a crew's faces): one
 *   function per family below, so that each copy that was written out in a module is now one line
 *   here, giving exactly the numbers it gave before (`mulberry32`, `parkMiller`, `lcg`,
 *   `xorshift32`, `lcgOn`), and `hash01` for a stateless number from integers.
 *
 *   simRandom()                 a number in [0, 1) from the simulation's stream
 *   seedSim(seed)               the simulation's stream started again from a seed
 *   simSource(fn) → restore()   the simulation's stream drawn from fn for a while (a headless film)
 *   seedRandom(seed)            for tests and headless runs: the simulation's stream seeded with
 *                               seed and Math.random replaced by a seeded generator of its own;
 *                               → { rng, restore() }
 *   randomState()               the simulation stream's state ([a, b, c, d]; null while simSource)
 *   setRandomState(state)       back to a saved state
 */
export class SeededRandom {
  constructor(seed = 1) {
    this.seed(seed);
  }

  seed(seed) {
    // (the seed spread over the four words by splitmix32, then a few draws to mix them)
    let s = seed >>> 0;
    const mix = () => {
      s = (s + 0x9e3779b9) | 0;
      let z = s;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
      return (z ^ (z >>> 16)) >>> 0;
    };
    this.s = [mix(), mix(), mix(), mix()];
    for (let k = 0; k < 12; k++) this.next();
  }

  /** A number in [0, 1) (sfc32). */
  next() {
    const S = this.s;
    let a = S[0] | 0, b = S[1] | 0, c = S[2] | 0, d = S[3] | 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    S[0] = a >>> 0;
    S[1] = b >>> 0;
    S[2] = c >>> 0;
    S[3] = d >>> 0;
    return (t >>> 0) / 4294967296;
  }

  get state() {
    return this.s.slice();
  }

  set state(v) {
    this.s = v.map((x) => x >>> 0);
  }
}

/* ---------------------------------------------------------------- the simulation's stream */

const SIM = new SeededRandom((Math.random() * 2 ** 32) >>> 0);
let source = null; // (a function standing in for SIM: simSource)

/** A number in [0, 1) from the simulation's stream. */
export function simRandom() {
  return source ? source() : SIM.next();
}

/** The simulation's stream started again from `seed`. */
export function seedSim(seed = 1) {
  source = null;
  SIM.seed(seed);
}

/** The simulation's stream drawn from fn (a seeded generator of a headless film) until restore(). */
export function simSource(fn) {
  const prev = source;
  source = fn;
  return { restore: () => (source = prev) };
}

/** The simulation stream's state, or null while it is drawn from a simSource. */
export function randomState() {
  return source ? null : SIM.state;
}

/** Back to a saved state. */
export function setRandomState(state) {
  if (!Array.isArray(state) || state.length !== 4) return false;
  source = null;
  SIM.state = state;
  return true;
}

/* ---------------------------------------------------------------- tests and headless runs */

let installed = null;

/**
 * The simulation's stream seeded with `seed` (the numbers it gave before DZ, when it was Math.random)
 * and Math.random replaced by a generator of its own (seeded from seed too). restore() gives back
 * the Math.random and the simulation state of before.
 */
export function seedRandom(seed = 1) {
  const prev = Math.random;
  const prevInstalled = installed;
  const prevSim = SIM.state, prevSource = source;
  seedSim(seed);
  const rng = new SeededRandom((seed ^ 0x5bd1e995) >>> 0);
  installed = rng;
  Math.random = () => rng.next();
  return {
    rng,
    restore() {
      Math.random = prev;
      installed = prevInstalled;
      SIM.state = prevSim;
      source = prevSource;
    },
  };
}

/* ---------------------------------------------------------------- seeded generators */

/** mulberry32 from a 32-bit state (callers pass `seed >>> 0 || 1`, or their own spread of it). */
export function mulberry32(a) {
  a >>>= 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One mulberry32 step on a state kept in o[key] (a saved state: climbGym's G.seed). */
export function mulberryOn(o, key = 'seed') {
  const s = (o[key] + 0x6d2b79f5) >>> 0;
  o[key] = s;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Park–Miller (16807) from `floor(seed * 9973)`; `open`: (s - 1) / (M - 1) in [0, 1) (the usual), else
 * s / M (models/vegetation.js's).
 */
export function parkMiller(seed, open = true) {
  const M = 2147483647;
  let s = Math.floor(seed * 9973) % M || 1;
  return open ? () => ((s = (s * 16807) % M) - 1) / (M - 1) : () => (s = (s * 16807) % M) / M;
}

/** The 1664525 / 1013904223 LCG from a 32-bit state (callers pass their spread of the seed). */
export function lcg(s) {
  s >>>= 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** xorshift32 from a state (0 taken as 1). */
export function xorshift32(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** One step of the 1103515245 LCG on a state kept in M.seed (ground marks and contacts: saved with them). */
export function lcgOn(M) {
  M.seed = (M.seed * 1103515245 + 12345) & 0x7fffffff;
  return M.seed / 0x7fffffff;
}

/** A number in [0, 1) from integers, no state (placement: the same thing at the same place). */
export function hash01(a, b = 0, c = 0) {
  let n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
