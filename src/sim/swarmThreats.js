import { playerNow } from './animals.js';
import { schoolObstacles, menInWater } from './seaLife.js';

/**
 * What scares the painted swarms (world/gen/terrain/swarmPaint.js, render/swarms.js: the reef's fish and every
 * painted school of fish or cloud of insects; FEAT-207, WP-J): one list for every kind, so any swarm
 * species scatters the same way.
 *
 *  - the things in the water a school splits round (sim/seaLife.js schoolObstacles: swimmers and
 *    waders, sharks, dolphins, whales, boats' hulls, frigates, submarines, torpedoes);
 *  - people on foot and you (insects fly up from a walker; fish from a wader);
 *  - the eye (the camera: a diver's view swimming in among them);
 *  - a loud noise of the last second (a splash, a round into the water, a shot, a blast).
 *
 * Each a sphere: a centre and a reach (m). The renderer gets the SWARM_THREATS nearest the eye as a
 * uniform array (vec4: x, y, z, reach × strength); the vertex shader pushes each fish or insect out
 * of the spheres, and as a threat goes its strength fades over THREAT_FADE seconds (ThreatMemory),
 * so they drift back to their homes, not snap. The CPU's cost is this gathering, a few times a second.
 */

/** How many threats the shader takes (its uniform array's length). */
export const SWARM_THREATS = 8;
/** Seconds a threat's scare lasts after it is gone (its strength 1 → 0). */
export const THREAT_FADE = 2;
/** Seconds a threat stays at full strength after it was last seen (the sources are gathered ~10 times a second). */
export const THREAT_GRACE = 0.25;
/** The reach (m) of each kind of threat, past its own size. */
export const THREAT_REACH = { man: 2.5, walker: 2, eye: 1.6, shark: 4, dolphin: 3, whale: 6, boat: 2.5, frigate: 5, submarine: 5, torpedo: 3, noise: 6 };

const segMid = (o) => (o.b ? [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2, (o.a[2] + o.b[2]) / 2] : o.a.slice());
const segHalf = (o) => (o.b ? Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1], o.b[2] - o.a[2]) / 2 : 0);

/**
 * The threats now: [{ key (the thing itself, or a noise), p: [x, y, z], r (m), kind }]. sim (its
 * world, ai.player), eye [x, y, z] or null (the camera, the world's frame).
 */
export function swarmThreatSources(sim, eye = null) {
  const w = sim?.world;
  const out = [];
  if (!w) return out;
  const seen = new Set();
  // (in the water: what the sea life's schools split round; the men's from the same list)
  const M = w.marine;
  if (M) {
    const men = menInWater(sim);
    for (const q of men) seen.add(q.m);
    const obs = schoolObstacles(sim, M, men);
    obs.forEach((o, k) => out.push({ key: o.key ?? `${o.kind}:${k}`, p: segMid(o), r: segHalf(o) + o.r + (THREAT_REACH[o.kind] ?? 2) + (o.reach ?? 0), kind: o.kind }));
  }
  // (people on foot, you: insects fly up; the ones in the water are in already)
  const people = [];
  for (const e of w.enemies ?? []) if (!e.dead && !e.inCar && !e.aboard && e.p) people.push(e);
  const pl = sim.ai ? playerNow(sim) : null;
  if (pl?.p) people.push(pl);
  for (const m of people) if (!seen.has(m)) out.push({ key: m, p: [m.p[0], m.p[1] + 0.9, m.p[2]], r: THREAT_REACH.walker, kind: 'walker' });
  if (eye) out.push({ key: 'eye', p: [eye[0], eye[1], eye[2]], r: THREAT_REACH.eye, kind: 'eye' });
  // (a loud noise of the last second: a splash, a round into the water, a shot, a blast; its reach by its loudness)
  const now = w.time ?? 0;
  for (const n of w.noises ?? []) {
    if (!n?.p || now - (n.time ?? -9) > 1) continue;
    const wet = n.kind === 'splash' || n.kind === 'shotWater';
    const dB = n.dB ?? 0;
    if (!wet && dB < 85) continue;
    out.push({ key: n, p: n.p.slice(), r: Math.max(THREAT_REACH.noise, Math.min(20, (dB - 70) / 3)), kind: 'noise' });
  }
  return out;
}

/**
 * The threats' memory: each one's last place and reach, its strength 1 while it is there and fading
 * over THREAT_FADE once it is gone. update(sources, time, eye) → the packed uniform (Float32Array of
 * SWARM_THREATS × 4: x, y, z, reach × strength; the nearest the eye first, zeros after).
 */
export class ThreatMemory {
  constructor(max = SWARM_THREATS) {
    this.max = max;
    this.list = new Map();
    this.packed = new Float32Array(max * 4);
  }
  update(sources, time, eye) {
    for (const s of sources) {
      const T = this.list.get(s.key);
      if (T) (T.p = s.p), (T.r = s.r), (T.seen = time), (T.kind = s.kind);
      else this.list.set(s.key, { p: s.p, r: s.r, seen: time, kind: s.kind });
    }
    const live = [];
    for (const [k, T] of this.list) {
      // (full for THREAT_GRACE after it was last seen: the sources are gathered only a few times a second)
      const st = 1 - Math.max(0, time - T.seen - THREAT_GRACE) / THREAT_FADE;
      if (!(st > 0) || time < T.seen) {
        this.list.delete(k);
        continue;
      }
      live.push({ p: T.p, r: T.r * st });
    }
    return packThreats(live, eye, this.packed, this.max);
  }
}

/**
 * Threats [{ p, r }] into a uniform array: the `max` nearest the eye (by their distance less their
 * reach), x, y, z, r each; the rest zeros (a reach of 0: none). out: Float32Array(max × 4).
 */
export function packThreats(list, eye, out = new Float32Array(SWARM_THREATS * 4), max = SWARM_THREATS) {
  out.fill(0);
  const e = eye ?? [0, 0, 0];
  const by = list.filter((t) => t.r > 0 && t.p?.every(Number.isFinite)).map((t) => [Math.hypot(t.p[0] - e[0], t.p[1] - e[1], t.p[2] - e[2]) - t.r, t]);
  by.sort((a, b) => a[0] - b[0]);
  for (let k = 0; k < Math.min(max, by.length); k++) {
    const t = by[k][1];
    out.set([t.p[0], t.p[1], t.p[2], t.r], k * 4);
  }
  return out;
}

/** Where a fish or an insect at c is pushed by the packed threats (the vertex shader's push, in JS: its tests). */
export function threatPush(packed, c, fish = true) {
  const push = [0, 0, 0];
  for (let k = 0; k < packed.length; k += 4) {
    const R = packed[k + 3];
    if (!(R > 0)) continue;
    const d = [c[0] - packed[k], (c[1] - packed[k + 1]) * (fish ? 2 : 1), c[2] - packed[k + 2]];
    const L = Math.hypot(d[0], d[1], d[2]);
    const f = 1 - L / R;
    if (!(f > 0)) continue;
    // (out along the way from it, as far as f² of its reach: 0 at its edge; drifting back as its strength fades)
    const s = R * f * f * 0.9;
    const u = L > 1e-3 ? [d[0] / L, d[1] / L, d[2] / L] : [1, 0, 0];
    push[0] += u[0] * s;
    push[1] += u[1] * s;
    push[2] += u[2] * s;
  }
  if (fish) push[1] *= 0.25;
  return push;
}
