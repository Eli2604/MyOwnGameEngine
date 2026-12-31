import RULES from '../files/rules/gravityZones.json' with { type: 'json' };
import { gravityAt, G0 } from './gravity.js';
import { MATERIALS, MAT } from './materials.js';
import { simRandom } from './rng.js';

/**
 * What moves in a gravity zone moves as a modelled thing, not as voxels (FEAT-261, WP-GRAV; its numbers:
 * files/rules/gravityZones.json). Each step while the world has a zone:
 *
 *  - loose things (world.loose: a crate, a drum; drawn from their library files by render/loose.js) where the
 *    pull is not the plain one are made rigid bodies of their shape (physics/simPhysics.js knockLoose), so the
 *    zone's pull moves them (sim/gravity.js installGravity): weightless they lift off and drift, tumbling slowly;
 *    on the moon they settle slowly and bounce high; sideways they slide and land against the side.
 *  - voxels knocked loose there (world.debris: a grenade's crater, a shattered rim) and small debris chunks
 *    flying there (world.rigidChunks) are rigid hull fragments (launchFragment: drawn as lumps of their
 *    material, render/debris.js), not cubes drifting and landing back in the grid as voxels.
 *  - a fountain's basin (library/models/waterJet.json) keeps its water's surface across the pull: J.tilt [dy/dx, dy/dz],
 *    eased towards basinSlope (render/waterSurface.js basinsOf draws its round sheet tilted so).
 *
 * All of it needs the rigid bodies (sim.rigid: on in the app; scene.rigidBodies in a test); the basin's tilt not.
 *
 *   stepZoneModelled(sim, dt)
 *   basinSlope(g, R, out)       the slope of a still surface across the pull g
 */
export { RULES as GRAVITY_RULES };

const G = [0, 0, 0];
const offPlain = (g) => Math.hypot(g[0] - G0[0], g[1] - G0[1], g[2] - G0[2]);

/** The slope [dy/dx, dy/dz] of a still water surface across the pull g (none weightless; at most R.maxSlope). */
export function basinSlope(g, R, out = [0, 0]) {
  if (Math.hypot(g[0], g[1], g[2]) < R.weightless) {
    out[0] = out[1] = 0;
    return out;
  }
  const down = Math.max(-g[1], R.minDown);
  let sx = g[0] / down, sz = g[2] / down;
  const l = Math.hypot(sx, sz);
  if (l > R.maxSlope) (sx *= R.maxSlope / l), (sz *= R.maxSlope / l);
  out[0] = sx;
  out[1] = sz;
  return out;
}

const S = [0, 0];
function stepBasins(w, dt) {
  const B = RULES.basin;
  const k = 1 - Math.exp(-dt / B.ease);
  for (const J of w.waterJets ?? []) {
    if (!J.basin) continue;
    gravityAt(w, J.basin.c, G);
    basinSlope(G, B, S);
    const t = (J.tilt ??= [0, 0]);
    t[0] += (S[0] - t[0]) * k;
    t[1] += (S[1] - t[1]) * k;
  }
}

function freeLoose(w, R) {
  const L = RULES.loose;
  for (const o of w.loose ?? []) {
    if (o.held || o.gone || o.rigid || !o.p) continue;
    gravityAt(w, o.p, G);
    if (offPlain(G) < L.freeAt) continue;
    const g = Math.hypot(G[0], G[1], G[2]);
    // (weightless: it lifts off as it was resting, a little drift and a slow tumble)
    const float = g < RULES.basin.weightless;
    const v = float ? [(simRandom() - 0.5) * L.drift, L.drift, (simRandom() - 0.5) * L.drift] : [0, 0, 0];
    const av = [(simRandom() - 0.5) * 2 * L.spin, (simRandom() - 0.5) * 2 * L.spin, (simRandom() - 0.5) * 2 * L.spin];
    R.knockLoose(o, v, av);
    o.zoneFreed = true;
  }
}

const solidMat = (m) => m && m !== MAT.water && !(MATERIALS[m]?.fluidity >= 0.95);

function debrisToFragments(w, R) {
  if (!w.debris?.length) return;
  const h = w.h;
  const keep = [];
  for (const d of w.debris) {
    if (d.clod || d.flake || d.meshPiece || !solidMat(d.mat) || offPlain(gravityAt(w, d.p, G)) < RULES.loose.freeAt) {
      keep.push(d);
      continue;
    }
    const M = MATERIALS[d.mat];
    R.launchFragment({ p: d.p, v: d.v, size: h * 0.5, material: M.name, mass: Math.max(1e-3, M.density * (d.dens ?? 1) * h ** 3), temp: d.temp, life: RULES.fragments.life, name: 'zone debris' });
  }
  if (keep.length !== w.debris.length) w.debris = keep;
}

function chunksToFragments(w, R) {
  const h = w.h;
  for (const c of [...(w.rigidChunks ?? [])]) {
    if (c.n > RULES.fragments.chunkVoxels || offPlain(gravityAt(w, c.body.pos, G)) < RULES.loose.freeAt) continue;
    const B = c.B, L = B.local;
    const pts = [];
    const count = new Map();
    for (let v = 0; v < B.n; v++) {
      const m = B.s.mat[v];
      if (!m) continue;
      count.set(m, (count.get(m) ?? 0) + 1);
      for (const [a, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
        const q = [L[3 * v], L[3 * v + 1], L[3 * v + 2]];
        q[a] += (s * h) / 2;
        pts.push(q);
      }
    }
    if (pts.length < 6) continue;
    let mat = 0, most = 0;
    for (const [m, n] of count) if (n > most) (most = n), (mat = m);
    const ip = c.body.interpolated(1);
    R.removeChunk(c);
    R.launchFragment({ p: ip.position, v: c.body.vel.slice(), points: pts, quaternion: ip.quaternion, av: c.body.angVel.slice(), material: MATERIALS[mat].name, mass: c.body.mass, life: RULES.fragments.life, name: 'zone chunk' });
  }
}

export function stepZoneModelled(sim, dt) {
  const w = sim.world;
  if (!w.gravityZones?.length) return;
  stepBasins(w, dt);
  const R = sim.rigid;
  if (!R) return;
  freeLoose(w, R);
  debrisToFragments(w, R);
  chunksToFragments(w, R);
}
