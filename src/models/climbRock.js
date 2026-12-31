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
// (the generator's tables and numbers: src/files/rules/climbRock.json, read once here; FEAT-490 WP-AUDITPORT4)
import ROCK from '../files/rules/climbRock.json' with { type: 'json' };
/** The library object whose procedural region (gen 'climbFace') draws a climbing rock or a gym's wall (render/climbRock.js; objects/procedural.js). */
export const CLIMB_ROCK_FILE = 'nature/rocks/climb-rock';
export const ROCK_KINDS = ROCK.kinds;
/** The mix of features per grade: weights of jug, crimp, ledge, pocket, sloper, crack. */
export const GRADES = ROCK.grades;

/**
 * A climbing rock's build (FEAT-490, WP-AUDITPORT4): its model file (public/library/models/climbRock.json: its label and
 * parameters) names this maker (`climbRockBuild`, models/recordModel.js); the face stays code (the user's decision,
 * 2026-12-19), its tables and numbers src/files/rules/climbRock.json. → { prims, climbRocks }
 */
export function climbRockBuild(p) {
  const spec = rockSpec(p);
  const sdf = rockSDF(spec);
  const b = rockBounds(spec);
  const gym = spec.surface === 'gym';
  const B = ROCK.build;
  return {
    // (simulated as stone voxels, a gym's wall as plywood; drawn by the library object's procedural region, render/climbRock.js)
    prims: [{ shape: 'custom', bounds: b, test: (x, y, z) => sdf(x, y, z) <= 0, material: gym ? 'wood' : 'stone', anchored: true, hidden: true, color: (gym ? B.gymColor : B.rockColor).slice(), variation: B.variation }],
    climbRocks: [{ spec, object: CLIMB_ROCK_FILE }],
  };
}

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
        if (x > 0) o -= softPlus(x, ROCK.reliefOff.arete.softPlus) * R.k;
        break;
      }
      case 'corner': {
        const fade = R.v0 == null ? 1 : sstep(R.v0 - ROCK.reliefOff.corner.sstep[0], R.v0 + ROCK.reliefOff.corner.sstep[1], v) * (1 - sstep(R.v1 - ROCK.reliefOff.corner.sstep[2], R.v1 + ROCK.reliefOff.corner.sstep[3], v));
        o -= Math.max(0, R.d - softAbs(u - R.u, ROCK.reliefOff.corner.softAbs) * R.k) * fade;
        break;
      }
      case 'roof': {
        const across = sstep(R.u0 - ROCK.reliefOff.roof.sstep[0], R.u0 + ROCK.reliefOff.roof.sstep[1], u) * (1 - sstep(R.u1 - ROCK.reliefOff.roof.sstep[2], R.u1 + ROCK.reliefOff.roof.sstep[3], u));
        o += R.a * sstep(R.v, R.v + R.hgt, v) * across;
        break;
      }
      case 'bulge': {
        const d2 = ((u - R.u) ** 2 + (v - R.v) ** 2) / (R.r * R.r);
        if (d2 < 1) o += R.a * (1 - d2) ** 2;
        break;
      }
      case 'noise':
        o += R.a * noise3(u * R.f + ROCK.reliefOff.noise.noise3[0], v * R.f + ROCK.reliefOff.noise.noise3[1], R.seed ?? ROCK.reliefOff.noise.noise3[2]);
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
  const k = R.shape === 'tri' ? Math.max(-dv * ROCK.volumeOff.k[0] - ROCK.volumeOff.k[1], dv * ROCK.volumeOff.k[2] + Math.abs(du) * ROCK.volumeOff.k[3] - ROCK.volumeOff.k[4]) / ROCK.volumeOff.k[5] : Math.abs(du) + Math.abs(dv) / (R.long ?? 1);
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
  for (let u = -S.w / 2; u <= S.w / 2 + 1e-9; u += ROCK.reliefRange.u)
    for (let v = 0; v <= S.h + 1e-9; v += ROCK.reliefRange.v) {
      const o = reliefOff(S, u, v);
      lo = Math.min(lo, o);
      hi = Math.max(hi, o);
    }
  return [lo - ROCK.reliefRange.return[0], hi + ROCK.reliefRange.return[1]];
}

/**
 * The rock's spec: its size, lean, depth and its features (placed on rows up the face, with a
 * random spread). Each feature: { type, u, v, size } (u across, v the height).
 */
