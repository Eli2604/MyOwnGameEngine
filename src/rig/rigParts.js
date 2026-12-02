/**
 * Rigged parts (PLAN3 DA): the moving parts of vehicles and of the world's doors and gates, each on a
 * pivot, about an axis, within its limits, and the clips that move them (open, close) and the
 * two-actor clips of a person and a vehicle part together (getting in and out, climbing into a
 * tank's hatch, boarding a boat over its side, getting into a helicopter). Pure data and maths, no
 * three.js: the Rig draws them (rig/partsRig.js), the world plays them (sim/boarding.js: the AI and
 * the player get in and out with them; render/doors.js swings a door by its clip).
 *
 * A part (RIGS[kind].parts[id]):
 *   { label, type: 'hinge' | 'slide', axis: 'x'|'y'|'z' (in the vehicle's frame: x forward, y up,
 *     z to its right), min, max (its limits: rad for a hinge, m for a slide), closed, open (its
 *     value shut and fully open, signed: the way it turns or runs; within the limits),
 *     pivot: [x, y, z] (where it turns, in the vehicle frame), size, at (a panel's size and its
 *     centre from the pivot, for the Rig where the mesh has no such part), node (the mesh's own part:
 *     'door:0', 'suv:doorFL', 'heli:L', 'jet:canopy') }
 *
 * A part clip (partClip):
 *   { id, label, kind (the rig), length (s), loop: false,
 *     parts: { partId | '@door' | '@hatch': [[t (s), v (0 shut .. 1 open)]] },
 *     person: { w: [[t, v]] (0 at the stand outside .. 1 in the seat), up: [[t, m]] (over that line:
 *               a climb), turn: [[t, v]] (0 facing in, 1 along the vehicle, 2 facing out) } | null,
 *     poses: [[t, figure clip]] (each played from its key to the next),
 *     end: 'in' | 'out' | null (seated at the end, or out), cues: [audio/cues.js cue] }
 *   The values between keys are eased (smoothstep), so a door swings as a door does. '@door' is the
 *   door of the seat being got into (its side, front or back: doorFor); '@hatch' its hatch.
 */
import { normalizeCues, normalizeAudio, fireCues } from '../audio/cues.js';

const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/* ------------------------------------------------------------------ the rigs */
const hinge = (label, axis, open, pivot, o = {}) => {
  const closed = o.closed ?? 0;
  return { label, type: 'hinge', axis, min: Math.min(closed, open), max: Math.max(closed, open), closed, open, pivot, ...o };
};
const slide = (label, axis, open, pivot, o = {}) => ({ label, type: 'slide', axis, min: Math.min(0, open), max: Math.max(0, open), closed: 0, open, pivot, ...o });
const door4 = (L = 4.4, W = 1.8, pre = '') => {
  const fx = 0.2 * L - 0.03, rx = -0.3 * L + 1.0, H = 0.62;
  return {
    doorFL: hinge('Front door (left)', 'y', -66 * D2R, [fx, 0, -W / 2 - 0.02], { size: [1.0, H, 0.04], at: [-0.5, 0.62, 0], node: pre + 'doorFL' }),
    doorFR: hinge('Front door (right)', 'y', 66 * D2R, [fx, 0, W / 2 + 0.02], { size: [1.0, H, 0.04], at: [-0.5, 0.62, 0], node: pre + 'doorFR' }),
    doorRL: hinge('Rear door (left)', 'y', -62 * D2R, [rx, 0, -W / 2 - 0.02], { size: [0.9, H, 0.04], at: [-0.45, 0.62, 0], node: pre + 'doorRL' }),
    doorRR: hinge('Rear door (right)', 'y', 62 * D2R, [rx, 0, W / 2 + 0.02], { size: [0.9, H, 0.04], at: [-0.45, 0.62, 0], node: pre + 'doorRR' }),
  };
};
/**
 * The rigs: what each kind's moving parts are. A hinge turns its pivot about its axis to its value
 * (rad, signed: the way it opens), a slide moves it along its axis by its value (m, signed). The
 * car's front doors are its mesh's (rig/vehicleMeshes.js buildCarMesh), its back doors, boot and
 * bonnet panels over it; the SUV's are its mesh's own (rig/suvMesh.js parts); the helicopter's
 * sliding doors its mesh's (render/heliMesh.js); the jet's canopy its mesh's; the rest are panels
 * the Rig puts on (rig/partsRig.js).
 */
