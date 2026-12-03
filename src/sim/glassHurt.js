import { hitAt } from './anatomy.js';
import { wound } from './wounds.js';
import { impact } from './impact.js';
import { emitSound } from '../ai/perception.js';
import { knows } from '../ai/skills.js';
import { sculptOf } from '../ai/archetypes.js';
import { MATERIALS } from './materials.js';
import { cutFree } from './acts.js';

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
 *   shardStab(sim, e, h)            his shard as a knife: a cut, a snap, his own hand cut bare (SHARD_BLADE)
 *   stepShardBlade(sim, dt)         a man with a shard and no knife fights with it, wraps its grip, saws his bonds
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
  stepShardBlade(sim, dt);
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
    // (or one with no knife who can fight with one, or a man tied up: to saw through his bonds)
    if (e === PLAYER.e || e.mirror === 'shard' || e.dead || !(knows(e, 'mirrorPeek') && !e.mirror) && !(e.noKnife && knows(e, 'knife')) && !e.bound) continue;
    e.mirrorLookT = (e.mirrorLookT ?? 0) - dt;
    if (e.mirrorLookT > 0) continue;
    e.mirrorLookT = 1;
    const q = pickShard(w, e.p, 1.2);
    if (q) {
      if (e.mirror) e.mirrorKit = e.mirror;
      e.mirror = 'shard';
      e.mirrorShard = { size: q.size, colour: q.colour ?? null };
      w.events.push({ type: 'pickShard', pos: q.p.slice(), time: w.time, name: e.unit ?? '' });
    }
  }
}

/* ------------------------------------------------------------------ a shard as a knife */

/**
 * A shard held as a blade (the user's addition to DM): short (SHARD_BLADE.reach, not a knife's
 * 1.6 m lunge), brittle (it snaps on a bone, a plate or a helmet: then it is gone), and its back
 * edge cuts the hand that grips it bare (gloves, or a rag wound round it: e.shardWrapped).
 * Knife fighting (ai/skills.js `knife`) is what he uses it with (ai/soldier.js knifeFight).
 * It also saws through a rope or bonds, slowly (SHARD_BLADE.bonds s).
 */
export const SHARD_BLADE = { reach: 0.9, dmg: 14, bonds: 9, wrapT: 4, snap: { armour: 0.8, trunk: 0.3, limb: 0.15 }, selfCut: 0.35 };

/** e's shard is a blade he can use: he holds one (a float shard or a stained piece). */
export const holdsShard = (e) => e?.mirror === 'shard' && !!e.mirrorShard;

/** The shard in e's hand is gone (snapped). */
function snapShard(w, e) {
  const S = e.mirrorShard;
  e.mirror = e.mirrorKit ?? null;
  e.mirrorShard = null;
  e.shardWrapped = false;
  if (e.blade === 'shard') {
    e.blade = null;
    if (e.shardForKnife) e.noKnife = true;
  }
  w.events.push({ type: 'shardSnap', pos: [e.p[0], e.p[1] + 1.1, e.p[2]], time: w.time, size: S?.size ?? 0.05 });
}

/**
 * e stabs or slashes h with his shard: where it meets him (the zone: the neck or the belly as a
 * knife, more often an arm), the cut by its edge, a snap on a bone or a plate; his own hand cut if
 * he grips it bare. Returns { hit, snapped, selfCut, zone }.
 */
