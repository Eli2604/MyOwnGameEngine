import { stepGiantSpiders } from './giantSpider.js';
import { stepMonkeys } from './monkeys.js';
import { stepApes } from './apes.js';
import { simRandom } from './rng.js';
import { songRate } from './animalLife.js';

/**
 * The forests' own life (sim/simulation.js, after the animals): the giant spider
 * (sim/giantSpider.js), the monkey troops in the trees (sim/monkeys.js), the great apes on the
 * ground (sim/apes.js), and the songbirds'
 * song (the birds themselves are animals: sim/animals.js 'songbird'; here only their song: a
 * 'birdSong' event now and then from each one perched or on the ground and at ease, close enough
 * to the eye to be heard; none while the flock is frightened or in the air, a burst of alarm
 * calls when it flushes).
 *
 * Its cost, every step, in w.forestCost { last, mean, max, n } (ms): the spider's step is a fixed
 * handful of legs; the monkeys' thinking is spread over the steps and thinner far off (LOD); the
 * song is a scan of the songbirds a few times a second.
 */
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const SONG_EVERY = [4, 11]; // s between a bird's songs
const HEAR = 70; // m: no song further from the eye than this

export function stepForestLife(sim, dt) {
  const w = sim.world;
  if (!(dt > 0)) return;
  const t0 = now();
  if (!w._forestScan) {
    w._forestScan = true;
    w.songbirds = (w.animals ?? []).some((a) => a.species === 'songbird') || null;
  }
  stepGiantSpiders(sim, dt);
  stepMonkeys(sim, dt);
  stepApes(sim, dt); // the great apes: a troop behind its silverback (sim/apes.js)
  if (w.songbirds) birdsong(sim, dt);
  const ms = now() - t0;
  const C = (w.forestCost ??= { last: 0, mean: 0, max: 0, n: 0 });
  C.last = ms;
  C.n++;
  C.mean += (ms - C.mean) / Math.min(C.n, 600);
  if (C.n > 30 && ms > C.max) C.max = ms;
}

/** The songbirds' song: each at its own interval while at ease; alarm calls as a flock flushes. */
function birdsong(sim, dt) {
  const w = sim.world;
  const t = w.time ?? 0;
  if (t - (w._songT ?? -1) < 0.25 && t >= (w._songT ?? 0)) return;
  w._songT = t;
  const eye = w.eye ?? sim.ai?.player?.p ?? null;
  // (the dawn chorus: by the clock, sim/animalLife.js songRate: three times as often at dawn, none at night)
  const rate = songRate(sim);
  for (const a of w.animals) {
    if (a.species !== 'songbird' || a.dead || a.dormant) continue;
    if (eye && Math.hypot(a.p[0] - eye[0], a.p[1] - eye[1], a.p[2] - eye[2]) > HEAR) continue;
    if (a.air) {
      // (flushed: a burst of alarm calls as it goes up)
      if (!a.alarmed) {
        a.alarmed = true;
        w.events.push({ type: 'birdSong', pos: a.p.slice(), time: t, call: 'alarm', seed: a.seed ?? 0.5, coat: a.coat });
      }
      continue;
    }
    a.alarmed = false;
    if (rate < 0.03 || a.asleep) {
      a.songAt = null;
      continue;
    }
    a.songAt ??= t + (simRandom() * SONG_EVERY[1]) / rate;
    if (t < a.songAt) continue;
    a.songAt = t + (SONG_EVERY[0] + simRandom() * (SONG_EVERY[1] - SONG_EVERY[0])) / rate;
    if (a.anim === 'alert') continue; // (watching you: quiet)
    a.singing = t;
    w.events.push({ type: 'birdSong', pos: a.p.slice(), time: t, call: 'song', seed: a.seed ?? 0.5, coat: a.coat });
  }
}
