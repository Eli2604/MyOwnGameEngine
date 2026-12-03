import { hitAt } from './anatomy.js';
import { wound } from './wounds.js';
import { impact } from './impact.js';
import { emitSound } from '../ai/perception.js';
import { knows } from '../ai/skills.js';
import { sculptOf } from '../ai/archetypes.js';
import { MATERIALS } from './materials.js';

/**
 * Hurt by glass, and a shard as a tool (PLAN3 phase DM; the shards: sim/windows.js w.shards).
 *
 *  - **Falling glass cuts.** A shard falling through a man (his body's segments, sim/anatomy.js
 *    hitAt: the zone it is in) cuts him by its energy (½mv²) and its edge (EDGE: a float shard's
 *    long edge 1, a stained piece's 0.8, a tempered cube's blunt corners 0.15): what gets through
 *    his clothing there (GUARD, J: cloth over the body, boots, gloves, a helmet, armour plates
 *    stop it) cuts the skin; a small cut bleeds a little (e.cuts, e.bleed), a deep one is a wound
 *    (sim/wounds.js 'glass'). You: w.playerHits.
 *  - **Walking over broken glass** crunches (an impact's sound, sim/impact.js: glass on what it
 *    lies on; heard by the others, ai/perception.js emitSound: louder at a run) and grinds the
 *    shards smaller; in boots it does nothing else, barefoot it cuts the soles. **Crawling** over
 *    it cuts the hands and knees (gloves, the cloth over the knees hold some of it).
 *  - **A shard as a mirror.** A man trained to look round a corner with a mirror (ai/skills.js
 *    mirrorPeek) and without one picks up a float shard a hand across lying by him (m.mirror =
 *    'shard': ai/peek.js then holds it out at the corner); you pick one up with the action key
 *    (walk/walk.js: pickShard).
 *
 *   stepGlassHurt(sim, dt)          every step: the falling shards on the people, the lying under their feet
 *   glassGuard(e, zone)             J his clothing takes off a cut there
 *   pickShard(w, p, r)              the nearest lying shard fit for a mirror within r of p, taken off the ground
 */
export const GLASS_HURT = {
  edge: { shard: 1, piece: 0.8, cube: 0.15 },
  skin: 0.25, // J of a sharp edge's energy to open the skin
  deep: 2.5, // J through: a deep cut (a wound)
  step: 0.25, // s between the looks under each man's feet
  near: 0.22, // m round his feet (and his hands and knees crawling)
  mirror: 0.06, // m: a shard this big (and over) serves as a mirror
};
/** J his clothing takes off a cut, by what covers the zone (none: bare skin). */
export const GUARD = { cloth: 0.6, boots: 40, gloves: 3, helmet: 40, plate: 100 };

const PLAYER = { e: null }; // (you, this step: sim.ai.player)

const garmentsOf = (e) => {
  if (e._garments) return e._garments;
  const g = e.looks?.cloth?.g ?? (e.sculpt || e.kind === 'human' || e.unit ? sculptOf(e.sculpt ?? 'soldier').cloth?.g : null) ?? [];
  return (e._garments = new Set(g.map((q) => q.t)));
};

/** J his clothing takes off a cut in `zone` (head, torso, armL/R, legL/R, feet, hands). */
export function glassGuard(e, zone) {
  if (e === PLAYER.e) return zone === 'feet' ? (e.barefoot ? 0 : GUARD.boots) : zone === 'hands' ? (e.gloves === false ? 0 : GUARD.gloves) : zone === 'head' ? (e.helmet ? GUARD.helmet : 0) : GUARD.cloth;
  const G = garmentsOf(e);
  if (zone === 'feet') return e.barefoot ? 0 : G.has('boots') || G.has('shoes') || !G.size ? GUARD.boots : 0;
  if (zone === 'hands') return G.has('gloves') || e.kit?.gloves ? GUARD.gloves : 0;
  if (zone === 'head') return e.helmet && !e.helmetOff ? GUARD.helmet : 0;
  if (zone === 'torso' && (e.armour || (e.armourLevel && e.armourLevel !== 'none'))) return GUARD.plate;
  return G.size || e.unit ? GUARD.cloth : 0;
}

