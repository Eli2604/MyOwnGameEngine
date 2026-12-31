import PATH_RULES from '../../../files/rules/waterPaths.json' with { type: 'json' };
/**
 * Water paths (FEAT-235 W1): the Terrain editor's 〰 River tool grown into water along waypoints.
 * A path (kept in the terrain's brush layer as one of `rivers`, world/gen/terrain/terrainLayer.js) is:
 *
 *   kind        stream (a natural bed, earth), race (a mill race: timber), channel (stone), canal
 *               (stone, wide and still); the kind gives the defaults of its lining and banks
 *   points      its waypoints [[x, z], …] (the terrain's frame)
 *   width, depth, bankHeight, lining
 *               the path's own values, and each waypoint's override in `wp[i]` (width m, depth m of
 *               the bed under the water, bankHeight m of the banks over the water, lining earth |
 *               stone | timber, level m: the water's surface above the terrain's base ground, or
 *               bed m: the bed's height there, the depth then following from the level)
 *   level, fall the water's level at the first waypoint (m above the base; null: the layer's painted
 *               water) and how much it falls to the last (m); a waypoint's own level overrides both
 *   flow        the discharge, m³/s (the panel shows l/s too); 0: by the fall (Manning's
 *               v = R^⅔ √S / n at the first waypoint, times its cross-section)
 *   source      spring | sea | lake | pump | none (none: still water, no current), and sourceArea
 *               (a terrain area with surface water: the pond or reservoir it is fed from)
 *   mouth       none | sea | lake, and mouthArea: where it runs out
 *
 * Pure: the profile along a path, the nearest point of it, the stations the simulation runs on
 * (sim/river.js: v = Q / A at each, faster where narrower or shallower, slow in a pond).
 */

export const PATH_KINDS = ['stream', 'race', 'channel', 'canal'];
export const PATH_LININGS = ['earth', 'stone', 'timber'];
export const PATH_SOURCES = ['spring', 'sea', 'lake', 'pump', 'none'];
export const PATH_MOUTHS = ['none', 'sea', 'lake'];
/** Each kind's defaults: its lining, its banks' height over the water (m), its bank band (m). */
export const PATH_KIND_DEFAULTS = {
  stream: { lining: 'earth', bankHeight: 0.2, bankWidth: 1 },
  race: { lining: 'timber', bankHeight: 0.3, bankWidth: 0.6 },
  channel: { lining: 'stone', bankHeight: 0.4, bankWidth: 0.8 },
  canal: { lining: 'stone', bankHeight: 0.5, bankWidth: 2 },
};
export const PATH_LIMITS = { width: [0.3, 60], depth: [0.2, 6], bankHeight: [0, 4], level: [-30, 60], fall: [0, 60], flow: [0, 1000] };
/** Manning's roughness of a lining (s/m^⅓): src/files/rules/waterPaths.json's. */
export const MANNING = PATH_RULES.manning;
/** A stone or timber path's lining drawn as a mesh of its own (render/pathLinings.js): src/files/rules/waterPaths.json's lining. */
export const LINING_RULES = PATH_RULES.lining;
/** The surface painted under the water by the lining, and on its banks (world/gen/terrain/terrain.js SURFACES). */
export const LINING_SURFACE = { earth: 'water', stone: 'channelStone', timber: 'channelTimber' };
export const LINING_BANK = { earth: null, stone: 'masonry', timber: 'planking' };

const num = (v) => (v === null || v === undefined || v === '' ? null : Number.isFinite(+v) ? +v : null);
const clampTo = (v, [lo, hi]) => Math.max(lo, Math.min(hi, v));

/** One waypoint's overrides kept clean (only what is set). */
function cleanWp(q) {
  const o = {};
  if (!q || typeof q !== 'object') return o;
  for (const k of ['width', 'depth', 'bankHeight', 'level', 'bed']) {
    const v = num(q[k]);
    if (v != null) o[k] = clampTo(v, k === 'bed' ? PATH_LIMITS.level : PATH_LIMITS[k]);
  }
  if (PATH_LININGS.includes(q.lining)) o.lining = q.lining;
  return o;
}

