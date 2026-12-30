/**
 * A climbable rock face (docs/plans/history/PLAN1.md 5): a signed distance field (SDF) built from a base slab of
 * rock leaning at an angle (`lean`: 0 a vertical cliff, + an overhang, - a slab) with features
 * on its face: jugs (round lips), crimps (thin edges), foot ledges, pockets (holes), slopers
 * (round bulges), cracks (slots) and a fine roughness.
 *
 * It is voxelised coarsely for the simulation (a custom shape: collision, fire, paths) and its
 * holds are found from the SDF (`extractHolds`): what a hand or foot can use, each with where it
 * is, which way it holds (its normal: the force it can give), what kind it is and how good.
 * The climber (ai/climb.js) works in the rock's own frame.
 *
 * Local frame: x across the face, y up, the face looking along +z; the foot of the face at the
 * origin. The face plane: z = y·tan(lean). N (its outward normal) = (0, -sin lean, cos lean),
 * U (up along it) = (0, cos lean, sin lean).
 *
 * Natural rock (`relief: 'natural'`, PLAN3 DP; the crag's): the face is no longer a plane but the
 * plane moved out along N by `reliefOff(S, u, v)`: an arête (one side turned back ~38°, its edge a
 * line of side-pulls, flakes and heel hooks), a dihedral (an open-book corner 0.25–0.3 m deep with
 * a crack up its back: jams, lay-backs, stemming on its walls), a roof band on the overhang
 * (underclings under it, jugs on its lip) or a bulge (slopers, pockets), a rest ledge (a shelf),
 * and a low swell of the rock; the holds placed as the rock's own (Poisson-disc spacing, not rows)
 * by where they are: on the arête, in the corner, under the roof, on the open face.
 */
import { mulberry32 } from '../sim/rng.js';
import STEEP from '../files/rules/climbSteep.json' with { type: 'json' };
/** The library object whose procedural region (gen 'climbFace') draws a climbing rock or a gym's wall (render/climbRock.js; objects/procedural.js). */
export const CLIMB_ROCK_FILE = 'nature/rocks/climb-rock';
export const ROCK_KINDS = {
  cliff: { lean: 0, label: 'Cliff (vertical)' },
  slab: { lean: -40, label: 'Slab (leaning back)' },
  overhang: { lean: 25, label: 'Overhang (leaning out)' },
  boulder: { lean: 10, label: 'Boulder (a little steep)' },
};
/** The mix of features per grade: weights of jug, crimp, ledge, pocket, sloper, crack. */
export const GRADES = {
  easy: { jug: 6, crimp: 1, ledge: 3, pocket: 1, sloper: 1, crack: 0.5 },
  medium: { jug: 3, crimp: 3, ledge: 2, pocket: 2, sloper: 2, crack: 1 },
  hard: { jug: 1, crimp: 5, ledge: 1, pocket: 3, sloper: 3, crack: 1 },
};