export const RIGS = {
  car: {
    label: 'Car', dims: [4.4, 1.45, 1.8],
    parts: {
      ...door4(4.4, 1.8, 'car:'),
      boot: hinge('Boot', 'z', -70 * D2R, [-1.55, 0.98, 0], { size: [0.6, 0.04, 1.5], at: [-0.3, 0, 0] }),
      bonnet: hinge('Bonnet', 'z', 55 * D2R, [0.75, 0.9, 0], { size: [1.35, 0.04, 1.55], at: [0.68, 0, 0] }),
    },
  },
  suv: {
    label: 'SUV', dims: [4.6, 1.8, 1.95],
    parts: {
      ...door4(4.6, 1.95, 'suv:'),
      bonnet: hinge('Bonnet', 'z', 0.8, [1.1, 1.05, 0], { node: 'suv:bonnet' }),
      tailgate: hinge('Tailgate', 'z', -1.25, [-2.2, 1.7, 0], { node: 'suv:tailgate' }),
    },
  },
  van: {
    label: 'Van', dims: [5.2, 2.3, 2.0],
    parts: {
      doorFL: hinge('Cab door (left)', 'y', -70 * D2R, [1.75, 0, -1.02], { size: [0.95, 1.05, 0.04], at: [-0.48, 1.0, 0] }),
      doorFR: hinge('Cab door (right)', 'y', 70 * D2R, [1.75, 0, 1.02], { size: [0.95, 1.05, 0.04], at: [-0.48, 1.0, 0] }),
      doorSlide: slide('Sliding door (right)', 'x', -1.05, [0.6, 0.02, 1.05], { size: [1.1, 1.55, 0.04], at: [-0.55, 1.05, 0.03] }),
      rearL: hinge('Rear door (left)', 'y', -100 * D2R, [-2.6, 0, -1.0], { size: [0.04, 1.7, 1.0], at: [0, 1.15, 0.5] }),
      rearR: hinge('Rear door (right)', 'y', 100 * D2R, [-2.6, 0, 1.0], { size: [0.04, 1.7, 1.0], at: [0, 1.15, -0.5] }),
      ramp: hinge('Loading ramp', 'z', 16 * D2R, [-2.64, 0.35, 0], { closed: -90 * D2R, size: [1.3, 0.05, 1.6], at: [-0.65, 0, 0] }),
      bonnet: hinge('Bonnet', 'z', 50 * D2R, [1.85, 1.08, 0], { size: [0.75, 0.04, 1.8], at: [0.38, 0, 0] }),
    },
  },
  tank: {
    label: 'Tank', dims: [7.7, 2.6, 3.7],
    parts: {
      hatchCmdr: hinge("Commander's hatch", 'z', 105 * D2R, [-0.65, 2.28, -0.65], { size: [0.62, 0.06, 0.62], at: [0.31, 0, 0], round: true }),
      hatchLoader: hinge("Loader's hatch", 'x', -105 * D2R, [-0.4, 2.28, 0.32], { size: [0.6, 0.06, 0.55], at: [0, 0, 0.28], round: true }),
      hatchDriver: slide("Driver's hatch", 'z', 0.6, [2.35, 1.72, 0], { size: [0.6, 0.06, 0.6], at: [0, 0, 0], round: true }),
    },
  },
  helicopter: {
    label: 'Helicopter', dims: [12, 3.6, 2.4],
    parts: {
      doorL: slide('Cabin door (left)', 'x', -1.45, [0, 0, 0], { node: 'heli:L' }),
      doorR: slide('Cabin door (right)', 'x', -1.45, [0, 0, 0], { node: 'heli:R' }),
    },
  },
  boat: {
    label: 'Boat', dims: [4.8, 1.4, 1.84],
    parts: {
      gunwaleStep: hinge('Gunwale step (starboard)', 'x', 175 * D2R, [-0.9, 0.57, 0.93], { size: [0.5, 0.04, 0.32], at: [0, 0, -0.16] }),
      ladder: hinge('Boarding ladder (stern)', 'z', 170 * D2R, [-2.45, 0.6, -0.45], { closed: -90 * D2R, size: [0.06, 1.2, 0.36], at: [0, 0.6, 0], ladder: true }),
      cabinDoor: slide('Cabin door', 'z', 0.45, [-0.21, 0.4, -0.2], { size: [0.04, 0.6, 0.45], at: [0, 0.3, 0] }),
    },
  },
  jet: {
    label: 'Jet', dims: [17.4, 4.5, 11.2],
    parts: { canopy: hinge('Canopy', 'z', 38 * D2R, [2.5, 2.25, 0], { node: 'jet:canopy' }) },
  },
  door: { label: 'Door (hinged)', world: true, dims: [1.0, 2.1, 0.06], parts: { leaf: hinge('Door leaf', 'y', 95 * D2R, [-0.5, 0, 0], { size: [1.0, 2.05, 0.05], at: [0.5, 1.03, 0] }) } },
  doorSliding: { label: 'Door (sliding)', world: true, dims: [1.2, 2.1, 0.06], parts: { leaf: slide('Door leaf', 'x', -1.15, [0, 0, 0.04], { size: [1.2, 2.05, 0.04], at: [0, 1.03, 0] }) } },
  doorDouble: {
    label: 'Door (double)', world: true, dims: [1.8, 2.1, 0.06],
    parts: {
      leafL: hinge('Left leaf', 'y', 92 * D2R, [-0.9, 0, 0], { size: [0.9, 2.05, 0.05], at: [0.45, 1.03, 0] }),
      leafR: hinge('Right leaf', 'y', -92 * D2R, [0.9, 0, 0], { size: [0.9, 2.05, 0.05], at: [-0.45, 1.03, 0] }),
    },
  },
  gate: { label: 'Gate (barrier arm)', world: true, dims: [4.2, 1.2, 0.3], parts: { arm: hinge('Barrier arm', 'z', 82 * D2R, [-2.0, 1.0, 0], { size: [4.0, 0.1, 0.1], at: [2.0, 0, 0] }) } },
};
export const RIG_PART_KINDS = Object.keys(RIGS);
/** The vehicles among them (the rest are the world's doors and gates). */
export const VEHICLE_PART_KINDS = RIG_PART_KINDS.filter((k) => !RIGS[k].world);