/** The path's water-path fields kept clean (an old river: a stream from a spring, level and flat). */
export function normalizePathFields(r = {}, n = 0) {
  const kind = PATH_KINDS.includes(r.kind) ? r.kind : r.kind === 'millrace' || r.kind === 'mill race' ? 'race' : 'stream';
  const def = PATH_KIND_DEFAULTS[kind];
  const wp = Array.from({ length: n }, (_, i) => cleanWp(Array.isArray(r.wp) ? r.wp[i] : null));
  const level = num(r.level);
  return {
    kind,
    bankHeight: clampTo(num(r.bankHeight) ?? def.bankHeight, PATH_LIMITS.bankHeight),
    lining: PATH_LININGS.includes(r.lining) ? r.lining : def.lining,
    level: level == null ? null : clampTo(level, PATH_LIMITS.level),
    fall: clampTo(num(r.fall) ?? 0, PATH_LIMITS.fall),
    source: PATH_SOURCES.includes(r.source) ? r.source : 'spring',
    sourceArea: String(r.sourceArea ?? '').trim().slice(0, 60),
    mouth: PATH_MOUTHS.includes(r.mouth) ? r.mouth : 'none',
    mouthArea: String(r.mouthArea ?? '').trim().slice(0, 60),
    // (only kept when a waypoint has something of its own: old rivers stay as they were)
    ...(wp.some((q) => Object.keys(q).length) ? { wp } : {}),
  };
}

/** Does the path set its levels (else the layer's one painted water level holds, as before W1)? */
export const pathHasLevels = (r) => r.level != null || (r.fall ?? 0) > 0 || (r.wp ?? []).some((q) => q && (q.level != null || q.bed != null));

/**
 * The profile along a path: per waypoint { x, z, s (m along), width, depth, level, bed, bankHeight,
 * lining }. water: the layer's painted water level (m above the base) for a path with none of its own.
 */
export function pathProfile(r, water = -0.2) {
  const P = r.points ?? [];
  const n = P.length;
  const wp = r.wp ?? [];
  const s = new Array(n).fill(0);
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  const L = s[n - 1] || 1;
  const start = r.level ?? water;
  // the anchors of the level: the ends (the path's level, less its fall at the end) and each waypoint's own
  const lv = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const q = wp[i] ?? {};
    if (q.level != null) lv[i] = q.level;
    else if (q.bed != null && q.depth != null) lv[i] = q.bed + q.depth;
  }
  if (lv[0] == null) lv[0] = start;
  if (n > 1 && lv[n - 1] == null) lv[n - 1] = start - (r.fall ?? 0);
  for (let i = 1; i < n - 1; i++) {
    if (lv[i] != null) continue;
    let a = i - 1;
    while (lv[a] == null) a--;
    let b = i + 1;
    while (lv[b] == null) b++;
    const t = s[b] > s[a] ? (s[i] - s[a]) / (s[b] - s[a]) : 0;
    lv[i] = lv[a] + (lv[b] - lv[a]) * t;
  }
  return P.map((p, i) => {
    const q = wp[i] ?? {};
    const level = lv[i];
    const depth = q.bed != null ? Math.max(PATH_LIMITS.depth[0], level - q.bed) : q.depth ?? r.depth ?? 0.8;
    return { x: p[0], z: p[1], s: s[i], width: q.width ?? r.width ?? 4, depth, level, bed: level - depth, bankHeight: q.bankHeight ?? r.bankHeight ?? 0.2, lining: q.lining ?? r.lining ?? 'earth' };
  });
}

/**
 * The nearest point of a path's profile to (x, z): { d (m off its line), lat (signed: + its left),
 * s (m along), seg, t, tx, tz (its direction there), and the waypoints' values interpolated }; null:
 * a path of fewer than two waypoints.
 */
