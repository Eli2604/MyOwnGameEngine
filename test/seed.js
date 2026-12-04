import { seedRandom } from '../src/sim/rng.js';

/**
 * Seed a test's random numbers (src/sim/rng.js: the simulation's stream, and Math.random on a stream
 * of its own): its random draws the same every run. TEST_SEED in
 * the environment overrides the test's own seed (to try a test over many seeds).
 */
export const seed = (n) => seedRandom(Number(process.env.TEST_SEED) || n);