/* ------------------------------------------------------------------ the library: limits and clips edited in the Rig */
const KEY = 'fireSim.partClips';
let LIB = { clips: {}, limits: {} };
export const partLibrary = () => LIB;
export function emptyPartLibrary() {
  return { clips: {}, limits: {} };
}
/** The library as it is kept: edited clips (by id, over the built-in ones) and limits (kind → part → [min, max]). */
export function normalizePartLibrary(L = {}) {
  const o = emptyPartLibrary();
  for (const c of Object.values(L?.clips ?? {})) {
    if (!c?.id || !RIGS[c.kind]) continue;
    o.clips[c.id] = normalizePartClip(c);
  }
  for (const [k, P] of Object.entries(L?.limits ?? {})) {
    if (!RIGS[k]) continue;
    for (const [id, m] of Object.entries(P ?? {})) {
      if (!RIGS[k].parts[id] || !Array.isArray(m)) continue;
      (o.limits[k] ??= {})[id] = [num(m[0], 0), num(m[1], 0)].sort((a, b) => a - b);
    }
  }
  return o;
}
export function loadPartLibrary(storage = globalThis.localStorage) {
  try {
    LIB = normalizePartLibrary(JSON.parse(storage?.getItem(KEY) ?? '{}'));
  } catch {
    LIB = emptyPartLibrary();
  }
  return LIB;
}
export function savePartLibrary(lib = LIB, storage = globalThis.localStorage) {
  LIB = normalizePartLibrary(lib);
  try {
    storage?.setItem(KEY, JSON.stringify(LIB));
    return true;
  } catch {
    return false;
  }
}
/** (tests) the library in use. */
export function setPartLibrary(lib) {
  LIB = normalizePartLibrary(lib ?? {});
  return LIB;
}

/** Part id of kind k, its limits as edited in the Rig over its own. */
export function partDef(k, id) {
  const P = RIGS[k]?.parts?.[id];
  if (!P) return null;
  const lim = LIB.limits?.[k]?.[id];
  if (!lim) return P;
  const min = Math.min(lim[0], lim[1]), max = Math.max(lim[0], lim[1]);
  return { ...P, min, max, open: clamp(P.open, min, max), closed: clamp(P.closed, min, max) };
}
/** A part's value (rad or m) held within its limits. */
export const clampPart = (P, v) => clamp(num(v, P.closed), P.min, P.max);
/** Its value at openness u (0 shut, 1 open), within its limits. */
export const partValue = (P, u) => clampPart(P, P.closed + (P.open - P.closed) * clamp(num(u, 0), 0, 1));
/** Its openness (0..1) at value v. */
export const openness = (P, v) => (P.open === P.closed ? 0 : clamp((clampPart(P, v) - P.closed) / (P.open - P.closed), 0, 1));
/**
 * Where a part is drawn at value v (from its pivot): { rot: [x, y, z] } (rad, a hinge: about its axis,
 * by its sign) or { pos: [x, y, z] } (m, a slide: along it). (rig/partsRig.js sets the pivot's rotation
 * or position by it; tests check the limits through it.)
 */
export function partTransform(P, v) {
  const x = clampPart(P, v);
  const k = 'xyz'.indexOf(P.axis);
  const a = [0, 0, 0];
  a[k] = x;
  return P.type === 'hinge' ? { rot: a } : { pos: a };
}

/* ------------------------------------------------------------------ the seats, the door to each */
/** The door (or hatch) of a seat (its local point [x, y, z]) in a vehicle of kind k: the part id. */
export function doorFor(k, at) {
  const side = Math.sign(at?.[2] ?? -1) || -1, front = (at?.[0] ?? 0) > -0.2;
  if (k === 'van') return front && (at?.[0] ?? 0) > 1.0 ? (side < 0 ? 'doorFL' : 'doorFR') : 'doorSlide';
  if (k === 'car' || k === 'suv') return `door${front ? 'F' : 'R'}${side < 0 ? 'L' : 'R'}`;
  if (k === 'helicopter') return side < 0 ? 'doorL' : 'doorR';
  if (k === 'tank') return (at?.[0] ?? 0) > 1.5 ? 'hatchDriver' : side > 0 ? 'hatchLoader' : 'hatchCmdr';
  if (k === 'boat') return 'gunwaleStep';
  return Object.keys(RIGS[k]?.parts ?? {})[0] ?? null;
}
/** The track's part for a seat ('@door', '@hatch': the seat's; else the part named). */
export const trackPart = (k, track, at) => (track[0] === '@' ? doorFor(k, at) : track);
/** The Rig's seat for a boarding clip on its own (the driver's, the commander's, the starboard thwart). */
export const DEFAULT_SEAT = { car: [0.12, 0.48, -0.43], suv: [0.2, 0.6, -0.45], van: [1.2, 0.85, -0.45], tank: [-0.65, 1.15, -0.65], helicopter: [0.6, 0.75, -0.55], boat: [-0.9, 0.3, 0.45], jet: [3.0, 1.4, 0] };
/**
 * The two ends of a person's line in and out, for a seat at `at` (vehicle frame) of a vehicle of
 * kind k (dims [L, H, W]): stand (outside, on the ground, by the door or the side), seat (in it, his
 * hips' point: SEAT_DROP below the seat's own as sim/cars.js has him), side (−1 left, 1 right).
 */
