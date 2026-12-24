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
 *     hand: { outside: [[t, w]], inside: [[t, w]] } (FEAT-260: how much his hand is on the door's outside
 *           and inside handle, 0..1: sim/occupants.js puts it there, on the door as it swings),
 *     end: 'in' | 'out' | null (seated at the end, or out), cues: [audio/cues.js cue] }
 *   The values between keys are eased (smoothstep), so a door swings as a door does. '@door' is the
 *   door of the seat being got into (its side, front or back: doorFor); '@hatch' its hatch.
 */
import { normalizeCues, normalizeAudio, fireCues } from '../audio/cues.js';
import { rigFile } from './rigFiles.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/* ------------------------------------------------------------------ the rigs */
/**
 * The rigs: what each kind's moving parts are — the rig file's (public/examples/rigs/parts.rig.json,
 * each rig's `parts`, attached to its 📦 object). A hinge turns its pivot about its axis to its value
 * (rad, signed: the way it opens), a slide moves it along its axis by its value (m, signed). The
 * car's front doors are its mesh's (rig/vehicleMeshes.js buildCarMesh), its back doors, boot and
 * bonnet panels over it; the SUV's are its mesh's own (rig/suvMesh.js parts); the helicopter's
 * sliding doors its mesh's (render/heliMesh.js); the jet's canopy its mesh's; the rest are panels
 * the Rig puts on (rig/partsRig.js).
 */
const PARTS_FILE = rigFile('parts');
export const RIGS = Object.fromEntries(
  Object.entries(PARTS_FILE.rigs).map(([k, r]) => [k, { label: r.label, ...(r.world ? { world: true } : {}), dims: r.dims, parts: r.parts }]),
);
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
export const DEFAULT_SEAT = Object.fromEntries(RIG_PART_KINDS.filter((k) => PARTS_FILE.rigs[k].seat).map((k) => [k, PARTS_FILE.rigs[k].seat]));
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
  // (o.sx: where the door's opening has him stand, FEAT-260 sim/carDoors.js standX)
  const sx = o.sx ?? (k === 'tank' ? Math.max(-1.6, Math.min(1.6, at[0])) : at[0] - 0.15);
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
  // (how fast he turns from the way he walked up to the clip's first heading, rad/s: FEAT-299, sim/boarding.js)
  if (c.approachTurn != null && Number.isFinite(+c.approachTurn)) o.approachTurn = clamp(+c.approachTurn, 0.5, 20);
  // (named stretches of it: the world's code and tests follow the phases of getting in by them)
  // (the hand on the door's handles, FEAT-260)
  if (c.hand && typeof c.hand === 'object') {
    o.hand = {};
    for (const k of ['outside', 'inside']) {
      const T = tkeys(c.hand[k], L).map(([t, v]) => [t, clamp(v, 0, 1)]);
      if (T.length) o.hand[k] = T;
    }
  }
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
 * '@door'), the person's w, up and turn, his figure clip and phase, his hand on the door's handles. at: the seat
 * (vehicle frame); door: the seat's door when the vehicle says which (FEAT-260 sim/carDoors.js: a shaped car's, a
 * part of its body; its value then its openness, unless the rig has the part).
 */
export function samplePartClip(c, t, at = DEFAULT_SEAT[c.kind] ?? [0, 0, -1], door = null) {
  const tt = clamp(t, 0, c.length);
  const parts = {}, open = {};
  for (const [k, K] of Object.entries(c.parts)) {
    const own = door && k === '@door';
    const id = own ? door : trackPart(c.kind, k, at);
    const P = id && partDef(c.kind, id);
    if (!P && !own) continue;
    open[id] = clamp(evalTrack(K, tt), 0, 1);
    parts[id] = P ? partValue(P, open[id]) : open[id];
  }
  const person = c.person ? { w: evalTrack(c.person.w, tt), up: evalTrack(c.person.up, tt), turn: evalTrack(c.person.turn, tt) } : null;
  const hand = c.hand ? { outside: c.hand.outside ? evalTrack(c.hand.outside, tt) : 0, inside: c.hand.inside ? evalTrack(c.hand.inside, tt) : 0 } : null;
  return { t: tt, parts, open, person, pose: poseAt(c, tt), hand };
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
const PART_T = PARTS_FILE.defaults?.openTime ?? { hinge: 0.9, slide: 1.1 };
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
// (the boarding clips are the rig file's: each rig's `boarding`; the car's as sim/occupants.js had them in
// code, BOARD and ALIGHT: the same times, the same door)
const BOARDING = Object.fromEntries(RIG_PART_KINDS.filter((k) => PARTS_FILE.rigs[k].boarding).map((k) => [k, PARTS_FILE.rigs[k].boarding]));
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