export function rockSpec(p = {}) {
  const kind = ROCK_KINDS[p.kind] ? p.kind : 'cliff';
  const leanDeg = p.lean ?? ROCK_KINDS[kind].lean;
  const w = p.width ?? ROCK.rockSpec.w;
  const h = p.height ?? ROCK.rockSpec.h;
  const grade = GRADES[p.grade] ? p.grade : 'medium';
  const sp = p.spacing ?? ROCK.rockSpec.sp;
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
    const G = gymRoutes({ kind, w, h, grade, lean: leanDeg, n: p.routes ?? ROCK.rockSpec.gymRoutesN, volumes: p.volumes ?? 0, rope: (p.belay ?? 'none') !== 'none', seed: p.seed ?? 1 }, R);
    relief ??= G.relief;
    features.push(...G.features);
    routes = G.routes;
  } else if (gym) routes = p.routeList ?? null;
  if (gym) {
    const S = { kind, lean: (leanDeg * Math.PI) / 180, w, h, depth: p.depth ?? ROCK.rockSpec.SDepth[0], grade, seed: p.seed ?? 1, rough: 0, features, surface: 'gym', routes, belay: p.belay ?? 'none', topOut: p.topOut === true, topRope: (p.belay ?? 'none') !== 'none' || p.topRope === 'top rope' };
    if (relief?.length) S.relief = relief;
    return S;
  }
  if (natural && !p.features) {
    const N = naturalRock({ kind, w, h, grade, sp }, R);
    relief ??= N.relief;
    features.push(...N.features);
  } else if (!p.features)
    for (let v = ROCK.rockSpec.v[0]; v < h - ROCK.rockSpec.value[0]; v += sp * (ROCK.rockSpec.v[1] + ROCK.rockSpec.v[2] * R())) {
      for (let u = -w / 2 + ROCK.rockSpec.u[0] + R() * sp; u < w / 2 - ROCK.rockSpec.value[1]; u += sp * (ROCK.rockSpec.u[1] + ROCK.rockSpec.u[2] * R())) {
        // (the low rows: ledges for the feet more often)
        const type = v < ROCK.rockSpec.type[0] && R() < ROCK.rockSpec.type[1] ? 'ledge' : pick();
        features.push({ type, u: +u.toFixed(3), v: +(v + (R() - 0.5) * sp * ROCK.rockSpec.featuresV).toFixed(3), size: ROCK.rockSpec.featuresSize[0] + ROCK.rockSpec.featuresSize[1] * R() });
      }
    }
  const S = { kind, lean: (leanDeg * Math.PI) / 180, w, h, depth: p.depth ?? Math.max(ROCK.rockSpec.SDepth[1], h * ROCK.rockSpec.SDepth[2] + Math.abs(Math.tan((leanDeg * Math.PI) / 180)) * h * ROCK.rockSpec.SDepth[3]), grade, seed: p.seed ?? 1, rough: p.rough ?? ROCK.rockSpec.SRough, features, topRope: p.topRope === 'top rope' || p.topRope === true };
  if (relief?.length) S.relief = relief;
  return S;
}