export function anchors(k, at, o = {}) {
  const dims = o.dims ?? RIGS[k]?.dims ?? [4, 1.5, 1.8];
  const side = Math.sign(at[2]) || -1;
  const drop = o.drop ?? (k === 'car' || k === 'suv' || k === 'van' ? 0.45 : 0);
  const W = o.W ?? dims[2];
  const off = k === 'tank' ? 0.7 : k === 'boat' ? 0.75 : k === 'helicopter' ? 0.9 : 0.55;
  const sx = k === 'tank' ? Math.max(-1.6, Math.min(1.6, at[0])) : at[0] - 0.15;
  return { stand: [sx, o.ground ?? 0, side * (W / 2 + off)], seat: [at[0], at[1] - drop, at[2]], side };
}
/** A person's place and heading (vehicle frame: h the angle of his front, 0 forward (+x), +π/2 to its right (+z)) on the line at w, up, turn. */
export function personAt(A, w, up, turn) {
  const p = [0, 1, 2].map((i) => A.stand[i] + (A.seat[i] - A.stand[i]) * w);
  p[1] += up;
  return { p, h: A.side * (Math.PI / 2) * (turn - 1) };
}

/* ------------------------------------------------------------------ clips */
const tkeys = (K, L) =>
  (Array.isArray(K) ? K : [])
    .filter((k) => Array.isArray(k) && k.length >= 2)
    .map((k) => [clamp(num(k[0], 0), 0, L), num(k[1], 0)])
    .sort((a, b) => a[0] - b[0])
    .filter((k, i, A) => i === 0 || k[0] - A[i - 1][0] > 1e-4);
/** A part clip as it is kept (keys in time, in range; openness 0..1). */
export function normalizePartClip(c = {}) {
  const L = clamp(num(c.length, 1), 0.1, 60);
  const o = {
    id: String(c.id ?? 'clip'), label: String(c.label ?? c.id ?? 'clip').slice(0, 80), kind: RIGS[c.kind] ? c.kind : 'car', length: L, loop: !!c.loop,
    two: !!c.person, parts: {}, person: null, poses: [], end: c.end === 'in' || c.end === 'out' ? c.end : null, cues: [],
  };
  const au = normalizeAudio(c.audio);
  if (au) o.audio = au;
  o.cues = normalizeCues(c.cues, L, au ?? {});
  for (const [k, K] of Object.entries(c.parts ?? {})) {
    if (k[0] !== '@' && !RIGS[o.kind].parts[k]) continue;
    const T = tkeys(K, L).map(([t, v]) => [t, clamp(v, 0, 1)]);
    if (T.length) o.parts[k] = T;
  }
  if (c.person) {
    o.person = { w: tkeys(c.person.w, L).map(([t, v]) => [t, clamp(v, 0, 1)]), up: tkeys(c.person.up, L).map(([t, v]) => [t, clamp(v, -3, 4)]), turn: tkeys(c.person.turn, L).map(([t, v]) => [t, clamp(v, 0, 2)]) };
    for (const ch of ['w', 'up', 'turn']) if (!o.person[ch].length) o.person[ch] = [[0, ch === 'w' && o.end === 'out' ? 1 : 0]];
  }
  o.poses = (Array.isArray(c.poses) ? c.poses : []).filter((p) => Array.isArray(p) && typeof p[1] === 'string').map((p) => [clamp(num(p[0], 0), 0, L), p[1].slice(0, 40)]).sort((a, b) => a[0] - b[0]);
  if (c.base) o.base = String(c.base);
  if (c.seatAt != null && Number.isFinite(+c.seatAt)) o.seatAt = clamp(+c.seatAt, 0, L);
  // (named stretches of it: the world's code and tests follow the phases of getting in by them)
  if (Array.isArray(c.phases)) o.phases = c.phases.filter((p) => Array.isArray(p) && typeof p[1] === 'string').map((p) => [clamp(num(p[0], 0), 0, L), p[1].slice(0, 20)]).sort((a, b) => a[0] - b[0]);
  return o;
}
/** A channel's value at t: its keys eased between (smoothstep), held before the first and after the last. */
export function evalTrack(K, t) {
  if (!K?.length) return 0;
  if (t <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) {
    if (t <= K[i][0]) {
      const [t0, v0] = K[i - 1], [t1, v1] = K[i];
      return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0 || 1));
    }
  }
  return K[K.length - 1][1];
}
/** A key at t (one there replaced). Returns the keys. */
export function setTrackKey(K, t, v) {
  const i = K.findIndex((k) => Math.abs(k[0] - t) < 1e-3);
  if (i >= 0) K[i][1] = v;
  else {
    K.push([t, v]);
    K.sort((a, b) => a[0] - b[0]);
  }
  return K;
}
/** The key at t taken out (if there is one and it is not the last). */
export function deleteTrackKey(K, t) {
  const i = K.findIndex((k) => Math.abs(k[0] - t) < 1e-3);
  if (i >= 0 && K.length > 1) K.splice(i, 1);
  return K;
}
/** Every key's time over a clip's tracks (the transport's marks). */
export function keyTimes(c) {
  const s = new Set();
  for (const K of Object.values(c.parts)) for (const k of K) s.add(+k[0].toFixed(3));
  if (c.person) for (const K of Object.values(c.person)) for (const k of K) s.add(+k[0].toFixed(3));
  return [...s].sort((a, b) => a - b);
}
/** The named stretch of the clip at t (its phases; null: none named). */
export function phaseAt(c, t) {
  let n = null;
  for (const [t0, name] of c.phases ?? []) if (t >= t0 - 1e-9) n = name;
  return n;
}
/** The figure clip and its phase at t (the pose key before it, played over its span to the next). */
export function poseAt(c, t) {
  const P = c.poses;
  if (!P.length) return null;
  let i = 0;
  while (i + 1 < P.length && P[i + 1][0] <= t) i++;
  const t0 = P[i][0], t1 = i + 1 < P.length ? P[i + 1][0] : c.length;
  return { clip: P[i][1], u: t1 > t0 ? clamp((t - t0) / (t1 - t0), 0, 1) : 1 };
}
/**
 * A clip at t: each part's value (rad or m, within its limits) by part id (the seat's door for
 * '@door'), the person's w, up and turn, his figure clip and phase. at: the seat (vehicle frame).
 */
