/**
 * Seeded random numbers for the whole game (PLAN3 phase BU): Math.random replaced by a small
 * seeded generator (sfc32), whose state is four numbers. A saved game keeps that state
 * (sim/snapshot.js), so a game loaded plays on as it would have; the tests seed it so that their
 * random draws are the same each run (a test that passes once passes every time).
 *
 *   seedRandom(seed)        Math.random from now on the seeded generator; → { rng, restore() }
 *   randomState()           its state ([a, b, c, d]), or null when Math.random is the browser's own
 *   setRandomState(state)   back to a state (installing the generator if it is not yet)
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

const NATIVE = Math.random;
let installed = null;

/** Math.random from now on a generator seeded with `seed`. restore() gives back the one before. */
export function seedRandom(seed = 1) {
  const prev = Math.random;
  const prevInstalled = installed;
  const rng = new SeededRandom(seed);
  installed = rng;
  Math.random = () => rng.next();
  return {
    rng,
    restore() {
      Math.random = prev;
      installed = prevInstalled;
    },
  };
}

/** The seeded generator's state, or null (Math.random is the native one). */
export function randomState() {
  return installed && Math.random !== NATIVE ? installed.state : null;
}

/** Back to a saved state (the generator installed if it is not already). */
export function setRandomState(state) {
  if (!Array.isArray(state) || state.length !== 4) return false;
  if (!installed || Math.random === NATIVE) seedRandom(1);
  installed.state = state;
  return true;
}