export function shardStab(sim, e, h, o = {}) {
  const w = sim.world;
  const rand = o.rand ?? (() => sim.rand());
  const out = { hit: false, snapped: false, selfCut: false, zone: null };
  if (!holdsShard(e) || !h || h.dead) return out;
  // (you, with yours: walk/walk.js shardStrike)
  if (e === sim.ai?.player) PLAYER.e = e;
  const S = e.mirrorShard;
  const r = rand();
  const zone = r < 0.25 ? 'head' : r < 0.6 ? 'torso' : r < 0.85 ? 'armL' : 'armR';
  out.zone = zone;
  const p = [h.p[0], h.p[1] + (zone === 'head' ? 1.55 : zone === 'torso' ? 1.15 : 1.25), h.p[2]];
  const d = [h.p[0] - e.p[0], 0, h.p[2] - e.p[2]], l = Math.hypot(d[0], d[2]) || 1;
  const dir = [d[0] / l, -0.1, d[2] / l];
  // (an edge the size of the shard: a hand's breadth cuts deep, a sliver scratches)
  const dmgK = Math.min(1.2, 0.4 + 6 * (S.size ?? 0.06)) * (o.skill ?? 1);
  w.events.push({ type: 'impact', pos: p.slice(), materials: ['glass', 'flesh'], energy: 10, mass: 0.05, speed: 4, radius: 0.002, size: 0.1, sizeA: 0.03, time: w.time, kind: 'stab' });
  if (h === sim.ai?.player) {
    (w.playerHits ??= []).push({ zone: zone === 'head' ? 'head' : zone === 'torso' ? 'torso' : 'legs', time: w.time, from: [e.p[0], e.p[1] + 1.3, e.p[2]], weapon: 'shard', dmgK });
    out.hit = true;
  } else {
    const res = wound(sim, h, zone, 'shard', p, dir, { dmgK, underArmour: zone === 'head' && rand() < 0.5 });
    out.hit = !res?.stopped;
    if (out.hit) sim.ai?.damage?.(h, SHARD_BLADE.dmg * dmgK);
    if (res?.stopped && rand() < SHARD_BLADE.snap.armour) out.snapped = true;
  }
  // brittle: on a bone (the skull, the ribs; an arm's bones less often), or a plate
  if (!out.snapped && rand() < (zone === 'armL' || zone === 'armR' ? SHARD_BLADE.snap.limb : SHARD_BLADE.snap.trunk) * (S.size < 0.08 ? 0.7 : 1)) out.snapped = true;
  // the edge in his own palm: bare-handed, it cuts him (gloves, a rag round it: not)
  if (!e.shardWrapped && glassGuard(e, 'hands') < GUARD.gloves && rand() < SHARD_BLADE.selfCut * (out.snapped ? 2 : 1)) {
    out.selfCut = !!cut(sim, e, 'hands', 1.5 + 4 * (S.size ?? 0.06), e.p, [0, -1, 0]);
  }
  if (out.snapped) snapShard(w, e);
  return out;
}

/** The shard as a knife, a rag wound round it, the bonds sawn through: each step, for the men who hold one. */
export function stepShardBlade(sim, dt) {
  const w = sim.world;
  for (const e of w.enemies ?? []) {
    if (e.dead || !holdsShard(e)) continue;
    // no knife of his own: the shard is his blade (he fights with it as with a knife, if he has learnt to)
    if (e.noKnife && knows(e, 'knife')) {
      e.noKnife = false;
      e.shardForKnife = true;
      e.blade = 'shard';
    } else if (e.shardForKnife) e.blade = 'shard';
    // a moment with no one at him: he winds a strip of cloth round its grip
    if (!e.shardWrapped && glassGuard(e, 'hands') < GUARD.gloves) {
      const busy = e.knifeTarget || (e.lastHitT != null && w.time - e.lastHitT < 3) || e.weapon === 'knife';
      e.wrapT = busy ? 0 : (e.wrapT ?? 0) + dt;
      if (e.wrapT >= SHARD_BLADE.wrapT) {
        e.shardWrapped = true;
        w.events.push({ type: 'shardWrapped', pos: e.p.slice(), time: w.time, name: e.unit ?? '' });
      }
    }
    // tied up with it in his hands: he saws through the rope
    if (e.bound) {
      e.boundCut = (e.boundCut ?? 0) + dt / SHARD_BLADE.bonds;
      if (e.boundCut >= 1) {
        e.boundCut = 0;
        cutFree(sim, e);
      }
    }
  }
}