export function profileAt(prof, x, z) {
  let best = null;
  for (let i = 1; i < prof.length; i++) {
    const a = prof[i - 1], b = prof[i];
    const ex = b.x - a.x, ez = b.z - a.z;
    const L2 = ex * ex + ez * ez;
    const t = L2 > 1e-12 ? Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / L2)) : 0;
    const px = a.x + ex * t, pz = a.z + ez * t;
    const d = Math.hypot(x - px, z - pz);
    if (best && d >= best.d) continue;
    const L = Math.sqrt(L2) || 1;
    const tx = ex / L, tz = ez / L;
    best = { d, lat: -(x - px) * tz + (z - pz) * tx, seg: i - 1, t, tx, tz, s: a.s + (b.s - a.s) * t };
  }
  if (!best) return null;
  const a = prof[best.seg], b = prof[best.seg + 1], t = best.t;
  const mix = (k) => a[k] + (b[k] - a[k]) * t;
  return { ...best, width: mix('width'), depth: mix('depth'), level: mix('level'), bed: mix('bed'), bankHeight: mix('bankHeight'), lining: t < 0.5 ? a.lining : b.lining };
}

/** The discharge of a path (m³/s): its flow, or by its fall (Manning at its first waypoint); 0: no source. */
export function pathFlow(r, water = -0.2) {
  if (r.source === 'none') return 0;
  if ((r.flow ?? 0) > 0) return r.flow;
  const prof = pathProfile(r, water);
  if (prof.length < 2) return 0;
  const a = prof[0], L = prof[prof.length - 1].s || 1;
  const S = Math.max(1e-4, (prof[0].level - prof[prof.length - 1].level) / L);
  const A = a.width * a.depth;
  const R = A / (a.width + 2 * a.depth);
  return A * (Math.pow(R, 2 / 3) * Math.sqrt(S)) / (MANNING[a.lining] ?? 0.03);
}

/** A section's open area (m²): a lined channel is square, an earth bed rounded (its mean depth 0.86 of the middle's). */
export const sectionArea = (q) => q.width * q.depth * (q.lining === 'earth' ? 0.86 : 1);

/** The water's speed along a path at each waypoint (m/s): v = Q / A (continuity), capped at 12. */
export function pathSpeeds(r, water = -0.2) {
  const Q = pathFlow(r, water);
  return pathProfile(r, water).map((q) => Math.min(12, Q / Math.max(0.05, sectionArea(q))));
}

/**
 * The stations along a path for the simulation (sim/river.js), every `step` m: { x, z, tx, tz, half,
 * level, bed, depth, bank (its banks over the water, m), lining, kind } in the terrain's frame (levels m above its base). A step down of
 * the water's level of more than 0.25 m between two stations is a sill the water pours over.
 */
export function pathStations(r, water = -0.2, step = 0.5) {
  const prof = pathProfile(r, water);
  const out = [];
  if (prof.length < 2) return out;
  const L = prof[prof.length - 1].s;
  const n = Math.max(1, Math.ceil(L / step));
  let seg = 0;
  for (let j = 0; j <= n; j++) {
    const s = (L * j) / n;
    while (seg < prof.length - 2 && prof[seg + 1].s < s) seg++;
    const a = prof[seg], b = prof[seg + 1];
    const t = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0;
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const mix = (k) => a[k] + (b[k] - a[k]) * t;
    const q = { x: mix('x'), z: mix('z'), tx: (b.x - a.x) / len, tz: (b.z - a.z) / len, half: mix('width') / 2, level: mix('level'), bed: mix('bed'), depth: mix('depth'), bank: mix('bankHeight'), lining: t < 0.5 ? a.lining : b.lining, kind: 'water' };
    const prev = out[out.length - 1];
    if (prev && prev.level - q.level > 0.25) prev.kind = 'sill';
    out.push(q);
  }
  return out;
}