export function samplePartClip(c, t, at = DEFAULT_SEAT[c.kind] ?? [0, 0, -1]) {
  const tt = clamp(t, 0, c.length);
  const parts = {}, open = {};
  for (const [k, K] of Object.entries(c.parts)) {
    const id = trackPart(c.kind, k, at);
    const P = id && partDef(c.kind, id);
    if (!P) continue;
    open[id] = clamp(evalTrack(K, tt), 0, 1);
    parts[id] = partValue(P, open[id]);
  }
  const person = c.person ? { w: evalTrack(c.person.w, tt), up: evalTrack(c.person.up, tt), turn: evalTrack(c.person.turn, tt) } : null;
  return { t: tt, parts, open, person, pose: poseAt(c, tt) };
}
/** When the person takes his seat (in: the first time w reaches 1) or leaves it (out: the last time w is 1; or the clip's seatAt); null for a one-actor clip. */
export function seatTime(c) {
  const K = c.person?.w;
  if (!K?.length) return null;
  if (c.seatAt != null) return c.seatAt;
  if (c.end === 'out') {
    let t = 0;
    for (const k of K) if (k[1] >= 0.999) t = k[0];
    return t;
  }
  const k = K.find((q) => q[1] >= 0.999);
  return k ? k[0] : c.length;
}