export default {
  label: 'Climbing rock (a face with holds)',
  params: {
    kind: { value: 'cliff', options: Object.keys(ROCK_KINDS), label: 'Kind (cliff, slab, overhang, boulder)' },
    width: { value: 4, min: 1.5, max: 12, step: 0.5, label: 'Width (m)' },
    height: { value: 6, min: 2, max: 20, step: 0.5, label: 'Height (m)' },
    lean: { value: null, min: -60, max: 50, step: 1, label: 'Lean (°; + overhangs; empty: the kind’s)' },
    grade: { value: 'medium', options: Object.keys(GRADES), label: 'Grade (the holds: easy jugs … hard crimps and slopers)' },
    depth: { value: null, min: 0.8, max: 20, step: 0.5, label: 'Depth (m: how far back its top goes; empty: from its height)' },
    spacing: { value: 0.38, min: 0.2, max: 0.8, step: 0.02, label: 'Spacing of the holds (m)' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Variation' },
    topRope: { value: 'none', options: ['none', 'top rope'], label: 'A top rope over each lane (a climber is tied in: a fall is caught, ai/topRope.js)' },
    relief: { value: 'plain', options: ['plain', 'natural'], label: 'Rock (plain: a slab with holds in rows; natural: an arête, a corner with a crack, a roof or bulge, a ledge, holds as the rock’s own)' },
    surface: { value: 'rock', options: ['rock', 'gym'], label: 'Surface (rock; gym: a painted plywood wall, resin holds set as coloured routes, PLAN3 DR)' },
    routes: { value: 3, min: 1, max: 6, step: 1, label: 'Routes set on it (gym: each its own colour and grade)' },
    volumes: { value: 0, min: 0, max: 8, step: 1, label: 'Volumes bolted on (gym: plywood pyramids and triangles)' },
    belay: { value: 'none', options: ['none', 'top rope', 'auto-belay', 'lead'], label: 'Ropes (gym: a top rope and a belayer, an auto-belay, or lead with quickdraws)' },
    topOut: { value: false, label: 'A gym’s wall climbed over its top (off: the top hold matched, then down again: lowered, or a drop to the mats)' },
  },
  build(p) {
    const spec = rockSpec(p);
    const sdf = rockSDF(spec);
    const b = rockBounds(spec);
    const gym = spec.surface === 'gym';
    return {
      // (simulated as stone voxels, a gym's wall as plywood; drawn by the library object's procedural region, render/climbRock.js)
      prims: [{ shape: 'custom', bounds: b, test: (x, y, z) => sdf(x, y, z) <= 0, material: gym ? 'wood' : 'stone', anchored: true, hidden: true, color: gym ? [0.8, 0.78, 0.74] : [0.52, 0.5, 0.47], variation: 0.08 }],
      climbRocks: [{ spec, object: CLIMB_ROCK_FILE }],
    };
  },
};

/** A small seeded random (mulberry32). */
export const rng = (seed) => mulberry32((seed * 2654435761) >>> 0);

/**
 * The face's frame for a lean (radians); with the rock's spec, its relief too: `F.off(u, v)` how far
 * the face is out from the plane there (m, along N; 0 on a plain rock).
 */
export function faceFrame(lean, S = null) {
  const F = { N: [0, -Math.sin(lean), Math.cos(lean)], U: [0, Math.cos(lean), Math.sin(lean)], t: Math.tan(lean), off: ZERO };
  if (S?.relief?.length) F.off = (u, v) => reliefOff(S, u, v);
  return F;
}
const ZERO = () => 0;
/** The point on the face at (u across, v up): v is the height y (on the plane, moved out by the relief). */
export const facePoint = (F, u, v) => {
  const o = F.off(u, v);
  return [u, v + F.N[1] * o, v * F.t + F.N[2] * o];
};

/**
 * The relief of a natural face (m out from the plane along N; − into the rock) at (u across, v up):
 *  - arete { u, s, k }: beyond u (on side s) the face turns back by k per metre (an outside corner);
 *  - corner { u, d, k, v0, v1 }: an open-book dihedral, d deep at u, its walls k per metre out;
 *  - roof { v, a, hgt, u0, u1 }: above v the face steps out by a over hgt (its underside faces down);
 *  - bulge { u, v, r, a }: a round swell; noise { a, f }: the rock's low swell.
 */
export function reliefOff(S, u, v) {
  let o = 0;
  for (const R of S.relief) {
    switch (R.type) {
      case 'arete': {
        const x = (u - R.u) * R.s;
        if (x > 0) o -= softPlus(x, 0.06) * R.k;
        break;
      }
      case 'corner': {
        const fade = R.v0 == null ? 1 : sstep(R.v0 - 0.3, R.v0 + 0.2, v) * (1 - sstep(R.v1 - 0.2, R.v1 + 0.3, v));
        o -= Math.max(0, R.d - softAbs(u - R.u, 0.05) * R.k) * fade;
        break;
      }
      case 'roof': {
        const across = sstep(R.u0 - 0.25, R.u0 + 0.05, u) * (1 - sstep(R.u1 - 0.05, R.u1 + 0.25, u));
        o += R.a * sstep(R.v, R.v + R.hgt, v) * across;
        break;
      }
      case 'bulge': {
        const d2 = ((u - R.u) ** 2 + (v - R.v) ** 2) / (R.r * R.r);
        if (d2 < 1) o += R.a * (1 - d2) ** 2;
        break;
      }
      case 'noise':
        o += R.a * noise3(u * R.f + 11.3, v * R.f + 3.7, R.seed ?? 0.5);
        break;
      case 'volume':
        o += volumeOff(R, u, v);
        break;
    }
  }
  return o;
}
/**
 * A gym's volume (a plywood pyramid bolted on the wall, PLAN3 DR): flat faces up to a point,
 * its footprint a diamond ('pyramid', `long` stretching it up the wall) or a triangle with its
 * point up ('tri'), r its size, a how far it stands out, turned by rot.
 */
export function volumeOff(R, u, v) {
  const c = Math.cos(R.rot ?? 0), s = Math.sin(R.rot ?? 0);
  const du = ((u - R.u) * c + (v - R.v) * s) / R.r, dv = (-(u - R.u) * s + (v - R.v) * c) / R.r;
  const k = R.shape === 'tri' ? Math.max(-dv * 1.6 - 0.45, dv * 0.8 + Math.abs(du) * 1.5 - 0.35) / 0.65 : Math.abs(du) + Math.abs(dv) / (R.long ?? 1);
  return k < 1 ? R.a * (1 - Math.max(0, k)) : 0;
}
const sstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const softAbs = (x, k) => Math.sqrt(x * x + k * k) - k;
const softPlus = (x, k) => (x > k ? x - k / 2 : (x * x) / (2 * k));
/** The deepest and the furthest out the relief goes (m), for the bounds and the drawn band. */
export function reliefRange(S) {
  if (!S.relief?.length) return [0, 0];
  let lo = 0, hi = 0;
  for (let u = -S.w / 2; u <= S.w / 2 + 1e-9; u += 0.1)
    for (let v = 0; v <= S.h + 1e-9; v += 0.1) {
      const o = reliefOff(S, u, v);
      lo = Math.min(lo, o);
      hi = Math.max(hi, o);
    }
  return [lo - 0.02, hi + 0.02];
}

/**
 * The rock's spec: its size, lean, depth and its features (placed on rows up the face, with a
 * random spread). Each feature: { type, u, v, size } (u across, v the height).
 */
export function rockSpec(p = {}) {
  const kind = ROCK_KINDS[p.kind] ? p.kind : 'cliff';
  const leanDeg = p.lean ?? ROCK_KINDS[kind].lean;
  const w = p.width ?? 4;
  const h = p.height ?? 6;
  const grade = GRADES[p.grade] ? p.grade : 'medium';
  const sp = p.spacing ?? 0.38;
  const R = rng(p.seed ?? 1);
  const mix = Object.entries(GRADES[grade]);
  const tot = mix.reduce((s, [, k]) => s + k, 0);
  const pick = () => {
    let r = R() * tot;
    for (const [t, k] of mix) if ((r -= k) <= 0) return t;
    return mix[0][0];
  };
  const features = p.features ? p.features.map((f) => ({ ...f })) : [];
  const gym = p.surface === 'gym';
  const natural = !gym && (p.relief === 'natural' || Array.isArray(p.relief));
  let relief = Array.isArray(p.relief) ? p.relief.map((r) => ({ ...r })) : null;
  let routes = null;
  if (gym && !p.features) {
    const G = gymRoutes({ kind, w, h, grade, lean: leanDeg, n: p.routes ?? 3, volumes: p.volumes ?? 0, rope: (p.belay ?? 'none') !== 'none', seed: p.seed ?? 1 }, R);
    relief ??= G.relief;
    features.push(...G.features);
    routes = G.routes;
  } else if (gym) routes = p.routeList ?? null;
  if (gym) {
    const S = { kind, lean: (leanDeg * Math.PI) / 180, w, h, depth: p.depth ?? 0.3, grade, seed: p.seed ?? 1, rough: 0, features, surface: 'gym', routes, belay: p.belay ?? 'none', topOut: p.topOut === true, topRope: (p.belay ?? 'none') !== 'none' || p.topRope === 'top rope' };
    if (relief?.length) S.relief = relief;
    return S;
  }
  if (natural && !p.features) {
    const N = naturalRock({ kind, w, h, grade, sp }, R);
    relief ??= N.relief;
    features.push(...N.features);
  } else if (!p.features)
    for (let v = 0.25; v < h - 0.15; v += sp * (0.8 + 0.4 * R())) {
      for (let u = -w / 2 + 0.2 + R() * sp; u < w / 2 - 0.2; u += sp * (0.9 + 0.6 * R())) {
        // (the low rows: ledges for the feet more often)
        const type = v < 0.9 && R() < 0.35 ? 'ledge' : pick();
        features.push({ type, u: +u.toFixed(3), v: +(v + (R() - 0.5) * sp * 0.4).toFixed(3), size: 0.8 + 0.4 * R() });
      }
    }
  const S = { kind, lean: (leanDeg * Math.PI) / 180, w, h, depth: p.depth ?? Math.max(0.8, h * 0.25 + Math.abs(Math.tan((leanDeg * Math.PI) / 180)) * h * 0.5), grade, seed: p.seed ?? 1, rough: p.rough ?? 0.003, features, topRope: p.topRope === 'top rope' || p.topRope === true };
  if (relief?.length) S.relief = relief;
  return S;
}

/** The colours of a gym's holds (one per route): name, the resin's colour. */
export const HOLD_COLOURS = [
  ['yellow', '#f0c018'], ['green', '#2f9e4a'], ['blue', '#1f66c8'], ['red', '#d02a2e'], ['purple', '#7440a8'],
  ['orange', '#ee7418'], ['black', '#232326'], ['white', '#e8e6e0'], ['pink', '#e2589a'], ['teal', '#1b9a9a'],
];
/** Grades by difficulty (0 easiest … 5): a boulder's (Fontainebleau) and a rope route's (French). */
export const GYM_GRADES = { boulder: ['4', '5', '6A', '6B', '6C+', '7A'], rope: ['5a', '5c', '6a', '6b+', '6c+', '7a+'] };
/** The hold mix per difficulty (jug, ledge, crimp, sloper, pocket, flake, underflake). */
const ROUTE_MIX = [
  { jug: 8, ledge: 3, flake: 1 },
  { jug: 6, ledge: 2, crimp: 1, flake: 1.5 },
  { jug: 4, ledge: 2, crimp: 2.5, sloper: 1, flake: 1.5, pocket: 0.5 },
  { jug: 2.5, ledge: 1, crimp: 3, sloper: 1.5, flake: 1.5, pocket: 1, underflake: 0.5 },
  { jug: 1.5, ledge: 1, crimp: 4, sloper: 2, pocket: 1.5, flake: 1.5, underflake: 0.7 },
  { jug: 1, crimp: 5, sloper: 2.5, pocket: 2, flake: 1.5, underflake: 1 },
];

/**
 * A gym's wall set with routes (PLAN3 DR), where a crag's rock has its own holds: n routes side
 * by side, each a line up the wall (swaying a little) of resin holds in its own colour, its grade
 * by the wall's (easy: 4–5 / 5a–5c … hard: 6C+–7A / 6c+–7a+) and its moves by its grade: holds every
 * ~0.3 m (jugs, ledges) to ~0.45 m (crimps, slopers, pockets), stepping left and right of the line;
 * on a steep wall (a cave, a roof) bigger holds for the same grade, as setters do. Foot chips of
 * its colour between them; two start holds low down (a feature's `route`: its index, `start`).
 * Volumes (plywood pyramids and triangles) bolted on where asked, the routes' holds on them too.
 * → { features, relief, routes: [{ id, u, colour, hex, grade, d }] }
 */
/** gymRoutes: a wall leaning past this (°) has its start holds this much lower (m): a sit start (ai/climb.js startHolds looks lower up a leaning face). */
export const SIT_START = { lean: 30, low: 0.3 };
/** Slopers on the walls leaning out past SLOPER.from° (src/files/rules/climbSteep.json sloper): set, found and held there. */
export const SLOPER = STEEP.sloper;
/** The share of a route mix's slopers on a wall leaning `lean`° (SLOPER.share: straight between its points, held past its ends). */
export function sloperShare(lean) {
  const T = SLOPER.share;
  if (lean <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (lean <= T[i][0]) return T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (lean - T[i - 1][0])) / (T[i][0] - T[i - 1][0]);
  return T[T.length - 1][1];
}
function gymRoutes({ kind, w, h, grade, lean = 0, n = 3, volumes = 0, rope = false, seed = 1 }, R) {
  const features = [], relief = [], routes = [];
  // (the slopers' own draw on a wall leaning past SLOPER.from°: the set's draw R untouched)
  const SR = lean > SLOPER.from ? rng(seed * SLOPER.seed + 1) : null;
  for (let k = 0; k < volumes; k++) {
    const r = 0.38 + R() * 0.35;
    relief.push({ type: 'volume', shape: R() < 0.4 ? 'tri' : 'pyramid', u: +(-w / 2 + r + R() * (w - 2 * r)).toFixed(3), v: +(0.9 + R() * Math.max(0.2, h - 1.8)).toFixed(3), r: +r.toFixed(3), a: +(0.12 + R() * 0.16).toFixed(3), rot: +((R() - 0.5) * 1.2).toFixed(3), long: +(0.8 + R() * 0.6).toFixed(3) });
  }
  const base = { easy: 0, medium: 2, hard: 3.5 }[grade] ?? 2;
  const steep = lean > 30 ? 2 : lean > 15 ? 1 : 0;
  const used = new Set();
  for (let r = 0; r < n; r++) {
    // (each route its own colour: none twice on a wall)
    let c = Math.floor(R() * HOLD_COLOURS.length);
    while (used.has(c)) c = (c + 1) % HOLD_COLOURS.length;
    used.add(c);
    const d = Math.max(0, Math.min(5, Math.round(base + (n > 1 ? (r / (n - 1) - 0.5) * 2.2 : 0) + (R() - 0.5))));
    const u0 = -w / 2 + (w * (r + 0.5)) / n;
    const room = w / n / 2 - 0.12;
    const sway = Math.min(0.2, room * 0.5), ph = R() * 6.28;
    const line = (v) => u0 + sway * Math.sin(v * 1.1 + ph);
    // (the mix's draw on a wall leaning past 15° without slopers, as WP-GYM3 set it (the accepted set kept); slopers put back
    // there below, by their own draw: SR)
    const mix = Object.entries(ROUTE_MIX[Math.max(0, d - steep)]).filter(([t]) => !(steep && t === 'sloper'));
    const pSloper = SR ? sloperShare(lean) * (SLOPER.byGrade[d] ?? 1) : 0;
    const tot = mix.reduce((s, [, k]) => s + k, 0);
    const pick = () => {
      let q = R() * tot;
      for (const [t, k] of mix) if ((q -= k) <= 0) return t;
      return mix[0][0];
    };
    // (the moves' spacing up the face, not in height: on a wall leaning past SIT_START.lean the heights closer by the lean's
    // cosine, or a move up the 45° cave was 1.4 times a vertical wall's and none reached from the sit start: FEAT-306)
    const along = lean > SIT_START.lean ? Math.cos((lean * Math.PI) / 180) : 1;
    const dv = (0.29 + 0.03 * d) * along;
    const side = Math.min(room, 0.16 + 0.03 * d);
    const put = (type, u, v, size, o = {}) => features.push({ type, u: +Math.max(-w / 2 + 0.12, Math.min(w / 2 - 0.12, u)).toFixed(3), v: +v.toFixed(3), size: +size.toFixed(3), route: r, ...o });
    // the start (marked with tape): two foot holds low either side of the route's foot, the hands on
    // two holds either side at head height; on a wall leaning past 30° (a cave, a board) lower, a sit start: from the
    // foot holds to head height up a face that steep is further than a climber's body reaches (WP-CLIMB4)
    put('ledge', u0 - 0.21, 0.3, 0.55);
    put('ledge', u0 + 0.21, 0.32, 0.55);
    // (the hold mix's difficulty: on a steep wall bigger holds for the same grade; a crimp for a sloper there)
    const dm = d - steep;
    const low = lean > SIT_START.lean ? SIT_START.low : 0;
    put(dm > 3 ? 'crimp' : 'jug', u0 - 0.24, 1.62 - low, 1, { start: true });
    put(dm > 3 ? (steep ? 'crimp' : 'sloper') : 'jug', u0 + 0.24, 1.78 - low, 0.9, { start: true });
    // the line up the wall: a hold left, a hold right, foot chips between
    let s = -1;
    for (let v = 0.8 + R() * 0.15; v < h - 0.28; v += dv * (0.85 + 0.3 * R())) {
      let type = v < 1.0 ? 'jug' : pick();
      // (slopers back on a wall leaning past SLOPER.from°: a hand hold made a sloper by the wall's share, by a draw of its own
      // so the rest of the set stays as it was; its top judged against the face's up (extractHolds) and held in a good body
      // position (ai/climb.js sloperHold): FEAT-306, the user's 379b. WP-GYM3 had taken them off: in the world's up a ball
      // that steep had no top and no hold was found, a gap in the route)
      if (SR && v >= 1.0 && SR() < pSloper) type = 'sloper';
      // (none crowding the start holds)
      if (Math.abs(v - (1.7 - low)) < 0.35 * along && Math.abs(line(v) + s * side - u0) < 0.42) {
        s = -s;
        continue;
      }
      put(type, line(v) + s * side * (0.6 + 0.4 * R()), v, (0.85 + 0.3 * R()) * (type === 'sloper' && lean > SLOPER.from ? SLOPER.size : 1));
      // (a foot chip at every move: one left out at random, as it was, left the feet 0.6–0.9 m below the next
      // and the planner at a dead end, FEAT-306; the draw kept so the rest of the set stays where it was)
      R();
      put('ledge', line(v) - s * side * 0.8, v - dv * 0.45, 0.38);
      s = -s;
    }
    // the top: a jug to match (or a ledge over a rope route's last clip)
    put('jug', line(h - 0.22), h - 0.22, 1.1, { top: true });
    routes.push({ id: r, u: +u0.toFixed(3), colour: HOLD_COLOURS[c][0], hex: HOLD_COLOURS[c][1], d, grade: GYM_GRADES[rope ? 'rope' : 'boulder'][d] });
  }
  return { features, relief, routes, kind };
}

/**
 * A natural face (PLAN3 DP: the crag's rock, where it was a slab with holds in even rows): its relief
 * (reliefOff) and its features, placed as a rock has them.
 *  - an arête on one side: the last ~0.5 m turned back; flakes (side-pulls, pinches) and crimps
 *    along its edge, the line for heel hooks and lay-backs;
 *  - a dihedral (an open book) on the other half, a crack up its back (jams, a lay-back), small
 *    edges on its two walls for the feet (stemming);
 *  - on the overhang a roof band (underclings under it, jugs on its lip), elsewhere a bulge (slopers
 *    and pockets on it); a shelf part-way up (a rest: both feet, a hand shaken out);
 *  - the rest of the face: holds by the grade's mix at Poisson-disc spacing (none closer than ~0.6 of
 *    the spacing, none in rows), more foot ledges low down.
 */
function naturalRock({ kind, w, h, grade, sp }, R) {
  const relief = [], features = [];
  const side = R() < 0.5 ? -1 : 1;
  const ua = side * (w / 2 - 0.5);
  relief.push({ type: 'arete', u: +ua.toFixed(3), s: side, k: 0.78 });
  const uc = -side * (w / 2 - 0.95 - R() * 0.3);
  relief.push({ type: 'corner', u: +uc.toFixed(3), d: kind === 'slab' ? 0.2 : 0.26, k: 0.7, v0: 0.2, v1: h - 0.35 });
  let roof = null, bulge = null;
  if (kind === 'overhang') {
    roof = { type: 'roof', v: +(h * (0.55 + R() * 0.1)).toFixed(3), a: 0.14, hgt: 0.22, u0: +(uc + 0.45 * side).toFixed(3), u1: +(ua - 0.15 * side).toFixed(3) };
    if (roof.u0 > roof.u1) [roof.u0, roof.u1] = [roof.u1, roof.u0];
    relief.push(roof);
  } else {
    bulge = { type: 'bulge', u: +((uc + ua) / 2 + (R() - 0.5) * 0.4).toFixed(3), v: +(h * (0.35 + R() * 0.3)).toFixed(3), r: 0.75, a: 0.1 };
    relief.push(bulge);
  }
  relief.push({ type: 'noise', a: 0.035, f: 1.4, seed: +R().toFixed(3) });
  const placed = [];
  const put = (f, r) => {
    features.push(f);
    placed.push({ u: f.u, v: f.v, r });
  };
  const free = (u, v, r) => placed.every((q) => (q.u - u) ** 2 + (q.v - v) ** 2 >= Math.max(r, q.r) ** 2);
  // the crack up the back of the corner (in pieces of ~0.6 m, one after another)
  for (let v = 0.55; v < h - 0.45; v += 0.62) put({ type: 'crack', u: +(uc + (R() - 0.5) * 0.03).toFixed(3), v: +v.toFixed(3), size: 1 }, 0.16);
  // a shelf part-way up, on the open face between the corner and the arête
  const vs = h * (0.42 + R() * 0.12);
  const us = (uc + ua) / 2;
  put({ type: 'shelf', u: +us.toFixed(3), v: +vs.toFixed(3), size: 0.9 + R() * 0.3 }, 0.42);
  // the grade's mix for the open face
  const mix = Object.entries(GRADES[grade]).filter(([t]) => t !== 'crack');
  const tot = mix.reduce((s, [, k]) => s + k, 0);
  const pick = () => {
    let r = R() * tot;
    for (const [t, k] of mix) if ((r -= k) <= 0) return t;
    return mix[0][0];
  };
  const hard = grade === 'hard', easy = grade === 'easy';
  const r0 = sp * (easy ? 0.68 : 0.74);
  // (dart throwing: many tries, each kept only if nothing is nearer than its spacing)
  for (let n = 0; n < Math.ceil((w * h) / (r0 * r0)) * 14; n++) {
    const u = -w / 2 + 0.16 + R() * (w - 0.32);
    const v = 0.22 + R() * (h - 0.4);
    const r = r0 * (0.85 + 0.4 * R());
    if (!free(u, v, r)) continue;
    let type;
    const onArete = Math.abs(u - ua) < 0.16;
    const inCorner = Math.abs(u - uc) < 0.42;
    if (onArete) type = R() < 0.55 ? 'flake' : R() < 0.6 ? 'crimp' : 'jug';
    else if (inCorner) {
      if (Math.abs(u - uc) < 0.1) continue; // (the crack's line)
      type = R() < 0.45 ? 'ledge' : R() < 0.5 ? 'crimp' : 'flake';
    } else if (roof && u > roof.u0 && u < roof.u1 && v > roof.v - 0.3 && v < roof.v + 0.02) type = 'underflake';
    else if (roof && u > roof.u0 && u < roof.u1 && v > roof.v + roof.hgt && v < roof.v + roof.hgt + 0.22) type = 'jug';
    else if (bulge && (u - bulge.u) ** 2 + (v - bulge.v) ** 2 < bulge.r * bulge.r) type = R() < 0.55 ? 'sloper' : 'pocket';
    else if (v < 0.9 && R() < 0.4) type = 'ledge';
    else {
      type = pick();
      // (some side-pulls and underclings on the open face too: flakes standing out of it)
      const k = R();
      if (k < (hard ? 0.16 : 0.1)) type = 'flake';
      else if (k < (hard ? 0.24 : 0.15)) type = 'underflake';
    }
    put({ type, u: +u.toFixed(3), v: +v.toFixed(3), size: +(0.8 + 0.4 * R()).toFixed(3) }, r);
  }
  return { relief, features };
}

/** The bounds of the rock (local), for the voxelizer. */
export function rockBounds(S) {
  const t = Math.tan(S.lean);
  const zs = [0, S.h * t, -S.depth, S.h * t - S.depth].map((z) => z);
  const hi = reliefRange(S)[1];
  return [
    [-S.w / 2 - 0.05, -0.05, Math.min(...zs) - 0.1],
    [S.w / 2 + 0.05, S.h + 0.05, Math.max(...zs) + 0.25 + hi],
  ];
}

const smin = (a, b, k) => {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return b + (a - b) * h - k * h * (1 - h);
};
const smax = (a, b, k) => -smin(-a, -b, k);
/** Distance to a segment-capsule (a, b, r). */
function capsule(x, y, z, a, b, r) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - r;
}
/** Distance to a box (centre c, axes X U N: unit, square), rounded by rr. */
function obox3(x, y, z, c, X, U, N, hx, hu, hn, rr = 0) {
  const dx = x - c[0], dy = y - c[1], dz = z - c[2];
  const qx = Math.abs(dx * X[0] + dy * X[1] + dz * X[2]) - hx + rr;
  const qu = Math.abs(dx * U[0] + dy * U[1] + dz * U[2]) - hu + rr;
  const qn = Math.abs(dx * N[0] + dy * N[1] + dz * N[2]) - hn + rr;
  return Math.hypot(Math.max(qx, 0), Math.max(qu, 0), Math.max(qn, 0)) + Math.min(Math.max(qx, qu, qn), 0) - rr;
}
/** A cheap smooth 3D value noise in [-1, 1]. */
function noise3(x, y, z) {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const ux = x - fx, uy = y - fy, uz = z - fz;
  const sx = ux * ux * (3 - 2 * ux), sy = uy * uy * (3 - 2 * uy), sz = uz * uz * (3 - 2 * uz);
  const hsh = (i, j, k) => {
    let n = (i * 374761393 + j * 668265263 + k * 1274126177) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) & 0xffff) / 32767.5 - 1;
  };
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hsh(fx, fy, fz), hsh(fx + 1, fy, fz), sx), l(hsh(fx, fy + 1, fz), hsh(fx + 1, fy + 1, fz), sx), sy),
    l(l(hsh(fx, fy, fz + 1), hsh(fx + 1, fy, fz + 1), sx), l(hsh(fx, fy + 1, fz + 1), hsh(fx + 1, fy + 1, fz + 1), sx), sy),
    sz,
  );
}