/**
 * The terrain's water paths as the simulation's rivers (sim/river.js; models/voxelizer.js puts them in
 * the world): { id, name, flow (m³/s), path: { kind, source, mouth, … }, stations: [{ p: [x, level, z],
 * t, kind, bed, half, lining }] } in the terrain's frame. F: the terrain's field (world/gen/terrain/terrain.js
 * terrainField: its ground and its water's level per column, the layer applied). Where a path runs
 * through a pond or a lake (open water wider than it, at its level) its station spans the water
 * there (a pool: the same flow through a wide section, slow); a path with its mouth at the sea runs
 * on a few metres into it.
 */
export function pathRivers(D, F, base = 1, step = 0.5) {
  const out = [];
  const h = F.h;
  const cell = (x, z) => {
    const i = Math.round(x / h + F.hx), k = Math.round(z / h + F.hz);
    return i < 0 || k < 0 || i >= F.nx || k >= F.nz ? -1 : i + F.nx * k;
  };
  const wet = (c, level) => c >= 0 && Number.isFinite(F.fluid[c]) && Math.abs(F.fluid[c] - level) < 0.3 && F.ground[c] < level - 0.05;
  for (const r of D?.rivers ?? []) {
    if ((r.points?.length ?? 0) < 2) continue;
    const st = pathStations(r, D.water ?? -0.2, Math.max(step, h));
    const stations = [];
    for (const q of st) {
      const c = cell(q.x, q.z);
      // (on the voxels' top: the water fills its columns to a whole layer)
      const level = Math.round((c >= 0 && Number.isFinite(F.fluid[c]) ? F.fluid[c] : base + q.level) / h) * h;
      // (open water across it, wider than the path: a pond it runs through)
      const nx = -q.tz, nz = q.tx;
      const reach = (sgn) => {
        let d = 0;
        for (let e = q.half; e < 40; e += h) {
          if (!wet(cell(q.x + nx * e * sgn, q.z + nz * e * sgn), level)) break;
          d = e;
        }
        return d;
      };
      const a = reach(1), b = reach(-1);
      const pool = Math.min(a, b) > q.half + 1.5;
      const off = pool ? (a - b) / 2 : 0;
      const bed = Math.min(base + q.bed, c >= 0 ? F.ground[c] : Infinity);
      stations.push({ p: [q.x + nx * off, level, q.z + nz * off], t: [q.tx, 0, q.tz], kind: pool ? 'pool' : q.kind, bed, half: pool ? (a + b) / 2 : q.half, bank: q.bank, lining: q.lining });
    }
    if (r.mouth === 'sea' && stations.length) {
      const L = stations[stations.length - 1];
      for (let j = 1; j <= 4; j++) stations.push({ ...L, p: [L.p[0] + L.t[0] * j, L.p[1], L.p[2] + L.t[2] * j], kind: 'sea' });
    }
    out.push({ id: r.id, name: r.name, flow: pathFlow(r, D.water ?? -0.2), path: { kind: r.kind, source: r.source, sourceArea: r.sourceArea, mouth: r.mouth, mouthArea: r.mouthArea, bankWidth: r.bankWidth ?? PATH_KIND_DEFAULTS[r.kind]?.bankWidth ?? 1 }, stations });
  }
  return out;
}

/**
 * A terrain's water paths put in the world again (the Terrain editor laid its ground again in place,
 * world/gen/terrain/terrainRebuild.js): its rivers (owner oi) replaced by these, moved to its origin o [x, y, z]
 * (a taken-over terrain is never turned).
 */
export function pathRiversToWorld(world, list, o, oi) {
  const keep = (world.rivers ?? []).filter((r) => r.owner !== oi);
  const mine = list.map((rv) => ({ ...rv, owner: oi, stations: rv.stations.map((s) => ({ ...s, p: [o[0] + s.p[0], o[1] + s.p[1], o[2] + s.p[2]], t: s.t.slice(), bed: o[1] + s.bed })) }));
  world.rivers = [...keep, ...mine];
  return mine;
}