/* ---------- the built-in clips: each part's open and close; the boarding clips ---------- */
const PART_T = { hinge: 0.9, slide: 1.1 };
const SOUND_OPEN = (k, P) => (k === 'gate' ? 'gateMotor' : RIGS[k].world ? (P.type === 'slide' ? 'slideRun' : 'doorCreak') : k === 'tank' ? 'hatchClang' : P.ladder ? 'ladderRung' : P.type === 'slide' ? 'slideRun' : 'doorOpen');
const SOUND_SHUT = (k, P) => (k === 'tank' ? 'hatchClang' : P.type === 'slide' ? 'slideThud' : 'doorSlam');
function openCloseClips(k) {
  const out = {};
  for (const [id, P] of Object.entries(RIGS[k].parts)) {
    const L = (id === 'ramp' || P.ladder ? 1.6 : PART_T[P.type]) * (k === 'tank' ? 1.3 : k === 'gate' ? 2.6 : 1);
    out[`${k}.${id}.open`] = { id: `${k}.${id}.open`, label: `${RIGS[k].label}: open the ${P.label.toLowerCase()}`, kind: k, length: L, parts: { [id]: [[0, 0], [L, 1]] }, cues: [{ t: 0, sound: SOUND_OPEN(k, P), volume: 0.8 }] };
    out[`${k}.${id}.close`] = { id: `${k}.${id}.close`, label: `${RIGS[k].label}: close the ${P.label.toLowerCase()}`, kind: k, length: L, parts: { [id]: [[0, 1], [L, 0]] }, cues: [{ t: Math.max(0, L - 0.08), sound: SOUND_SHUT(k, P), volume: 0.9 }] };
  }
  return out;
}
// (the car's: as sim/occupants.js had them in code, BOARD and ALIGHT: the same times, the same door)
const CAR_IN = {
  length: 2.95, end: 'in', phases: [[0, 'reach'], [0.5, 'open'], [1.05, 'sit'], [2.15, 'close']],
  parts: { '@door': [[0, 0], [0.5, 0], [1.05, 1], [2.4, 1], [2.9, 0], [2.95, 0]] },
  person: { w: [[0, 0], [1.38, 0], [2.15, 1]], up: [[0, 0]], turn: [[0, 0], [1.38, 0], [2.15, 1]] },
  poses: [[0, 'carEnter'], [2.15, 'carDoorClose'], [2.95, 'carSit']],
  cues: [{ t: 0.5, sound: 'doorOpen', volume: 0.8 }, { t: 0.62, sound: 'doorCreak', volume: 0.5 }, { t: 1.4, sound: 'footstep', volume: 0.7 }, { t: 1.75, sound: 'seatCreak', volume: 0.5 }, { t: 2.86, sound: 'doorSlam', volume: 1 }],
};
const CAR_OUT = {
  length: 2.4, end: 'out', seatAt: 0.6, phases: [[0, 'open'], [0.6, 'out'], [1.7, 'close']],
  parts: { '@door': [[0, 0], [0.2, 0], [0.6, 1], [1.945, 1], [2.33, 0], [2.4, 0]] },
  person: { w: [[0, 1], [0.93, 1], [1.7, 0]], up: [[0, 0]], turn: [[0, 1], [0.6, 1], [1.095, 2], [1.7, 2], [1.98, 0]] },
  poses: [[0, 'carExit']],
  cues: [{ t: 0.2, sound: 'doorOpen', volume: 0.8 }, { t: 1.2, sound: 'footstep', volume: 0.7 }, { t: 1.5, sound: 'footstep', volume: 0.6 }, { t: 2.3, sound: 'doorSlam', volume: 1 }],
};
const START = { t: 0, sound: 'engineStart', volume: 0.9 };
const BOARDING = {
  car: { getIn: { label: 'Car: open the door, step in, sit, close', ...CAR_IN }, getOut: { label: 'Car: open the door, step out, close', ...CAR_OUT }, startUp: { label: 'Car: in the seat, start the engine', length: 2.2, parts: {}, person: { w: [[0, 1]], up: [[0, 0]], turn: [[0, 1]] }, poses: [[0, 'carDrive']], end: 'in', cues: [{ ...START, t: 0.3 }] } },
  suv: { getIn: { label: 'SUV: open the door, step up and in, sit, close', ...CAR_IN }, getOut: { label: 'SUV: open the door, step down and out, close', ...CAR_OUT } },
  van: {
    getIn: {
      label: 'Van: slide the door open, climb in, sit, slide it shut', length: 3.6, end: 'in',
      parts: { '@door': [[0, 0], [0.4, 0], [1.2, 1], [2.8, 1], [3.5, 0]] },
      person: { w: [[0, 0], [1.2, 0], [2.4, 1]], up: [[0, 0], [1.2, 0], [1.7, 0.35], [2.4, 0]], turn: [[0, 0], [1.6, 0], [2.4, 1]] },
      poses: [[0, 'carEnter'], [2.4, 'carDoorClose'], [3.6, 'carSit']],
      cues: [{ t: 0.4, sound: 'slideRun', volume: 0.9 }, { t: 1.5, sound: 'footstep', volume: 0.7 }, { t: 2.8, sound: 'slideRun', volume: 0.7 }, { t: 3.45, sound: 'slideThud', volume: 1 }],
    },
    getOut: {
      label: 'Van: slide the door open, step down, slide it shut', length: 3.2, end: 'out',
      parts: { '@door': [[0, 0], [0.2, 0], [0.9, 1], [2.4, 1], [3.1, 0]] },
      person: { w: [[0, 1], [0.9, 1], [1.9, 0]], up: [[0, 0], [1.3, 0.3], [1.9, 0]], turn: [[0, 1], [0.9, 2], [1.9, 2], [2.3, 0]] },
      poses: [[0, 'carExit']],
      cues: [{ t: 0.2, sound: 'slideRun', volume: 0.9 }, { t: 1.85, sound: 'footstep', volume: 0.8 }, { t: 2.4, sound: 'slideRun', volume: 0.7 }, { t: 3.05, sound: 'slideThud', volume: 1 }],
    },
  },
  tank: {
    getIn: {
      label: "Tank: up onto the hull, open the hatch, climb in, close it", length: 4.2, end: 'in',
      parts: { '@hatch': [[0, 0], [1.6, 0], [2.2, 1], [3.4, 1], [4.1, 0]] },
      // (up onto the hull by its track guard and the turret's side, over the hatch, down into it)
      person: { w: [[0, 0], [0.4, 0], [1.3, 0.45], [2.2, 0.85], [3.2, 1]], up: [[0, 0], [0.4, 0], [1.3, 1.35], [2.2, 1.45], [3.2, 0]], turn: [[0, 0], [1.3, 0], [2.2, 1]] },
      poses: [[0, 'stairsUp'], [1.3, 'crouch'], [2.2, 'tankHatch'], [3.2, 'crouch'], [4.2, 'tankHatch']],
      cues: [{ t: 0.5, sound: 'ladderRung', volume: 0.8 }, { t: 0.9, sound: 'ladderRung', volume: 0.8 }, { t: 1.3, sound: 'footstepMetal', volume: 0.9 }, { t: 1.7, sound: 'hatchClang', volume: 0.7 }, { t: 4.05, sound: 'hatchClang', volume: 1 }, { t: 4.15, sound: 'engineStart', volume: 0.6 }],
    },
    getOut: {
      label: 'Tank: open the hatch, climb out, down off the hull', length: 3.8, end: 'out',
      parts: { '@hatch': [[0, 0], [0.2, 0], [0.8, 1], [3.0, 1], [3.7, 0]] },
      person: { w: [[0, 1], [0.8, 1], [1.7, 0.85], [2.6, 0.45], [3.5, 0]], up: [[0, 0], [0.8, 0], [1.7, 1.45], [2.6, 1.35], [3.5, 0]], turn: [[0, 1], [1.7, 1], [2.6, 2]] },
      poses: [[0, 'crouch'], [1.7, 'stairsDown'], [3.5, 'idle']],
      cues: [{ t: 0.25, sound: 'hatchClang', volume: 0.8 }, { t: 1.8, sound: 'footstepMetal', volume: 0.9 }, { t: 2.9, sound: 'ladderRung', volume: 0.7 }, { t: 3.45, sound: 'footstep', volume: 0.9 }, { t: 3.65, sound: 'hatchClang', volume: 0.9 }],
    },
  },
  helicopter: {
    getIn: {
      label: 'Helicopter: slide the door back, step up on the skid, in, sit, slide it shut', length: 3.4, end: 'in',
      parts: { '@door': [[0, 0], [0.3, 0], [1.1, 1], [2.7, 1], [3.3, 0]] },
      person: { w: [[0, 0], [1.1, 0], [1.6, 0.45], [2.5, 1]], up: [[0, 0], [1.1, 0], [1.6, 0.45], [2.5, 0]], turn: [[0, 0], [1.8, 0], [2.5, 1]] },
      poses: [[0, 'walk'], [1.1, 'stairsUp'], [1.9, 'crouch'], [2.5, 'deskSit']],
      cues: [{ t: 0.3, sound: 'slideRun', volume: 0.9 }, { t: 1.05, sound: 'slideThud', volume: 0.7 }, { t: 1.55, sound: 'footstepMetal', volume: 0.8 }, { t: 2.3, sound: 'seatCreak', volume: 0.5 }, { t: 2.7, sound: 'slideRun', volume: 0.7 }, { t: 3.25, sound: 'slideThud', volume: 0.9 }],
    },
    getOut: {
      label: 'Helicopter: slide the door open, out over the skid, down, slide it shut', length: 3.0, end: 'out',
      parts: { '@door': [[0, 0], [0.5, 1], [2.3, 1], [2.9, 0]] },
      person: { w: [[0, 1], [0.6, 1], [1.4, 0.45], [2.0, 0]], up: [[0, 0], [1.4, 0.45], [2.0, 0]], turn: [[0, 1], [0.9, 2]] },
      poses: [[0, 'crouch'], [1.4, 'stairsDown'], [2.0, 'idle']],
      cues: [{ t: 0.05, sound: 'slideRun', volume: 0.8 }, { t: 1.35, sound: 'footstepMetal', volume: 0.8 }, { t: 1.95, sound: 'footstep', volume: 0.9 }, { t: 2.85, sound: 'slideThud', volume: 0.9 }],
    },
  },
  boat: {
    board: {
      label: 'Boat: over the side by the gunwale step, sit', length: 3.0, end: 'in',
      parts: { gunwaleStep: [[0, 0], [0.5, 1], [2.4, 1], [3.0, 0]] },
      person: { w: [[0, 0], [0.6, 0], [1.3, 0.45], [2.1, 1]], up: [[0, 0], [0.6, 0], [1.3, 0.55], [2.1, 0]], turn: [[0, 0], [1.3, 0], [2.1, 1]] },
      poses: [[0, 'walk'], [0.6, 'stairsUp'], [1.3, 'crouch'], [2.1, 'boatSit']],
      cues: [{ t: 0.4, sound: 'woodKnock', volume: 0.6 }, { t: 1.25, sound: 'footstep', volume: 0.8 }, { t: 1.4, sound: 'hullSlap', volume: 0.6 }, { t: 2.0, sound: 'seatCreak', volume: 0.5 }],
    },
    leave: {
      label: 'Boat: up, over the side by the step, ashore', length: 2.8, end: 'out',
      parts: { gunwaleStep: [[0, 0], [0.4, 1], [2.4, 1], [2.8, 0]] },
      person: { w: [[0, 1], [0.5, 1], [1.3, 0.45], [2.1, 0]], up: [[0, 0], [1.3, 0.55], [2.1, 0]], turn: [[0, 1], [0.8, 2]] },
      poses: [[0, 'crouch'], [1.3, 'stairsDown'], [2.1, 'idle']],
      cues: [{ t: 1.25, sound: 'hullSlap', volume: 0.6 }, { t: 2.05, sound: 'footstep', volume: 0.9 }],
    },
    climbAboard: {
      label: 'Boat: from the water up the ladder, aboard', length: 4.0, end: 'in',
      parts: { ladder: [[0, 0], [0.8, 1], [3.4, 1], [4.0, 0]] },
      person: { w: [[0, 0], [0.9, 0.15], [2.4, 0.55], [3.3, 1]], up: [[0, -1.3], [0.9, -1.2], [2.4, 0.55], [3.3, 0]], turn: [[0, 0], [2.4, 0], [3.3, 1]] },
      poses: [[0, 'treadWater'], [0.9, 'stairsUp'], [2.4, 'crouch'], [3.3, 'boatSit']],
      cues: [{ t: 0.1, sound: 'splash', volume: 0.7 }, { t: 0.75, sound: 'ladderRung', volume: 0.8 }, { t: 1.4, sound: 'ladderRung', volume: 0.8 }, { t: 1.9, sound: 'ladderRung', volume: 0.8 }, { t: 2.5, sound: 'splash', volume: 0.4 }],
      seat: 'stern',
    },
  },
};
/** The built-in clips (open and close of every part, the boarding clips), normalized once. */
let BUILTIN = null;
export function builtinPartClips() {
  if (BUILTIN) return BUILTIN;
  BUILTIN = {};
  for (const k of RIG_PART_KINDS) {
    for (const c of Object.values(openCloseClips(k))) BUILTIN[c.id] = normalizePartClip(c);
    for (const [n, c] of Object.entries(BOARDING[k] ?? {})) BUILTIN[`${k}.${n}`] = normalizePartClip({ ...c, id: `${k}.${n}`, kind: k });
  }
  return BUILTIN;
}
/** A clip by id: the one edited and saved in the Rig, else the built-in (null: none). */
export function partClip(id) {
  return LIB.clips[id] ?? builtinPartClips()[id] ?? null;
}
/** The clips of a rig kind (built-in and saved ones), boarding clips first. */
export function clipsOf(k) {
  const all = { ...builtinPartClips(), ...LIB.clips };
  return Object.values(all).filter((c) => c.kind === k).sort((a, b) => (b.two - a.two) || a.id.localeCompare(b.id));
}
/** The boarding clip a vehicle kind uses getting in (dir 'in') or out ('out'), by kind's name. */
export function boardingClip(k, dir = 'in') {
  const kk = k === 'heli' ? 'helicopter' : k;
  const n = kk === 'boat' ? (dir === 'in' ? 'board' : 'leave') : dir === 'in' ? 'getIn' : 'getOut';
  return partClip(`${kk}.${n}`);
}
/* ---------- the world's doors and gates on their clips (render/doors.js, render/gates.js) ---------- */
/** The rig of a world door (sim/doors.js: the model's prim doorRig 'hinged' | 'sliding' | 'double'). */
export const doorRigOf = (d) => (d?.rig === 'sliding' || d?.style === 'sliding' ? 'doorSliding' : d?.rig === 'double' ? 'doorDouble' : 'door');
/** The time into clip c at which track K is nearest to openness u (where a swing starts from, part way). */
function timeAt(c, K, u) {
  let best = 0, bd = Infinity;
  for (let i = 0; i <= 32; i++) {
    const t = (c.length * i) / 32, d = Math.abs(evalTrack(K, t) - u);
    if (d < bd - 1e-9) (bd = d), (best = t);
  }
  return best;
}
/**
 * A world door of rig k following its open and close clips (the Rig's: edited there, their sound
 * cues and all): S its state (kept by the caller), on by dt towards open (true / false). A change
 * starts the clip from where the door is. Returns its openness (0 shut .. 1 open); cues at `at`.
 */