/** The colours of a gym's holds (one per route): name, the resin's colour. */
export const HOLD_COLOURS = ROCK.holdColours;
/** Grades by difficulty (0 easiest … 5): a boulder's (Fontainebleau) and a rope route's (French). */
export const GYM_GRADES = ROCK.gymGrades;
/** The hold mix per difficulty (jug, ledge, crimp, sloper, pocket, flake, underflake). */
const ROUTE_MIX = ROCK.routeMix;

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
export const SIT_START = ROCK.sitStart;
/** Slopers on the walls leaning out past SLOPER.from° (src/files/rules/climbSteep.json sloper): set, found and held there. */
export const SLOPER = STEEP.sloper;
/** The share of a route mix's slopers on a wall leaning `lean`° (SLOPER.share: straight between its points, held past its ends). */
export function sloperShare(lean) {
  const T = SLOPER.share;
  if (lean <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (lean <= T[i][0]) return T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (lean - T[i - 1][0])) / (T[i][0] - T[i - 1][0]);
  return T[T.length - 1][1];
}
function gymRoutes({ kind, w, h, grade, lean = 0, n = ROCK.gymRoutes.n, volumes = 0, rope = false, seed = 1 }, R) {
  const features = [], relief = [], routes = [];
  // (the slopers' own draw on a wall leaning past SLOPER.from°: the set's draw R untouched)
  const SR = lean > SLOPER.from ? rng(seed * SLOPER.seed + 1) : null;
  for (let k = 0; k < volumes; k++) {
    const r = ROCK.gymRoutes.r[0] + R() * ROCK.gymRoutes.r[1];
    relief.push({ type: 'volume', shape: R() < ROCK.gymRoutes.reliefShape ? 'tri' : 'pyramid', u: +(-w / 2 + r + R() * (w - 2 * r)).toFixed(3), v: +(ROCK.gymRoutes.reliefV[0] + R() * Math.max(ROCK.gymRoutes.reliefV[1], h - ROCK.gymRoutes.reliefV[2])).toFixed(3), r: +r.toFixed(3), a: +(ROCK.gymRoutes.reliefA[0] + R() * ROCK.gymRoutes.reliefA[1]).toFixed(3), rot: +((R() - 0.5) * ROCK.gymRoutes.reliefRot).toFixed(3), long: +(ROCK.gymRoutes.reliefLong[0] + R() * ROCK.gymRoutes.reliefLong[1]).toFixed(3) });
  }
  const base = { easy: 0, medium: 2, hard: ROCK.gymRoutes.baseHard }[grade] ?? 2;
  const steep = lean > ROCK.gymRoutes.steep[0] ? 2 : lean > ROCK.gymRoutes.steep[1] ? 1 : 0;
  const used = new Set();
  for (let r = 0; r < n; r++) {
    // (each route its own colour: none twice on a wall)
    let c = Math.floor(R() * HOLD_COLOURS.length);
    while (used.has(c)) c = (c + 1) % HOLD_COLOURS.length;
    used.add(c);
    const d = Math.max(0, Math.min(ROCK.gymRoutes.d[0], Math.round(base + (n > 1 ? (r / (n - 1) - ROCK.gymRoutes.d[1]) * ROCK.gymRoutes.d[2] : 0) + (R() - 0.5))));
    const u0 = -w / 2 + (w * (r + ROCK.gymRoutes.u0)) / n;
    const room = w / n / 2 - ROCK.gymRoutes.room;
    const sway = Math.min(ROCK.gymRoutes.sway[0], room * ROCK.gymRoutes.sway[1]), ph = R() * ROCK.gymRoutes.ph;
    const line = (v) => u0 + sway * Math.sin(v * ROCK.gymRoutes.line.value + ph);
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
    const dv = (ROCK.gymRoutes.dv[0] + ROCK.gymRoutes.dv[1] * d) * along;
    const side = Math.min(room, ROCK.gymRoutes.side[0] + ROCK.gymRoutes.side[1] * d);
    const put = (type, u, v, size, o = {}) => features.push({ type, u: +Math.max(-w / 2 + ROCK.gymRoutes.put.featuresU[0], Math.min(w / 2 - ROCK.gymRoutes.put.featuresU[1], u)).toFixed(3), v: +v.toFixed(3), size: +size.toFixed(3), route: r, ...o });
    // the start (marked with tape): two foot holds low either side of the route's foot, the hands on
    // two holds either side at head height; on a wall leaning past 30° (a cave, a board) lower, a sit start: from the
    // foot holds to head height up a face that steep is further than a climber's body reaches (WP-CLIMB4)
    put('ledge', u0 - ROCK.gymRoutes.put_[0], ROCK.gymRoutes.put_[1], ROCK.gymRoutes.put_[2]);
    put('ledge', u0 + ROCK.gymRoutes.put_[3], ROCK.gymRoutes.put_[4], ROCK.gymRoutes.put_[5]);
    // (the hold mix's difficulty: on a steep wall bigger holds for the same grade; a crimp for a sloper there)
    const dm = d - steep;
    const low = lean > SIT_START.lean ? SIT_START.low : 0;
    put(dm > ROCK.gymRoutes.put_[6] ? 'crimp' : 'jug', u0 - ROCK.gymRoutes.put_[7], ROCK.gymRoutes.put_[8] - low, 1, { start: true });
    put(dm > ROCK.gymRoutes.put_[9] ? (steep ? 'crimp' : 'sloper') : 'jug', u0 + ROCK.gymRoutes.put_[10], ROCK.gymRoutes.put_[11] - low, ROCK.gymRoutes.put_[12], { start: true });
    // the line up the wall: a hold left, a hold right, foot chips between
    let s = -1;
    for (let v = ROCK.gymRoutes.v[0] + R() * ROCK.gymRoutes.v[1]; v < h - ROCK.gymRoutes.value[0]; v += dv * (ROCK.gymRoutes.v[2] + ROCK.gymRoutes.v[3] * R())) {
      let type = v < 1.0 ? 'jug' : pick();
      // (slopers back on a wall leaning past SLOPER.from°: a hand hold made a sloper by the wall's share, by a draw of its own
      // so the rest of the set stays as it was; its top judged against the face's up (extractHolds) and held in a good body
      // position (ai/climb.js sloperHold): FEAT-306, the user's 379b. WP-GYM3 had taken them off: in the world's up a ball
      // that steep had no top and no hold was found, a gap in the route)
      if (SR && v >= 1.0 && SR() < pSloper) type = 'sloper';
      // (none crowding the start holds)
      if (Math.abs(v - (ROCK.gymRoutes.value[1] - low)) < ROCK.gymRoutes.value[2] * along && Math.abs(line(v) + s * side - u0) < ROCK.gymRoutes.value[3]) {
        s = -s;
        continue;
      }
      put(type, line(v) + s * side * (ROCK.gymRoutes.put_[13] + ROCK.gymRoutes.put_[14] * R()), v, (ROCK.gymRoutes.put_[15] + ROCK.gymRoutes.put_[16] * R()) * (type === 'sloper' && lean > SLOPER.from ? SLOPER.size : 1));
      // (a foot chip at every move: one left out at random, as it was, left the feet 0.6–0.9 m below the next
      // and the planner at a dead end, FEAT-306; the draw kept so the rest of the set stays where it was)
      R();
      put('ledge', line(v) - s * side * ROCK.gymRoutes.put_[17], v - dv * ROCK.gymRoutes.put_[18], ROCK.gymRoutes.put_[19]);
      s = -s;
    }
    // the top: a jug to match (or a ledge over a rope route's last clip)
    put('jug', line(h - ROCK.gymRoutes.line_), h - ROCK.gymRoutes.put_[20], ROCK.gymRoutes.put_[21], { top: true });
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
  const side = R() < ROCK.naturalRock.side ? -1 : 1;
  const ua = side * (w / 2 - ROCK.naturalRock.ua);
  relief.push({ type: 'arete', u: +ua.toFixed(3), s: side, k: ROCK.naturalRock.reliefK[0] });
  const uc = -side * (w / 2 - ROCK.naturalRock.uc[0] - R() * ROCK.naturalRock.uc[1]);
  relief.push({ type: 'corner', u: +uc.toFixed(3), d: kind === 'slab' ? ROCK.naturalRock.reliefD[0] : ROCK.naturalRock.reliefD[1], k: ROCK.naturalRock.reliefK[1], v0: ROCK.naturalRock.reliefV0, v1: h - ROCK.naturalRock.reliefV1 });
  let roof = null, bulge = null;
  if (kind === 'overhang') {
    roof = { type: 'roof', v: +(h * (ROCK.naturalRock.roof.roofV[0] + R() * ROCK.naturalRock.roof.roofV[1])).toFixed(3), a: ROCK.naturalRock.roof.roofA, hgt: ROCK.naturalRock.roof.roofHgt, u0: +(uc + ROCK.naturalRock.roof.roofU0 * side).toFixed(3), u1: +(ua - ROCK.naturalRock.roof.roofU1 * side).toFixed(3) };
    if (roof.u0 > roof.u1) [roof.u0, roof.u1] = [roof.u1, roof.u0];
    relief.push(roof);
  } else {
    bulge = { type: 'bulge', u: +((uc + ua) / 2 + (R() - 0.5) * ROCK.naturalRock.bulge.bulgeU).toFixed(3), v: +(h * (ROCK.naturalRock.bulge.bulgeV[0] + R() * ROCK.naturalRock.bulge.bulgeV[1])).toFixed(3), r: ROCK.naturalRock.bulge.bulgeR, a: ROCK.naturalRock.bulge.bulgeA };
    relief.push(bulge);
  }
  relief.push({ type: 'noise', a: ROCK.naturalRock.reliefA, f: ROCK.naturalRock.reliefF, seed: +R().toFixed(3) });
  const placed = [];
  const put = (f, r) => {
    features.push(f);
    placed.push({ u: f.u, v: f.v, r });
  };
  const free = (u, v, r) => placed.every((q) => (q.u - u) ** 2 + (q.v - v) ** 2 >= Math.max(r, q.r) ** 2);
  // the crack up the back of the corner (in pieces of ~0.6 m, one after another)
  for (let v = ROCK.naturalRock.v[0]; v < h - ROCK.naturalRock.value[0]; v += ROCK.naturalRock.v[1]) put({ type: 'crack', u: +(uc + (R() - 0.5) * ROCK.naturalRock.putU).toFixed(3), v: +v.toFixed(3), size: 1 }, ROCK.naturalRock.put[0]);
  // a shelf part-way up, on the open face between the corner and the arête
  const vs = h * (ROCK.naturalRock.vs[0] + R() * ROCK.naturalRock.vs[1]);
  const us = (uc + ua) / 2;
  put({ type: 'shelf', u: +us.toFixed(3), v: +vs.toFixed(3), size: ROCK.naturalRock.putSize[0] + R() * ROCK.naturalRock.putSize[1] }, ROCK.naturalRock.put[1]);
  // the grade's mix for the open face
  const mix = Object.entries(GRADES[grade]).filter(([t]) => t !== 'crack');
  const tot = mix.reduce((s, [, k]) => s + k, 0);
  const pick = () => {
    let r = R() * tot;
    for (const [t, k] of mix) if ((r -= k) <= 0) return t;
    return mix[0][0];
  };
  const hard = grade === 'hard', easy = grade === 'easy';
  const r0 = sp * (easy ? ROCK.naturalRock.r0[0] : ROCK.naturalRock.r0[1]);
  // (dart throwing: many tries, each kept only if nothing is nearer than its spacing)
  for (let n = 0; n < Math.ceil((w * h) / (r0 * r0)) * ROCK.naturalRock.value[1]; n++) {
    const u = -w / 2 + ROCK.naturalRock.u[0] + R() * (w - ROCK.naturalRock.u[1]);
    const v = ROCK.naturalRock.v[2] + R() * (h - ROCK.naturalRock.v[3]);
    const r = r0 * (ROCK.naturalRock.r[0] + ROCK.naturalRock.r[1] * R());
    if (!free(u, v, r)) continue;
    let type;
    const onArete = Math.abs(u - ua) < ROCK.naturalRock.onArete;
    const inCorner = Math.abs(u - uc) < ROCK.naturalRock.inCorner;
    if (onArete) type = R() < ROCK.naturalRock.arete.type[0] ? 'flake' : R() < ROCK.naturalRock.arete.type[1] ? 'crimp' : 'jug';
    else if (inCorner) {
      if (Math.abs(u - uc) < ROCK.naturalRock.corner.value) continue; // (the crack's line)
      type = R() < ROCK.naturalRock.corner.type[0] ? 'ledge' : R() < ROCK.naturalRock.corner.type[1] ? 'crimp' : 'flake';
    } else if (roof && u > roof.u0 && u < roof.u1 && v > roof.v - ROCK.naturalRock.value[2] && v < roof.v + ROCK.naturalRock.value[3]) type = 'underflake';
    else if (roof && u > roof.u0 && u < roof.u1 && v > roof.v + roof.hgt && v < roof.v + roof.hgt + ROCK.naturalRock.value[4]) type = 'jug';
    else if (bulge && (u - bulge.u) ** 2 + (v - bulge.v) ** 2 < bulge.r * bulge.r) type = R() < ROCK.naturalRock.type ? 'sloper' : 'pocket';
    else if (v < ROCK.naturalRock.value[5] && R() < ROCK.naturalRock.value[6]) type = 'ledge';
    else {
      type = pick();
      // (some side-pulls and underclings on the open face too: flakes standing out of it)
      const k = R();
      if (k < (hard ? ROCK.naturalRock.value[7] : ROCK.naturalRock.value[8])) type = 'flake';
      else if (k < (hard ? ROCK.naturalRock.value[9] : ROCK.naturalRock.value[10])) type = 'underflake';
    }
    put({ type, u: +u.toFixed(3), v: +v.toFixed(3), size: +(ROCK.naturalRock.putSize[2] + ROCK.naturalRock.putSize[3] * R()).toFixed(3) }, r);
  }
  return { relief, features };
}

/** The bounds of the rock (local), for the voxelizer. */
export function rockBounds(S) {
  const t = Math.tan(S.lean);
  const zs = [0, S.h * t, -S.depth, S.h * t - S.depth].map((z) => z);
  const hi = reliefRange(S)[1];
  return [
    [-S.w / 2 - ROCK.rockBounds.return[0], -ROCK.rockBounds.return[1], Math.min(...zs) - ROCK.rockBounds.return[2]],
    [S.w / 2 + ROCK.rockBounds.return[3], S.h + ROCK.rockBounds.return[4], Math.max(...zs) + ROCK.rockBounds.return[5] + hi],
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
  const g = (F.off(f.u + ROCK.featureShape.off[0], f.v) - F.off(f.u - ROCK.featureShape.off[1], f.v)) / ROCK.featureShape.g;
  const U = F.U;
  const N = g ? norm([-g, F.N[1], F.N[2]]) : F.N;
  const X = g ? [U[1] * N[2] - U[2] * N[1], U[2] * N[0] - U[0] * N[2], U[0] * N[1] - U[1] * N[0]] : [1, 0, 0];
  const at = (n, u = 0) => [P[0] + N[0] * n, P[1] + N[1] * n + U[1] * u, P[2] + N[2] * n + U[2] * u];
  switch (f.type) {
    case 'jug': {
      // a round lip across the face (radius ~3.5 cm, out ~4.5 cm), 14–24 cm long
      const r = ROCK.featureShape.jug.r * s, L = ROCK.featureShape.jug.L * s;
      const c = at(r * ROCK.featureShape.jug.at);
      const a = [c[0] - (X[0] * L) / 2, c[1] - (X[1] * L) / 2, c[2] - (X[2] * L) / 2], b = [c[0] + (X[0] * L) / 2, c[1] + (X[1] * L) / 2, c[2] + (X[2] * L) / 2];
      return { op: 'add', k: ROCK.featureShape.jug.returnK, reach: L / 2 + r + ROCK.featureShape.jug.returnReach, ru: L / 2 + r + ROCK.featureShape.jug.returnRu, rv: r + ROCK.featureShape.jug.returnRv, d: (x, y, z) => capsule(x, y, z, a, b, r) };
    }
    case 'crimp': {
      // a thin edge: out ~1.5 cm, 1.4 cm thick, 10–15 cm long
      const L = ROCK.featureShape.crimp.L * s;
      const c = at(0.0, 0);
      return { op: 'add', k: ROCK.featureShape.crimp.returnK, reach: L / 2 + ROCK.featureShape.crimp.returnReach, ru: L / 2 + ROCK.featureShape.crimp.returnRu, rv: ROCK.featureShape.crimp.returnRv, d: (x, y, z) => obox3(x, y, z, c, X, U, N, L / 2, ROCK.featureShape.crimp.d.obox3[0], ROCK.featureShape.crimp.d.obox3[1], ROCK.featureShape.crimp.d.obox3[2]) };
    }
    case 'ledge': {
      // a foot ledge: wide and flat, out ~3.5 cm
      const L = ROCK.featureShape.ledge.L * s;
      const c = at(0.0, -ROCK.featureShape.ledge.at);
      return { op: 'add', k: ROCK.featureShape.ledge.returnK, reach: L / 2 + ROCK.featureShape.ledge.returnReach, ru: L / 2 + ROCK.featureShape.ledge.returnRu, rv: ROCK.featureShape.ledge.returnRv, d: (x, y, z) => obox3(x, y, z, c, X, U, N, L / 2, ROCK.featureShape.ledge.d.obox3[0], ROCK.featureShape.ledge.d.obox3[1], ROCK.featureShape.ledge.d.obox3[2]) };
    }
    case 'pocket': {
      // a hole for two or three fingers, its floor to stand the fingers on
      const r = ROCK.featureShape.pocket.r * s;
      const c = at(-ROCK.featureShape.pocket.at);
      return { op: 'cut', k: ROCK.featureShape.pocket.returnK, reach: r + ROCK.featureShape.pocket.returnReach, ru: r + ROCK.featureShape.pocket.returnRu, rv: r + ROCK.featureShape.pocket.returnRv, d: (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r };
    }
    case 'sloper': {
      // a round bulge: a ball of 18 cm, its centre 11 cm into the face (out ~7 cm, no edge)
      const r = ROCK.featureShape.sloper.r * s;
      const c = at(-ROCK.featureShape.sloper.at * s);
      return { op: 'add', k: ROCK.featureShape.sloper.returnK, reach: r + ROCK.featureShape.sloper.returnReach, ru: r * ROCK.featureShape.sloper.returnRu, rv: r + ROCK.featureShape.sloper.returnRv, d: (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r };
    }
    case 'crack': {
      // a slot up the face: 2.6 cm wide, 9 cm deep, 50–70 cm long
      const L = ROCK.featureShape.crack.L * s;
      const c = at(0, 0);
      return { op: 'cut', k: ROCK.featureShape.crack.returnK, reach: L / 2 + ROCK.featureShape.crack.returnReach, ru: ROCK.featureShape.crack.returnRu, rv: L / 2 + ROCK.featureShape.crack.returnRv, d: (x, y, z) => obox3(x, y, z, c, X, U, N, ROCK.featureShape.crack.d.obox3[0], L / 2, ROCK.featureShape.crack.d.obox3[1], ROCK.featureShape.crack.d.obox3[2]) };
    }
    case 'flake': {
      // a flake standing out of the face edge-on: 2.4 cm thick, 16–22 cm tall, out ~4 cm; its two
      // sides face across the face (side-pulls and gastons), both together a pinch
      const L = ROCK.featureShape.flake.L * s;
      const c = at(ROCK.featureShape.flake.at, 0);
      return { op: 'add', k: ROCK.featureShape.flake.returnK, reach: L / 2 + ROCK.featureShape.flake.returnReach, ru: ROCK.featureShape.flake.returnRu, rv: L / 2 + ROCK.featureShape.flake.returnRv, d: (x, y, z) => obox3(x, y, z, c, X, U, N, ROCK.featureShape.flake.d.obox3[0], L / 2, ROCK.featureShape.flake.d.obox3[1], ROCK.featureShape.flake.d.obox3[2]) };
    }
    case 'underflake': {
      // a flake lying across the face, its sharp edge facing down (an undercling), its top
      // rounded into the face: out ~4.5 cm, 16–22 cm long
      // (a wedge: a box cut by a plane slanting up into the face from its lower outer edge, so its
      // top is no edge to pull down on)
      const L = ROCK.featureShape.underflake.L * s;
      const c = at(ROCK.featureShape.underflake.at[0], ROCK.featureShape.underflake.at[1]);
      const e = at(ROCK.featureShape.underflake.at[2], -ROCK.featureShape.underflake.at[3]);
      const m = norm([N[0] * ROCK.featureShape.underflake.norm[0], U[1] * ROCK.featureShape.underflake.norm[1] + N[1] * ROCK.featureShape.underflake.norm[2], U[2] * ROCK.featureShape.underflake.norm[3] + N[2] * ROCK.featureShape.underflake.norm[4]]);
      return { op: 'add', k: ROCK.featureShape.underflake.returnK, reach: L / 2 + ROCK.featureShape.underflake.returnReach, ru: L / 2 + ROCK.featureShape.underflake.returnRu, rv: ROCK.featureShape.underflake.returnRv, d: (x, y, z) => Math.max(obox3(x, y, z, c, X, U, N, L / 2, ROCK.featureShape.underflake.d.obox3[0], ROCK.featureShape.underflake.d.obox3[1], ROCK.featureShape.underflake.d.obox3[2]), (x - e[0]) * m[0] + (y - e[1]) * m[1] + (z - e[2]) * m[2]) };
    }
    case 'shelf': {
      // a rest ledge: 0.8–1.2 m wide, 9 cm deep, flat on top
      const L = ROCK.featureShape.shelf.L * s;
      const c = at(ROCK.featureShape.shelf.at[0], -ROCK.featureShape.shelf.at[1]);
      return { op: 'add', k: ROCK.featureShape.shelf.returnK, reach: L / 2 + ROCK.featureShape.shelf.returnReach, ru: L / 2 + ROCK.featureShape.shelf.returnRu, rv: ROCK.featureShape.shelf.returnRv, d: (x, y, z) => obox3(x, y, z, c, X, U, N, L / 2, ROCK.featureShape.shelf.d.obox3[0], ROCK.featureShape.shelf.d.obox3[1], ROCK.featureShape.shelf.d.obox3[2]) };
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
  const B = ROCK.rockSDF.B;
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
  const rough = S.rough ?? ROCK.rockSDF.rough;
  const sdf = (x, y, z) => {
    // the slab: in front of the face (+), behind its back, its sides, the ground, the top
    const plane = (z - y * F.t) * cl;
    const face = plane - F.off(x, y);
    let d = Math.max(face, -plane - S.depth, Math.abs(x) - S.w / 2, -y, y - S.h);
    if (rough) d += rough * noise3(x * ROCK.rockSDF.sdf.noise3[0], y * ROCK.rockSDF.sdf.noise3[1], z * ROCK.rockSDF.sdf.noise3[2]);
    // (the features: on the face only)
    if (face > ROCK.rockSDF.sdf.value[0] || face < -ROCK.rockSDF.sdf.value[1]) return d;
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
export function sdfNormal(sdf, x, y, z, e = ROCK.sdfNormal.e) {
  const nx = sdf(x + e, y, z) - sdf(x - e, y, z);
  const ny = sdf(x, y + e, z) - sdf(x, y - e, z);
  const nz = sdf(x, y, z + e) - sdf(x, y, z - e);
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

/** March a ray (o, unit d) to the surface; null if it misses within maxT. */
export function march(sdf, o, d, maxT = ROCK.march.maxT) {
  let t = 0;
  for (let i = 0; i < ROCK.march.value[0] && t < maxT; i++) {
    const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    const s = sdf(p[0], p[1], p[2]);
    if (s < ROCK.march.value[1]) return p;
    t += Math.max(s * ROCK.march.t[0], ROCK.march.t[1]);
  }
  return null;
}

/** How a hand grips each kind: friction μ, the most one hand can hold (× body weight, a regular climber), the pump rate. */
export const HOLD_KIND = ROCK.holdKinds;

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
  const UP = Math.max(ROCK.extractHolds.UP[0], F.N[1] + ROCK.extractHolds.UP[1]), DOWN = Math.min(-ROCK.extractHolds.DOWN[0], F.N[1] - ROCK.extractHolds.DOWN[1]);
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
  const STEP = ROCK.extractHolds.STEP;
  const dirs = {
    front: [0, -F.N[1], -F.N[2]],
    above: norm([0, -F.N[1] * ROCK.extractHolds.norm[0] - F.U[1] * ROCK.extractHolds.norm[1], -F.N[2] * ROCK.extractHolds.norm[2] - F.U[2] * ROCK.extractHolds.norm[3]]),
    below: norm([0, -F.N[1] * ROCK.extractHolds.norm[4] + F.U[1] * ROCK.extractHolds.norm[5], -F.N[2] * ROCK.extractHolds.norm[6] + F.U[2] * ROCK.extractHolds.norm[7]]),
    left: norm([ROCK.extractHolds.norm[8], -F.N[1] * ROCK.extractHolds.norm[9], -F.N[2] * ROCK.extractHolds.norm[10]]),
    right: norm([-ROCK.extractHolds.norm[11], -F.N[1] * ROCK.extractHolds.norm[12], -F.N[2] * ROCK.extractHolds.norm[13]]),
  };
  const pts = [];
  const seen = new Set();
  // (the steep walls' sloper balls: each point on one is that sloper's, whichever feature's rays reached it)
  const balls = PUs !== PU ? S.features.filter((f) => f.type === 'sloper').map((f) => featureShape(f, F)) : [];
  const onABall = (q) => balls.some((b) => b.d(q[0], q[1], q[2]) < SLOPER.onBall);
  for (const f of S.features) {
    const sh = featureShape(f, F);
    const RU = sh?.ru ?? ROCK.extractHolds.RU, RV = sh?.rv ?? ROCK.extractHolds.RV;
    for (let u = f.u - RU; u <= f.u + RU; u += STEP * ROCK.extractHolds.u)
      for (let v = f.v - RV; v <= f.v + RV; v += STEP) {
        for (const [name, d] of Object.entries(dirs)) {
          const P = facePoint(F, u, v);
          const o = [P[0] - d[0] * ROCK.extractHolds.o[0], P[1] - d[1] * ROCK.extractHolds.o[1], P[2] - d[2] * ROCK.extractHolds.o[2]];
          const hit = march(sdf, o, d, ROCK.extractHolds.march);
          if (!hit) continue;
          const key = cellKey(Math.round(hit[0] / ROCK.extractHolds.cellKey[0]), Math.round(hit[1] / ROCK.extractHolds.cellKey[1]), Math.round(hit[2] / ROCK.extractHolds.cellKey[2]), 0);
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
          const cls = n[1] * pu[1] + n[2] * pu[2] > UP ? 'up' : n[1] < DOWN ? 'down' : Math.abs(n[0]) > ROCK.extractHolds.cls ? (n[0] > 0 ? 'sideL' : 'sideR') : null;
          if (!cls || Math.abs(off) > ROCK.extractHolds.value[0]) continue;
          void name;
          pts.push({ p: hit, n, off, cls, f, sep: onBall && cls === 'up' });
        }
      }
  }
  // patches: the points of one class in touching cells of a 2 cm grid (union-find over the cells)
  const G = ROCK.extractHolds.G;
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
        const k = Math.floor((q.p[1] - lo) / ROCK.extractHolds.k);
        if (!parts.has(k)) parts.set(k, []);
        parts.get(k).push(q);
      }
      split.push(...parts.values());
    } else split.push(g);
  }
  for (const g of split) {
    if (g.length < ROCK.extractHolds.value[1]) continue;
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
    const curv = arc > 1e-4 ? (thMax - thMin) / arc : ROCK.extractHolds.curv;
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
      if (off < -ROCK.extractHolds.up.value[0]) kind = 'pocket';
      // (rounded: its facing turns a lot, slowly; flat or a sharp edge is something to hold)
      else if (curv < ROCK.extractHolds.up.value[1]) kind = 'sloper';
      else if (depth >= ROCK.extractHolds.up.value[2]) kind = size >= ROCK.extractHolds.up.kind ? 'ledge' : 'jug';
      else kind = 'crimp';
      // (a steep wall's sloper ball's own patch: a sloper, whatever its blend into the face does to its curvature)
      if (g[0].sep) kind = 'sloper';
    } else if (cls === 'down') kind = 'undercling';
    else kind = g[0].f.type === 'crack' ? 'crack' : 'sidepull';
    if (kind === 'undercling' && (depth < ROCK.extractHolds.value[2] || size < ROCK.extractHolds.value[3] || nn[1] > -ROCK.extractHolds.value[4])) continue;
    if (size < ROCK.extractHolds.value[5] && kind !== 'pocket' && cls === 'up') continue;
    // (a crack's ends: nothing to hold)
    if (g[0].f.type === 'crack' && (cls === 'up' || cls === 'down')) continue;
    holds.push({ curv: +curv.toFixed(1), turn: +(thMax - thMin).toFixed(2), p: c, n: nn, pullDir: nn, kind, size: +Math.max(size, ROCK.extractHolds.holdsSize[0]).toFixed(3), depth: +depth.toFixed(3), off, foot: cls === 'up', cls, from: g[0].f.type, ...(g[0].f.route != null ? { route: g[0].f.route } : {}), ...(g[0].f.start ? { start: true } : {}) });
  }
  // pinches: two side-pulls facing each other, close (a crack's walls, a flake's two sides)
  const sides = holds.filter((h) => h.kind === 'sidepull');
  for (const a of sides)
    for (const b of sides) {
      if (a === b || a.pinch || b.pinch || a.n[0] * b.n[0] > 0) continue;
      // facing each other: a's normal points at b
      const dx = b.p[0] - a.p[0];
      if (Math.sign(dx) !== Math.sign(a.n[0]) || Math.hypot(dx, b.p[1] - a.p[1], b.p[2] - a.p[2]) > ROCK.extractHolds.value[6]) continue;
      a.pinch = b.pinch = true;
      holds.push({ p: mid(a.p, b.p), n: norm([0, ROCK.extractHolds.norm[14] + Math.max(0, a.n[1] + b.n[1]) / 2, 1]), pullDir: [0, 1, 0], kind: 'pinch', size: Math.abs(dx), depth: ROCK.extractHolds.holdsDepth[0], off: 0, foot: false, cls: 'pinch', from: a.from, ...(a.route != null && a.route === b.route ? { route: a.route } : {}) });
    }
  // a flake's two sides (facing away from each other, a flake's thickness apart): a pinch of it too,
  // its side-pulls kept (a side-pull or a gaston by which way he pulls: ai/climbTech.js)
  const flakes = holds.filter((h) => h.kind === 'sidepull' && h.from === 'flake');
  for (const a of flakes)
    for (const b of flakes) {
      if (a === b || a.flakePinch || b.flakePinch || a.n[0] * b.n[0] >= 0) continue;
      const dx = b.p[0] - a.p[0];
      if (Math.sign(dx) === Math.sign(a.n[0]) || Math.abs(dx) > ROCK.extractHolds.value[7] || Math.abs(b.p[1] - a.p[1]) > ROCK.extractHolds.value[8]) continue;
      a.flakePinch = b.flakePinch = true;
      holds.push({ p: mid(a.p, b.p), n: norm([0, ROCK.extractHolds.norm[15], 1]), pullDir: [0, 1, 0], kind: 'pinch', size: Math.max(a.size, ROCK.extractHolds.holdsSize[1]), depth: ROCK.extractHolds.holdsDepth[1], off: 0, foot: false, cls: 'pinch', from: 'flake', ...(a.route != null && a.route === b.route ? { route: a.route } : {}) });
    }
  holds = holds.filter((h) => !(h.kind === 'sidepull' && h.pinch));
  // (a crack's two walls: one jam where both are)
  const cracks = holds.filter((h) => h.kind === 'crack');
  for (const a of cracks)
    for (const b of cracks)
      if (a !== b && !a.gone && !b.gone && a.n[0] * b.n[0] < 0 && Math.abs(a.p[1] - b.p[1]) < ROCK.extractHolds.value[9] && Math.abs(a.p[0] - b.p[0]) < ROCK.extractHolds.value[10]) {
        a.p = mid(a.p, b.p);
        a.n = norm([0, ROCK.extractHolds.norm[16], 1]);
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
    h.quality = +Math.min(1, (K.cap / ROCK.extractHolds.quality[0]) * (ROCK.extractHolds.quality[1] + Math.min(1, h.size / ROCK.extractHolds.quality[2]) * ROCK.extractHolds.quality[3] + Math.min(1, h.depth / ROCK.extractHolds.quality[4]) * ROCK.extractHolds.quality[5])).toFixed(3);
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

const CELL = ROCK.module.CELL;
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
