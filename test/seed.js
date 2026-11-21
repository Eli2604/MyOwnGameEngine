import { seedRandom } from '../src/sim/rng.js';

/**
 * Seed Math.random for a test (src/sim/rng.js): its random draws the same every run. TEST_SEED in
 * the environment overrides the test's own seed (to try a test over many seeds).
 */
export const seed = (n) => seedRandom(Number(process.env.TEST_SEED) || n);