/** Each feature's shape: its SDF (added: 'add'; cut: 'cut') and its reach (for the buckets). */
function featureShape(f, F) {
  const s = f.size ?? 1;
  const P = facePoint(F, f.u, f.v);
  // (its own frame: on a natural face turned with the relief across it, the arête's and the corner's walls)
  const g = (F.off(f.u + 0.02, f.v) - F.off(f.u - 0.02, f.v)) / 0.04;
  const U = F.U;
  const N = g ? norm([-g, F.N[1], F.N[2]]) : F.N;
  const X = g ? [U[1] * N[2] - U[2] * N[1], U[2] * N[0] - U[0] * N[2], U[0] * N[1] - U[1] * N[0]] : [1, 0, 0];
  const at = (n, u = 0) => [P[0] + N[0] * n, P[1] + N[1] * n + U[1] * u, P[2] + N[2] * n + U[2] * u];
  switch (f.type) {
    case 'jug': {
      // a round lip across the face (radius ~3.5 cm, out ~4.5 cm), 14–24 cm long
      const r = 0.035 * s, L = 0.19 * s;
      const c = at(r * 0.3);
      const a = [c[0] - (X[0] * L) / 2, c[1] - (X[1] * L) / 2, c[2] - (X[2] * L) / 2], b = [c[0] + (X[0] * L) / 2, c[1] + (X[1] * L) / 2, c[2] + (X[2] * L) / 2];
      return { op: 'add', k: 0.012, reach: L / 2 + r + 0.05, ru: L / 2 + r + 0.02, rv: r + 0.03, d: (x, y, z) => capsule(x, y, z, a, b, r) };
    }
    case 'crimp': {
      // a thin edge: out ~1.5 cm, 1.4 cm thick, 10–15 cm long
      const L = 0.12 * s;
      const c = at(0.0, 0);
      return { op: 'add', k: 0.004, reach: L / 2 + 0.05, ru: L / 2 + 0.02, rv: 0.035, d: (x, y, z) => obox3(x, y, z, c, X, U, N, L / 2, 0.007, 0.016, 0.002) };
    }
    case 'ledge': {
      // a foot ledge: wide and flat, out ~3.5 cm
      const L = 0.32 * s;
      const c = at(0.0, -0.02);
      return { op: 'add', k: 0.006, reach: L / 2 + 0.05, ru: L / 2 + 0.02, rv: 0.06, d: (x, y, z) => obox3(x, y, z, c, X, U, N, L / 2, 0.025, 0.035, 0.004) };
    }
    case 'pocket': {
      // a hole for two or three fingers, its floor to stand the fingers on
      const r = 0.035 * s;
      const c = at(-0.012);
      return { op: 'cut', k: 0.006, reach: r + 0.05, ru: r + 0.01, rv: r + 0.02, d: (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r };
    }
    case 'sloper': {
      // a round bulge: a ball of 18 cm, its centre 11 cm into the face (out ~7 cm, no edge)
      const r = 0.18 * s;
      const c = at(-0.11 * s);
      return { op: 'add', k: 0.02, reach: r + 0.05, ru: r * 0.85, rv: r + 0.02, d: (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r };
    }
    case 'crack': {
      // a slot up the face: 2.6 cm wide, 9 cm deep, 50–70 cm long
      const L = 0.6 * s;
      const c = at(0, 0);
      return { op: 'cut', k: 0.004, reach: L / 2 + 0.05, ru: 0.03, rv: L / 2 + 0.02, d: (x, y, z) => obox3(x, y, z, c, X, U, N, 0.013, L / 2, 0.09, 0.002) };
    }
    case 'flake': {
      // a flake standing out of the face edge-on: 2.4 cm thick, 16–22 cm tall, out ~4 cm; its two
      // sides face across the face (side-pulls and gastons), both together a pinch
      const L = 0.19 * s;
      const c = at(0.012, 0);
      return { op: 'add', k: 0.006, reach: L / 2 + 0.06, ru: 0.06, rv: L / 2 + 0.02, d: (x, y, z) => obox3(x, y, z, c, X, U, N, 0.012, L / 2, 0.04, 0.003) };
    }
    case 'underflake': {
      // a flake lying across the face, its sharp edge facing down (an undercling), its top
      // rounded into the face: out ~4.5 cm, 16–22 cm long
      // (a wedge: a box cut by a plane slanting up into the face from its lower outer edge, so its
      // top is no edge to pull down on)
      const L = 0.19 * s;
      const c = at(0.01, 0.01);
      const e = at(0.045, -0.02);
      const m = norm([N[0] * 0.92, U[1] * 0.4 + N[1] * 0.92, U[2] * 0.4 + N[2] * 0.92]);
      return { op: 'add', k: 0.008, reach: L / 2 + 0.06, ru: L / 2 + 0.02, rv: 0.07, d: (x, y, z) => Math.max(obox3(x, y, z, c, X, U, N, L / 2, 0.035, 0.035, 0.004), (x - e[0]) * m[0] + (y - e[1]) * m[1] + (z - e[2]) * m[2]) };
    }
    case 'shelf': {
      // a rest ledge: 0.8–1.2 m wide, 9 cm deep, flat on top
      const L = 0.9 * s;
      const c = at(0.03, -0.04);
      return { op: 'add', k: 0.012, reach: L / 2 + 0.08, ru: L / 2 + 0.02, rv: 0.08, d: (x, y, z) => obox3(x, y, z, c, X, U, N, L / 2, 0.04, 0.075, 0.006) };
    }
    default:
      return null;
  }
}

/**
 * The rock's SDF (local; negative inside). Features in buckets of 0.5 m on the face, so each
 * call looks only at those near.
 */
export function rockSDF(S) {
  const F = faceFrame(S.lean, S);
  const cl = Math.cos(S.lean);
  const shapes = S.features.map((f) => ({ f, ...featureShape(f, F) })).filter((s) => s.d);
  const B = 0.5;
  const buckets = new Map();
  for (const s of shapes) {
    const r = s.reach;
    for (let i = Math.floor((s.f.u - r) / B); i <= Math.floor((s.f.u + r) / B); i++)
      for (let j = Math.floor((s.f.v - r) / B); j <= Math.floor((s.f.v + r) / B); j++) {
        const k = i * 4096 + j;
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(s);
      }
  }
  const rough = S.rough ?? 0.003;
  const sdf = (x, y, z) => {
    // the slab: in front of the face (+), behind its back, its sides, the ground, the top
    const plane = (z - y * F.t) * cl;
    const face = plane - F.off(x, y);
    let d = Math.max(face, -plane - S.depth, Math.abs(x) - S.w / 2, -y, y - S.h);
    if (rough) d += rough * noise3(x * 9, y * 9, z * 9);
    // (the features: on the face only)
    if (face > 0.3 || face < -0.25) return d;
    const list = buckets.get(Math.floor(x / B) * 4096 + Math.floor(y / B));
    if (!list) return d;
    for (const s of list) {
      const e = s.d(x, y, z);
      d = s.op === 'add' ? smin(d, e, s.k) : smax(d, -e, s.k);
    }
    return d;
  };
  sdf.frame = F;
  sdf.spec = S;
  return sdf;
}

/** The gradient (outward normal) of the SDF at p. */
export function sdfNormal(sdf, x, y, z, e = 0.0015) {
  const nx = sdf(x + e, y, z) - sdf(x - e, y, z);
  const ny = sdf(x, y + e, z) - sdf(x, y - e, z);
  const nz = sdf(x, y, z + e) - sdf(x, y, z - e);
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

/** March a ray (o, unit d) to the surface; null if it misses within maxT. */
export function march(sdf, o, d, maxT = 0.6) {
  let t = 0;
  for (let i = 0; i < 96 && t < maxT; i++) {
    const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    const s = sdf(p[0], p[1], p[2]);
    if (s < 0.0004) return p;
    t += Math.max(s * 0.8, 0.0006);
  }
  return null;
}

/** How a hand grips each kind: friction μ, the most one hand can hold (× body weight, a regular climber), the pump rate. */
export const HOLD_KIND = {
  jug: { mu: 1.3, cap: 0.85, pump: 0.7 },
  ledge: { mu: 1.2, cap: 0.8, pump: 0.8 },
  pocket: { mu: 1.1, cap: 0.5, pump: 1.2 },
  crimp: { mu: 1.0, cap: 0.42, pump: 1.6 },
  sloper: { mu: 0.75, cap: 0.4, pump: 1.4 },
  pinch: { mu: 1.0, cap: 0.5, pump: 1.3 },
  crack: { mu: 1.1, cap: 0.6, pump: 1.0 },
  sidepull: { mu: 0.9, cap: 0.5, pump: 1.2 },
  undercling: { mu: 1.0, cap: 0.55, pump: 1.1 },
  smear: { mu: 1.1, cap: 0, pump: 0 },
};

/**
 * The holds of a rock, from its SDF: rays at the face round each feature (from the front, from
 * above, below and the sides, every centimetre), the surface they hit and its normal, grouped
 * into patches of one way of facing:
 *  - facing up (an edge to pull down on): its top flat (a jug, a ledge, a crimp by how deep it
 *    is; a pocket if it lies behind the face), or only rounded (a sloper: no edge);
 *  - facing down: an undercling; facing sideways: a side-pull, two facing each other close: a pinch.
 * Each: { id, p, n, pullDir (= n: the way the hold pushes on the hand), kind, size, depth, mu,
 * cap, quality, foot }. A spatial hash (`holdsNear`).
 */
export function extractHolds(S, sdf = rockSDF({ ...S, rough: 0 })) {
  const F = sdf.frame ?? faceFrame(S.lean, S);
  // (up and down: against the face's own facing, so a slab's face is not a hold)
  const UP = Math.max(0.5, F.N[1] + 0.3), DOWN = Math.min(-0.5, F.N[1] - 0.3);
  // (on a face leaning out past STEEP.steep° a hand pulls on a hold along the face, his body hanging under it with his
  // feet on: a hold's top judged against the face's up, not the world's; a jug there was found as a crimp or a sloper, its
  // lip's top, turned out with the face, not 60° from level: FEAT-306, the 45° cave)
  // (typed in the face's frame from STEEP.typeFrom° (the 25° overhang too: 6 of its jugs, a taped start jug among them, were
  // crimps a regular may not use, so his hands were not on the taped start holds); his moves from STEEP.steep°)
  const steep = S.lean > ((STEEP.typeFrom ?? STEEP.steep) * Math.PI) / 180;
  const PU = steep ? [0, F.U[1], F.U[2]] : [0, 1, 0];
  // (a sloper on a face leaning out past SLOPER.from°: its top judged against the face's up too; in the world's up a ball
  // on the 16° lead wall or the 25° overhang has too little top facing up and no hold was found: FEAT-306, the user's 379b)
  const PUs = S.lean > (SLOPER.from * Math.PI) / 180 ? [0, F.U[1], F.U[2]] : PU;
  const STEP = 0.01;
  const dirs = {
    front: [0, -F.N[1], -F.N[2]],
    above: norm([0, -F.N[1] * 0.55 - F.U[1] * 0.83, -F.N[2] * 0.55 - F.U[2] * 0.83]),
    below: norm([0, -F.N[1] * 0.55 + F.U[1] * 0.83, -F.N[2] * 0.55 + F.U[2] * 0.83]),
    left: norm([0.83, -F.N[1] * 0.55, -F.N[2] * 0.55]),
    right: norm([-0.83, -F.N[1] * 0.55, -F.N[2] * 0.55]),
  };
  const pts = [];
  const seen = new Set();
  // (the steep walls' sloper balls: each point on one is that sloper's, whichever feature's rays reached it)
  const balls = PUs !== PU ? S.features.filter((f) => f.type === 'sloper').map((f) => featureShape(f, F)) : [];
  const onABall = (q) => balls.some((b) => b.d(q[0], q[1], q[2]) < SLOPER.onBall);
  for (const f of S.features) {
    const sh = featureShape(f, F);
    const RU = sh?.ru ?? 0.2, RV = sh?.rv ?? 0.2;
    for (let u = f.u - RU; u <= f.u + RU; u += STEP * 1.5)
      for (let v = f.v - RV; v <= f.v + RV; v += STEP) {
        for (const [name, d] of Object.entries(dirs)) {
          const P = facePoint(F, u, v);
          const o = [P[0] - d[0] * 0.25, P[1] - d[1] * 0.25, P[2] - d[2] * 0.25];
          const hit = march(sdf, o, d, 0.5);
          if (!hit) continue;
          const key = cellKey(Math.round(hit[0] / 0.006), Math.round(hit[1] / 0.006), Math.round(hit[2] / 0.006), 0);
          if (seen.has(key)) continue;
          // (on a steep wall a point is its own feature's: a sloper's scan takes only its ball (the rest, a neighbour's hold's top
          // or the crease, left for the neighbour's own scan: the fragments it took were typed as slopers or jugs and a taped
          // start jug lost its tape), another's scan leaves a ball's points to the ball's: FEAT-306)
          if (balls.length && (f.type === 'sloper') !== onABall(hit)) continue;
          seen.add(key);
          const n = sdfNormal(sdf, hit[0], hit[1], hit[2]);
          // how far it is out from the face plane (+ in front, - behind)
          const off = (hit[2] - hit[1] * F.t) * Math.cos(S.lean) - F.off(hit[0], hit[1]);
          // (a point on a sloper's ball itself (not a neighbour's hold its rays reached), past SLOPER.from°: judged against the
          // face's up and kept a patch of its own (sep): on the cave, holds 0.25 m apart up the face, the ball's patch ran into its
          // neighbours' (a foot chip, a taped start jug, the top jug) and the merged hold was no sloper, or lost its start tape)
          const onBall = PUs !== PU && f.type === 'sloper' && sh.d(hit[0], hit[1], hit[2]) < SLOPER.onBall;
          const pu = onBall ? PUs : PU;
          const cls = n[1] * pu[1] + n[2] * pu[2] > UP ? 'up' : n[1] < DOWN ? 'down' : Math.abs(n[0]) > 0.65 ? (n[0] > 0 ? 'sideL' : 'sideR') : null;
          if (!cls || Math.abs(off) > 0.25) continue;
          void name;
          pts.push({ p: hit, n, off, cls, f, sep: onBall && cls === 'up' });
        }
      }
  }
  // patches: the points of one class in touching cells of a 2 cm grid (union-find over the cells)
  const G = 0.02;
  const cellOf = new Map(); // key -> index of the cell
  const cells = [];
  for (const q of pts) {
    const gx = Math.floor(q.p[0] / G), gy = Math.floor(q.p[1] / G), gz = Math.floor(q.p[2] / G);
    const c0 = q.sep ? SEP : CLS[q.cls];
    const k = cellKey(gx, gy, gz, c0);
    let ci = cellOf.get(k);
    if (ci === undefined) {
      ci = cells.length;
      cellOf.set(k, ci);
      cells.push({ gx, gy, gz, c: c0, pts: [] });
    }
    cells[ci].pts.push(q);
  }
  const parent = cells.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  cells.forEach((C, i) => {
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const j = cellOf.get(cellKey(C.gx + a, C.gy + b, C.gz + c, C.c));
          if (j !== undefined && j > i) parent[find(j)] = find(i);
        }
  });
  const groups = new Map();
  cells.forEach((C, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(...C.pts);
  });
  let holds = [];
  const split = [];
  for (const g of groups.values()) {
    // a long side patch (a crack's wall): in pieces of 15 cm up it, each a hold
    if ((g[0].cls === 'sideL' || g[0].cls === 'sideR') && g[0].f.type === 'crack') {
      const lo = Math.min(...g.map((q) => q.p[1]));
      const parts = new Map();
      for (const q of g) {
        const k = Math.floor((q.p[1] - lo) / 0.15);
        if (!parts.has(k)) parts.set(k, []);
        parts.get(k).push(q);
      }
      split.push(...parts.values());
    } else split.push(g);
  }
  for (const g of split) {
    if (g.length < 4) continue;
    const cls0 = g[0].cls;
    // (the ends of a lip, a pocket's sides: not holds of their own; a crack's are)
    if ((cls0 === 'sideL' || cls0 === 'sideR') && g[0].f.type !== 'crack' && g[0].f.type !== 'flake') continue;
    const c = [0, 0, 0], n = [0, 0, 0];
    let maxUp = -1, minOff = Infinity, maxOff = -Infinity, minX = Infinity, maxX = -Infinity, off = 0;
    // its curvature across the edge (in the face's up-out plane): how quickly the facing turns
    let thMin = Infinity, thMax = -Infinity, sMin = Infinity, sMax = -Infinity, oMin = Infinity, oMax = -Infinity;
    for (const q of g) {
      const nu = q.n[1] * F.U[1] + q.n[2] * F.U[2], nn2 = q.n[1] * F.N[1] + q.n[2] * F.N[2];
      const th = Math.atan2(nu, nn2);
      thMin = Math.min(thMin, th);
      thMax = Math.max(thMax, th);
      const su = q.p[1] * F.U[1] + q.p[2] * F.U[2];
      sMin = Math.min(sMin, su);
      sMax = Math.max(sMax, su);
      oMin = Math.min(oMin, q.off);
      oMax = Math.max(oMax, q.off);
    }
    const arc = Math.hypot(sMax - sMin, oMax - oMin);
    const curv = arc > 1e-4 ? (thMax - thMin) / arc : 99;
    for (const q of g) {
      for (let k = 0; k < 3; k++) {
        c[k] += q.p[k] / g.length;
        n[k] += q.n[k];
      }
      maxUp = Math.max(maxUp, q.n[1]);
      minOff = Math.min(minOff, q.off);
      maxOff = Math.max(maxOff, q.off);
      minX = Math.min(minX, q.p[0]);
      maxX = Math.max(maxX, q.p[0]);
      off += q.off / g.length;
    }
    // (on a steep face the grip's facing the lip's top, where the fingers hook it (its normals within lipBand of its most
    // upward): the patch's mean faces out of the face as much as up and no hand held on it)
    let nn = norm(n);
    if (steep && cls0 === 'up' && !g[0].sep) {
      const top = [0, 0, 0];
      for (const q of g) if (q.n[1] >= maxUp - STEEP.lipBand) for (let k = 0; k < 3; k++) top[k] += q.n[k];
      nn = norm(top);
    }
    // (a side patch's size is up it: a flake's or a crack's length)
    const size = g[0].cls === 'sideL' || g[0].cls === 'sideR' ? Math.max(...g.map((q) => q.p[1])) - Math.min(...g.map((q) => q.p[1])) : maxX - minX;
    const depth = maxOff - minOff;
    const cls = g[0].cls;
    let kind;
    if (cls === 'up') {
      if (off < -0.008) kind = 'pocket';
      // (rounded: its facing turns a lot, slowly; flat or a sharp edge is something to hold)
      else if (curv < 7) kind = 'sloper';
      else if (depth >= 0.022) kind = size >= 0.26 ? 'ledge' : 'jug';
      else kind = 'crimp';
      // (a steep wall's sloper ball's own patch: a sloper, whatever its blend into the face does to its curvature)
      if (g[0].sep) kind = 'sloper';
    } else if (cls === 'down') kind = 'undercling';
    else kind = g[0].f.type === 'crack' ? 'crack' : 'sidepull';
    if (kind === 'undercling' && (depth < 0.018 || size < 0.05 || nn[1] > -0.75)) continue;
    if (size < 0.02 && kind !== 'pocket' && cls === 'up') continue;
    // (a crack's ends: nothing to hold)
    if (g[0].f.type === 'crack' && (cls === 'up' || cls === 'down')) continue;
    holds.push({ curv: +curv.toFixed(1), turn: +(thMax - thMin).toFixed(2), p: c, n: nn, pullDir: nn, kind, size: +Math.max(size, 0.02).toFixed(3), depth: +depth.toFixed(3), off, foot: cls === 'up', cls, from: g[0].f.type, ...(g[0].f.route != null ? { route: g[0].f.route } : {}), ...(g[0].f.start ? { start: true } : {}) });
  }
  // pinches: two side-pulls facing each other, close (a crack's walls, a flake's two sides)
  const sides = holds.filter((h) => h.kind === 'sidepull');
  for (const a of sides)
    for (const b of sides) {
      if (a === b || a.pinch || b.pinch || a.n[0] * b.n[0] > 0) continue;
      // facing each other: a's normal points at b
      const dx = b.p[0] - a.p[0];
      if (Math.sign(dx) !== Math.sign(a.n[0]) || Math.hypot(dx, b.p[1] - a.p[1], b.p[2] - a.p[2]) > 0.12) continue;
      a.pinch = b.pinch = true;
      holds.push({ p: mid(a.p, b.p), n: norm([0, 0.3 + Math.max(0, a.n[1] + b.n[1]) / 2, 1]), pullDir: [0, 1, 0], kind: 'pinch', size: Math.abs(dx), depth: 0.05, off: 0, foot: false, cls: 'pinch', from: a.from, ...(a.route != null && a.route === b.route ? { route: a.route } : {}) });
    }
  // a flake's two sides (facing away from each other, a flake's thickness apart): a pinch of it too,
  // its side-pulls kept (a side-pull or a gaston by which way he pulls: ai/climbTech.js)
  const flakes = holds.filter((h) => h.kind === 'sidepull' && h.from === 'flake');
  for (const a of flakes)
    for (const b of flakes) {
      if (a === b || a.flakePinch || b.flakePinch || a.n[0] * b.n[0] >= 0) continue;
      const dx = b.p[0] - a.p[0];
      if (Math.sign(dx) === Math.sign(a.n[0]) || Math.abs(dx) > 0.06 || Math.abs(b.p[1] - a.p[1]) > 0.08) continue;
      a.flakePinch = b.flakePinch = true;
      holds.push({ p: mid(a.p, b.p), n: norm([0, 0.35, 1]), pullDir: [0, 1, 0], kind: 'pinch', size: Math.max(a.size, 0.05), depth: 0.04, off: 0, foot: false, cls: 'pinch', from: 'flake', ...(a.route != null && a.route === b.route ? { route: a.route } : {}) });
    }
  holds = holds.filter((h) => !(h.kind === 'sidepull' && h.pinch));
  // (a crack's two walls: one jam where both are)
  const cracks = holds.filter((h) => h.kind === 'crack');
  for (const a of cracks)
    for (const b of cracks)
      if (a !== b && !a.gone && !b.gone && a.n[0] * b.n[0] < 0 && Math.abs(a.p[1] - b.p[1]) < 0.08 && Math.abs(a.p[0] - b.p[0]) < 0.05) {
        a.p = mid(a.p, b.p);
        a.n = norm([0, 0.2, 1]);
        a.pullDir = [0, 1, 0];
        b.gone = true;
      }
  holds = holds.filter((h) => !h.gone);
  holds.forEach((h, i) => {
    const K = HOLD_KIND[h.kind];
    h.id = i;
    h.mu = K.mu;
    h.cap = K.cap;
    // quality: bigger and deeper is better, for its kind
    h.quality = +Math.min(1, (K.cap / 0.85) * (0.6 + Math.min(1, h.size / 0.2) * 0.2 + Math.min(1, h.depth / 0.04) * 0.2)).toFixed(3);
  });
  return indexHolds({ spec: S, holds });
}

const CLS = { up: 0, down: 1, sideL: 2, sideR: 3 };
/** A patch class of its own for the points on a steep wall's sloper ball (extractHolds sep). */
const SEP = 4;
/** A number for a grid cell and a class. */
const cellKey = (i, j, k, c) => (((i + 8192) * 16384 + (j + 8192)) * 16384 + (k + 8192)) * 8 + c;
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

const CELL = 0.25;
/** A spatial hash over the holds. */
export function indexHolds(H) {
  H.hash = new Map();
  for (const h of H.holds) {
    const k = `${Math.floor(h.p[0] / CELL)},${Math.floor(h.p[1] / CELL)}`;
    if (!H.hash.has(k)) H.hash.set(k, []);
    H.hash.get(k).push(h);
  }
  return H;
}
/** The holds within r of p (local), nearest first. */
export function holdsNear(H, p, r, filter = null) {
  const out = [];
  const n = Math.ceil(r / CELL);
  const ci = Math.floor(p[0] / CELL), cj = Math.floor(p[1] / CELL);
  for (let i = ci - n; i <= ci + n; i++)
    for (let j = cj - n; j <= cj + n; j++)
      for (const h of H.hash.get(`${i},${j}`) ?? []) {
        const d = Math.hypot(h.p[0] - p[0], h.p[1] - p[1], h.p[2] - p[2]);
        if (d <= r && (!filter || filter(h))) out.push([d, h]);
      }
  return out.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}
