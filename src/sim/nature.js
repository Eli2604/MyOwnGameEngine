import { startQuake, stepQuakes } from './quake.js';
import { startTsunami, stepTsunami } from './tsunami.js';
import { startTornado, stepTornadoes, maybeDustDevil } from './tornado.js';
import { startMeteor, startShower, setComet, stepMeteors } from './meteors.js';
import { isGroundTop } from './groundEdit.js';

/**
 * Nature's forces (PLAN3 CZ): earthquakes (sim/quake.js), tsunamis (sim/tsunami.js), tornadoes and
 * dust devils (sim/tornado.js), meteors and comets (sim/meteors.js). Their state is the world's
 * w.nature (made on the first of them), stepped every simulation step (stepNature: nothing at all
 * while none is on, but a dust devil's chance looked at every few seconds on a hot, dry, calm day).
 *
 * What starts them, the same from the Story (an edge's or a reply's action: story/runner.js), the
 * editor (⛰ Terrain → ☁ Weather → Nature's forces) and the console:
 *   natureAction(sim, { earthquake: { magnitude, epicentre, depth, duration, undersea } })
 *   natureAction(sim, { tsunami: { height, from, delay } })
 *   natureAction(sim, { tornado: { at, strength (EF 0..5), heading, life } })   ('dustDevil' too)
 *   natureAction(sim, { meteor: { at, size (m), angle } })     a strike
 *   natureAction(sim, { meteorShower: { duration, rate, strikes } })
 *   natureAction(sim, { comet: { az, alt, tail } | false })
 * Any of them `true` takes its defaults. Returns what was started.
 */
export const NATURE_KEYS = ['earthquake', 'tsunami', 'tornado', 'dustDevil', 'meteor', 'meteorShower', 'comet'];

export const natureOf = (w) => (w.nature ??= { seq: 0, quakes: [], tsunami: null, tornadoes: [], meteors: [], shower: null, comet: null, pending: [], seed: 4242, devilT: 0 });

/** The forces' own random numbers (the simulation's stream left as it was). */
export function natureRand(w) {
  const N = natureOf(w);
  return (N.rand ??= () => ((N.seed = (N.seed * 16807) % 2147483647) / 2147483647));
}

/** Start what an action asks for (see above). */
export function natureAction(sim, a = {}) {
  if (!sim?.world || !a) return [];
  const out = [];
  const o = (v) => (v === true ? {} : v);
  if (a.earthquake) out.push(startQuake(sim, o(a.earthquake)));
  if (a.tsunami) out.push(startTsunami(sim, o(a.tsunami)));
  if (a.tornado) out.push(startTornado(sim, o(a.tornado)));
  if (a.dustDevil) out.push(startTornado(sim, { strength: -1, ...o(a.dustDevil) }));
  if (a.meteor) out.push(startMeteor(sim, o(a.meteor)));
  if (a.meteorShower) out.push(startShower(sim, o(a.meteorShower)));
  if (a.comet !== undefined) out.push(setComet(sim.world, a.comet === false ? null : o(a.comet)));
  return out.filter(Boolean);
}

/** Is any force on now (a quake, a wave, a vortex, a meteor, a shower)? */
export function natureActive(w) {
  const N = w?.nature;
  return !!N && (N.quakes.length > 0 || !!N.tsunami || N.tornadoes.length > 0 || N.meteors.length > 0 || !!N.shower || N.pending.length > 0);
}

/** Every simulation step (sim/simulation.js). */
export function stepNature(sim, dt) {
  const w = sim.world;
  // (a dust devil on a hot, dry, still afternoon: looked at every few seconds, sim/tornado.js)
  maybeDustDevil(sim, dt);
  const N = w.nature;
  if (!N) return;
  if (N.quakes.length || N.pending.length) stepQuakes(sim, dt);
  if (N.tsunami) stepTsunami(sim, dt);
  if (N.tornadoes.length) stepTornadoes(sim, dt);
  if (N.meteors.length || N.shower) stepMeteors(sim, dt);
}

/** Puffs of dust (debris flakes, drawn by render/debris.js) at p: n of them, thrown up to `up` m/s. */
export function dustAt(w, p, tint, n = 3, up = 1) {
  if (!Array.isArray(w.debris) || w.debris.length > 2500) return;
  const R = natureRand(w);
  for (let k = 0; k < n; k++) {
    const a = R() * Math.PI * 2;
    w.debris.push({ p: [p[0], p[1] + 0.1, p[2]], v: [Math.cos(a) * up * 0.6, up * (0.5 + R()), Math.sin(a) * up * 0.6], mat: 1, temp: 15, skin: 15, fuel: 0, moist: 0, melt: 0, char: 0, flags: 0, dens: 1, owner: 0, tint: tint ? tint.slice() : [150, 130, 110], age: 0, flake: true, dust: true, silent: true });
  }
}

/** The ground's height (m) at column (cx, cz) (its top voxel's top; 0 with none). */
export const columnY = (w, cx, cz) => (w.colTop[cx + w.nx * cz] + 1) * w.h;

/**
 * A place to run to from p (m): 'open' (open ground with nothing built over or beside it: out of
 * the buildings in a quake, away from a tornado), 'high' (the highest open ground near: from a
 * tsunami), within r m. [x, y, z] or null.
 */
export function findRefuge(w, p, kind = 'open', r = 40, away = null) {
  if (!w.colTop) return null;
  const { nx, nz, h } = w;
  let best = null, bs = -Infinity;
  for (let d = 6; d <= r; d += 4)
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + d * 0.1;
      const x = p[0] + Math.cos(a) * d, z = p[2] + Math.sin(a) * d;
      const cx = Math.floor(x / h), cz = Math.floor(z / h);
      if (cx < 2 || cz < 2 || cx >= nx - 2 || cz >= nz - 2 || !isGroundTop(w, cx, cz)) continue;
      const y = columnY(w, cx, cz);
      // (nothing built round it: its neighbours 3 m off are ground no higher than a man)
      const s = Math.max(1, Math.round(3 / h));
      let clear = true;
      for (const [dx, dz] of [[s, 0], [-s, 0], [0, s], [0, -s]]) {
        const ex = cx + dx, ez = cz + dz;
        if (ex < 0 || ez < 0 || ex >= nx || ez >= nz) continue;
        if (!isGroundTop(w, ex, ez) && columnY(w, ex, ez) > y + 1.5) clear = false;
      }
      if (!clear) continue;
      let score = kind === 'high' ? y * 4 - d * 0.2 : -d;
      if (away) score += 0.5 * Math.hypot(x - away[0], z - away[2]);
      if (score > bs) {
        bs = score;
        best = [(cx + 0.5) * h, y, (cz + 0.5) * h];
      }
    }
  return best;
}