/** A cut of E J (its edge's share) into e at p: small, bleeding a little, or deep (a wound). Returns 'cut' | 'deep' | null. */
function cut(sim, e, zone, E, p, dir) {
  const w = sim.world;
  const left = E - glassGuard(e, zone) - GLASS_HURT.skin;
  if (left <= 0) return null;
  const zw = zone === 'feet' ? 'legL' : zone === 'hands' ? 'armR' : zone;
  if (e === PLAYER.e) {
    (w.playerHits ??= []).push({ zone: zw === 'head' ? 'head' : zw === 'torso' ? 'torso' : 'legs', time: w.time, from: p.slice(), weapon: 'glass', dmgK: Math.min(3, 0.3 + left) });
    return left > GLASS_HURT.deep ? 'deep' : 'cut';
  }
  if (left > GLASS_HURT.deep && !e.dead) {
    wound(sim, e, zw, 'glass', p, dir, { dmgK: Math.min(2, left / 4) });
    w.events.push({ type: 'glassCut', pos: p.slice(), time: w.time, deep: true, zone });
    return 'deep';
  }
  (e.cuts ??= []).push({ zone, t: w.time, E: left });
  if (e.cuts.length > 40) e.cuts.shift();
  e.bleed = (e.bleed ?? 0) + 0.05 * Math.min(2, left);
  sim.ai?.damage?.(e, 0.6 * Math.min(4, left));
  w.events.push({ type: 'glassCut', pos: p.slice(), time: w.time, zone });
  return 'cut';
}

/** The people: the agents and you ({ e, p (feet) }). */
function peopleOf(sim) {
  const out = [];
  for (const e of sim.world.enemies ?? []) if (!e.dead && e.p) out.push(e);
  const pl = sim.ai?.player;
  PLAYER.e = pl ?? null;
  if (pl?.p && !pl.dead) out.push(pl);
  return out;
}

/** The lying shards by cell (0.5 m), rebuilt when they change. */
function lyingGrid(w) {
  const v = w.windowsVersion ?? 0;
  if (w.shardGrid && w.shardGridV === v && w.shardGridN === w.shards.length) return w.shardGrid;
  const G = new Map();
  for (const q of w.shards) {
    if (!q.rest) continue;
    const k = Math.floor(q.p[0] * 2) + ',' + Math.floor(q.p[2] * 2);
    let L = G.get(k);
    if (!L) G.set(k, (L = []));
    L.push(q);
  }
  w.shardGrid = G;
  w.shardGridV = v;
  w.shardGridN = w.shards.length;
  return G;
}
function lyingNear(G, p, r) {
  const out = [];
  for (let a = Math.floor((p[0] - r) * 2); a <= Math.floor((p[0] + r) * 2); a++)
    for (let b = Math.floor((p[2] - r) * 2); b <= Math.floor((p[2] + r) * 2); b++)
      for (const q of G.get(a + ',' + b) ?? []) if (Math.hypot(q.p[0] - p[0], q.p[2] - p[2]) < r + q.size / 2 && Math.abs(q.p[1] - p[1]) < 0.25) out.push(q);
  return out;
}

/** The nearest lying shard fit for a mirror (a float shard or a stained piece, GLASS_HURT.mirror across) within r of p: taken off the ground (or null). */
export function pickShard(w, p, r = 1.2) {
  let best = null, bd = r;
  for (const q of w.shards ?? []) {
    if (!q.rest || q.kind === 'cube' || q.size < GLASS_HURT.mirror) continue;
    const d = Math.hypot(q.p[0] - p[0], q.p[2] - p[2]);
    if (d < bd && Math.abs(q.p[1] - p[1]) < 1) (bd = d), (best = q);
  }
  if (best) {
    w.shards.splice(w.shards.indexOf(best), 1);
    w.windowsVersion = (w.windowsVersion ?? 0) + 1;
  }
  return best;
}

const crawlingOf = (e) => !!(e.crawling || e.anim === 'crawl' || e.anim === 'proneAim' || e.anim === 'woundedDown' || e.pace === 'crawl');