export function doorSwing(S, k, open, dt, at = null) {
  const leaf = Object.keys(RIGS[k]?.parts ?? {})[0];
  if (!leaf) return 0;
  if (S.open === undefined) {
    // (as it was when the world was made: no swing, no sound)
    S.open = !!open;
    S.u = open ? 1 : 0;
    return S.u;
  }
  if (S.open !== !!open) {
    S.open = !!open;
    S.clip = partClip(`${k}.${leaf}.${open ? 'open' : 'close'}`);
    const K = S.clip?.parts[leaf];
    S.t = K ? timeAt(S.clip, K, S.u ?? 0) : 0;
    S.fresh = true;
  }
  const c = S.clip, K = c?.parts[leaf];
  if (!K) return S.u ?? 0;
  const t0 = S.t;
  S.t = Math.min(c.length, S.t + dt);
  if (S.t > t0 || S.fresh) fireCues(c, S.fresh && t0 === 0 ? -1 : t0, S.t, { at, loops: false });
  S.fresh = false;
  S.u = clamp(evalTrack(K, S.t), 0, 1);
  return S.u;
}
/** A barrier gate's arm at the sim's progress gt (0 down .. 1 up: sim/gates.js): its openness by the gate's clip. */
export function gateOpenness(gt) {
  const c = partClip('gate.arm.open');
  const K = c?.parts.arm;
  return K ? clamp(evalTrack(K, clamp(gt, 0, 1) * c.length), 0, 1) : gt;
}

/** Is clip id edited (saved over the built-in) in the Rig? */
export const isPartClipEdited = (id) => !!LIB.clips[id] && !!builtinPartClips()[id];