export function stepGlassHurt(sim, dt) {
  const w = sim.world;
  if (!w.shards?.length) return;
  const people = peopleOf(sim);
  if (!people.length) return;
  const E = GLASS_HURT.edge;
  // the falling ones through whoever they fall on (once each)
  for (const q of w.shards) {
    if (q.rest || q.struck) continue;
    const v = Math.hypot(q.v[0], q.v[1], q.v[2]);
    if (v < 1) continue;
    for (const e of people) {
      if (Math.abs(q.p[0] - e.p[0]) > 0.45 || Math.abs(q.p[2] - e.p[2]) > 0.45 || q.p[1] < e.p[1] - 0.05 || q.p[1] > e.p[1] + 1.95) continue;
      let zone = null;
      if (e === PLAYER.e) zone = q.p[1] - e.p[1] > 1.55 ? 'head' : q.p[1] - e.p[1] > 0.9 ? 'torso' : q.p[1] - e.p[1] < 0.12 ? 'feet' : 'legL';
      else {
        const H = hitAt(e, q.p);
        zone = H?.seg.zone ?? null;
        if (zone && q.p[1] - e.p[1] < 0.12) zone = 'feet';
      }
      if (!zone) continue;
      q.struck = true;
      const En = 0.5 * q.mass * v * v * (E[q.kind] ?? 0.8);
      cut(sim, e, zone, En, q.p, [q.v[0] / v, q.v[1] / v, q.v[2] / v]);
      // (it glances off him and falls on, slower)
      for (let k = 0; k < 3; k++) q.v[k] *= 0.35;
      break;
    }
  }
  // under their feet: every GLASS_HURT.step s a look, by how far each has come
  const G = lyingGrid(w);
  if (!G.size) return;
  for (const e of people) {
    e.glassT = (e.glassT ?? 0) + dt;
    if (e.glassT < GLASS_HURT.step) continue;
    const moved = e.glassAt ? Math.hypot(e.p[0] - e.glassAt[0], e.p[2] - e.glassAt[2]) : 0;
    const sp = moved / e.glassT;
    e.glassT = 0;
    e.glassAt = [e.p[0], e.p[1], e.p[2]];
    if (sp < 0.15) continue;
    const under = lyingNear(G, e.p, GLASS_HURT.near + (crawlingOf(e) ? 0.35 : 0));
    if (!under.length) continue;
    const crawl = crawlingOf(e);
    // the crunch: each step on it; heard round about (louder running, and on a hard floor)
    const ix = Math.floor(e.p[0] / w.h), iy = Math.floor((e.p[1] - 0.05) / w.h), iz = Math.floor(e.p[2] / w.h);
    const floor = ix >= 0 && iz >= 0 && ix < w.nx && iz < w.nz && iy >= 0 ? MATERIALS[w.mat[w.idx(ix, iy, iz)]]?.name ?? 'concrete' : 'concrete';
    const n = Math.min(6, under.length);
    impact(sim, { pos: [e.p[0], e.p[1] + 0.01, e.p[2]], mass: 0.02 * n, velocity: [0, -0.8 - sp * 0.3, 0], materials: ['glass', floor], kind: 'shard', name: 'glass underfoot', radius: 0.02, size: 0.04, sizeA: 0.04, effects: { crush: false, damage: false, knock: false, shockwave: false } });
    emitSound(w, { pos: e.p.slice(), loudness_dB: 52 + 6 * Math.min(3, sp) + 2 * n, kind: 'footstep', who: e });
    w.events.push({ type: 'glassCrunch', pos: e.p.slice(), time: w.time, n });
    // the shards ground smaller under the weight
    for (const q of under) if (q.kind !== 'cube') q.size = Math.max(0.01, q.size * 0.85);
    // cut: the soles barefoot; crawling, the hands and the knees (the body's weight on the edge)
    const sharp = under.reduce((s, q) => Math.max(s, (E[q.kind] ?? 0.8) * Math.min(1, q.size / 0.05)), 0);
    if (crawl) {
      if (sim.rand() < 0.5 * sharp) cut(sim, e, 'hands', 4 * sharp, e.p, [0, -1, 0]);
      if (sim.rand() < 0.4 * sharp) cut(sim, e, 'legL', 3 * sharp, e.p, [0, -1, 0]);
    } else if (sim.rand() < 0.6 * sharp) cut(sim, e, 'feet', 8 * sharp * (1 + sp * 0.2), e.p, [0, -1, 0]);
  }
  // a shard to look round corners with: a man trained to who has no mirror picks one up by him
  for (const e of people) {
    if (e === PLAYER.e || e.mirror || e.dead || !knows(e, 'mirrorPeek')) continue;
    e.mirrorLookT = (e.mirrorLookT ?? 0) - dt;
    if (e.mirrorLookT > 0) continue;
    e.mirrorLookT = 1;
    const q = pickShard(w, e.p, 1.2);
    if (q) {
      e.mirror = 'shard';
      e.mirrorShard = { size: q.size, colour: q.colour ?? null };
      w.events.push({ type: 'pickShard', pos: q.p.slice(), time: w.time, name: e.unit ?? '' });
    }
  }
}
