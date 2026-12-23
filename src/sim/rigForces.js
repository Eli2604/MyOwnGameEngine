import { resolveImpact } from './ballistics.js';

/**
 * Forces from a rig's animation (FEAT-201, PLAN3 GV `rigForces`): where an animation pushes on something, the
 * rig file says so, and the physics takes it from there. No creature or machine codes its own push.
 *
 * In a rig of a rig file (rig/rigFiles.js, `fireSim.rigEvents` v1), two tables beside its joints and clips:
 *
 *   contacts: { <id>: {
 *       bone | zone | joint,   what it is on (a bone of its skeleton, one of its hit zones, a joint of the file)
 *       u,                     along a chain (0 its root, 1 its tip: a part of a tail, an arm's sucker)
 *       at: [x, y, z],         offset (m) in that frame
 *       shape,                 box [width, height, depth] | sphere [r] | disc [r, thick] | capsule [r, length] | patch [width, length]
 *       size,                  the shape's sizes (m)
 *       area,                  m² it presses with (else its shape's face: shapeArea)
 *       mass,                  kg behind it in a strike (a foot 8, a hand 3); a grip's hold
 *       mu,                    its friction (a sucker's, a tyre's: what a grip or a drive holds with)
 *       material,              what it is made of ('scales', 'flesh', 'boot', 'steel', 'rubber': the impact's sound)
 *       scale: 'k',            its sizes × the rig's scale k (area × k², mass × k³)
 *       min, minVoxels }       the least patch it presses on a structure ([w, h, d] m, or in voxels): the ram's face
 *   forces: { <clip id>: { length (s), loop, tracks: [
 *       { contact, kind: 'push' | 'pull' | 'grip', dir: [x, y, z] (the rig's frame), keys: [[t, N], …], from, to },
 *       { contact, kind: 'lift', dir, keys: [[t, N], …] }  (a wing's or a rotor's lift on the air: a clip played by its
 *         beat's phase, the rig's `flight` block saying how it flies: sim/flightEnv.js, FEAT-179)
 *       { contact, kind: 'push', by: <joint> }  (a part a motor of the clip swings: its torque at the part's lever)
 *       { contact, kind: 'strike', keys: [[t, m/s]] (the moment it lands and its speed), contact time },
 *       { contact, kind: 'ram', share, mass (kg × k³: the body behind it at the rig's own speed) },
 *       { joint, kind: 'motor', maxTorque (N·m), arm (m), keys: [[t, rad/s]] (the speed it drives at),
 *         mass, inertia, body (a swung part: ½ I ω² of its share of the weight) } ] } }
 *
 * The physics (this module: pure, no world, no three.js, no allocation in the step):
 *
 *   compileRigForces(rig, { k })          the tables made ready (typed keys, contacts' areas and faces at scale k)
 *   sampleRigForces(R, clip, t0, t1)      the tracks at a time (strikes: those landing in (t0, t1]) → R.samples, n
 *   pressure = force / area               (Pa) on each contact
 *   answerBody(F, body, out)              the other body's answer by its mass and friction: held, slid, lifted
 *   answerSolid(pressure, cls)            crushed or not: the pressure against the stuff's strength (CRUSH)
 *   answerSheet(F, rim, strength)         a sheet (a sail, a cloth, a skin) torn or not: the force over the rim it
 *                                          presses round (contactRim), N/m, against the sheet's strength (N/m)
 *   answerMotor(track, load, ω, out)      a joint motor against its load: driven at its speed, slowed, or stalled
 *   strikeOutcome(sample, cls, d, n)      a strike through the one impact model (ballistics.js resolveImpact)
 *   stepRigForces(R, clip, t0, t1, world) the loop: each active contact posed, what it touches found, the answer applied
 *                                          (world: { pose, touch, apply }: the caller's; rigForceSinks.js has the
 *                                          simulation's: a ram into what is built, a blow on a man)
 *   chainPointStep, chainLengths          a chain of points moved by its forces (its muscle to its goals, its weight,
 *                                          the drag; its lengths): the kraken's arms (sim/kraken.js armMove)
 *
 * The cases on it: the dragon's walls (ai/dragonWalls.js: its chest's charge, its weight coming down, its tail's
 * sweep), the close combat's strikes and kicks (sim/closeCombat.js landClose: the fist's and the foot's contact).
 * docs/engine/physics-and-sound.md has the API for the rest (the kraken's grip, the cranes' lifts, a vehicle's push).
 */

export const CONTACT_SHAPES = ['box', 'sphere', 'disc', 'capsule', 'patch'];
export const FORCE_KINDS = ['push', 'pull', 'grip', 'strike', 'ram', 'motor', 'lift'];
export const G = 9.81;

/** The crushing strength of a stuff (Pa: the pressure over which a contact breaks into it), by ballistic class. */
export const CRUSH = {
  steel: 2.5e8, metal: 1e8, concrete: 3e7, stone: 8e7, brick: 1.5e7, wood: 6e6, glass: 5e7, earth: 3e5, sand: 2e5,
  water: Infinity, waterShot: Infinity, flesh: 1e6, soft: 2e5, hide: 2e7, polymer: 6e7,
};

const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const vec3 = (v, d = [0, 0, 0]) => (Array.isArray(v) && v.length >= 3 ? [num(v[0]), num(v[1]), num(v[2])] : d.slice());

/** The area (m²) a shape presses with: a box's face, a ball's or a disc's circle, a capsule's side, a patch. */
export function shapeArea(shape, size = []) {
  const a = num(size[0]), b = num(size[1]);
  if (shape === 'sphere' || shape === 'disc') return Math.PI * a * a;
  if (shape === 'capsule') return 2 * a * b;
  return a * b; // (box: width × height; patch: width × length)
}

/** A contact as a file has it, checked and filled in. */
export function normalizeContact(id, c = {}) {
  const shape = CONTACT_SHAPES.includes(c.shape) ? c.shape : 'box';
  const size = Array.isArray(c.size) ? c.size.map((x) => num(x)) : [0.1, 0.1, 0.1];
  // (what else the file says of it is kept: a limb it is, a note)
  const out = { ...c, id: String(c.id ?? id), shape, size };
  for (const k of ['bone', 'zone', 'joint', 'material']) if (c[k] != null && c[k] !== '') out[k] = String(c[k]);
  if (c.u != null) out.u = num(c.u);
  if (c.at) out.at = vec3(c.at);
  out.area = c.area != null && num(c.area) > 0 ? num(c.area) : shapeArea(shape, size);
  if (c.mass != null) out.mass = num(c.mass);
  if (c.mu != null) out.mu = num(c.mu);
  if (c.scale === 'k') out.scale = 'k';
  if (c.min) out.min = vec3(c.min);
  if (c.minVoxels) out.minVoxels = vec3(c.minVoxels);
  if (c.contact != null) out.contact = num(c.contact);
  if (c.note) out.note = String(c.note);
  return out;
}
/** A force track as a file has it, checked. */
export function normalizeTrack(t = {}) {
  const kind = FORCE_KINDS.includes(t.kind) ? t.kind : 'push';
  const out = { ...t, kind };
  if (kind !== 'motor' && !t.contact) throw new Error(`A ${kind} track is on a contact (contact: id)`);
  if (kind === 'motor' && !t.joint) throw new Error('A motor track is on a joint (joint: id)');
  if (t.dir) {
    const d = vec3(t.dir);
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    out.dir = d.map((x) => +(x / l).toPrecision(9));
  }
  out.keys = (Array.isArray(t.keys) ? t.keys : []).map((k) => (Array.isArray(k) ? [num(k[0]), num(k[1])] : [num(k.t), num(k.value ?? k.v)])).sort((a, b) => a[0] - b[0]);
  return out;
}
/** A rig's contacts and force clips checked (what the editor saves into the file). Throws with the reason. */
export function normalizeRigForces(rig = {}) {
  const contacts = {};
  for (const [id, c] of Object.entries(rig.contacts ?? {})) contacts[id] = normalizeContact(id, c);
  const forces = {};
  for (const [id, F] of Object.entries(rig.forces ?? {})) {
    const tracks = (F?.tracks ?? []).map(normalizeTrack);
    for (const t of tracks) if (t.contact && !contacts[t.contact]) throw new Error(`Clip “${id}”: no contact “${t.contact}” (${Object.keys(contacts).join(', ') || 'none'})`);
    forces[id] = { ...F, length: num(F?.length, 1), loop: !!F?.loop, tracks };
  }
  return { contacts, forces };
}

/** A contact at scale k: its area (m²), its face on a structure (width, height, depth m), its mass. */
export function contactAt(c, k = 1) {
  const s = c.scale === 'k' ? k : 1;
  const z = c.size;
  let w, h, d;
  if (c.shape === 'sphere') w = h = d = 2 * z[0];
  else if (c.shape === 'disc') (w = h = 2 * z[0]), (d = z[1] ?? 0);
  else if (c.shape === 'capsule') (w = z[1]), (h = d = 2 * z[0]);
  else if (c.shape === 'patch') (w = z[0]), (h = z[1]), (d = 0.05);
  else (w = z[0]), (h = z[1]), (d = z[2] ?? 0);
  return { area: c.area * s * s, width: w * s, height: h * s, depth: d * s, r: (c.shape === 'box' || c.shape === 'patch' ? Math.min(w, h) / 2 : z[0]) * s, mass: (c.mass ?? 0) * s * s * s };
}

/**
 * The face a contact presses on a structure with (what sim/crush.js ramStructure breaks): its own width and
 * height at k, no less than its least patch (min m, minVoxels × the voxel h); its depth the deeper of its own,
 * its least and `into` (how far into the structure it goes: a wall's thickness).
 */
export function contactFace(c, k = 1, h = 0.4, into = 0, o = {}) {
  const C = contactAt(c, k);
  const mn = c.min ?? [0, 0, 0], mv = c.minVoxels ?? [0, 0, 0];
  const width = o.width ?? Math.max(C.width, mn[0], mv[0] * h);
  const height = o.height ?? Math.max(C.height, mn[1], mv[1] * h);
  const depth = Math.max(C.depth, mn[2], mv[2] * h, into);
  return { width, height, depth };
}

/** A keyed value at t: linear between the keys, held at the ends (kt, kv: the keys' times and values). */
export function keyValue(kt, kv, t) {
  const n = kt.length;
  if (!n) return 0;
  if (t <= kt[0]) return kv[0];
  if (t >= kt[n - 1]) return kv[n - 1];
  let i = 1;
  while (kt[i] < t) i++;
  const u = (t - kt[i - 1]) / (kt[i] - kt[i - 1] || 1);
  return kv[i - 1] + (kv[i] - kv[i - 1]) * u;
}

/**
 * A rig's contacts and force clips made ready to step (once, at load; at the rig's scale k): the keys typed,
 * each contact's area and face at k, the samples kept for the step to fill (nothing made per frame).
 * → { k, contacts: [{ …contact, C: contactAt }], index: { id: i }, clips: { id: { length, loop, tracks } }, samples, n }
 */
export function compileRigForces(rig, { k = 1 } = {}) {
  const { contacts, forces } = normalizeRigForces(rig ?? {});
  const list = Object.values(contacts).map((c) => ({ ...c, C: contactAt(c, k) }));
  const index = Object.fromEntries(list.map((c, i) => [c.id, i]));
  const clips = {};
  let most = 0;
  for (const [id, F] of Object.entries(forces)) {
    const tracks = F.tracks.map((t) => ({
      ...t, ci: t.contact ? index[t.contact] : -1, dir: Float64Array.from(t.dir ?? [0, 0, 1]),
      kt: Float64Array.from(t.keys.map((x) => x[0])), kv: Float64Array.from(t.keys.map((x) => x[1])),
    }));
    // (a contact driven by a motor of the clip: by its joint)
    for (const t of tracks) t.mi = t.by ? tracks.findIndex((m) => m.kind === 'motor' && m.joint === t.by) : -1;
    clips[id] = { id, length: F.length, loop: F.loop, tracks };
    most = Math.max(most, tracks.length);
  }
  const samples = Array.from({ length: most }, () => ({ track: null, contact: null, kind: '', value: 0, F: 0, J: 0, E: 0, area: 1, pressure: 0, dir: new Float64Array(3), pos: new Float64Array(3), hit: false }));
  return { k, contacts: list, index, clips, samples, n: 0, stats: { steps: 0, ms: 0, applied: 0 } };
}

/** The contact time (s) of a strike when its track or contact names none: a fist's or a boot's on a body. */
export const STRIKE_CONTACT = 0.01;

/**
 * The clip's tracks at the time t1 (and, for strikes, those whose moment falls in (t0, t1]): R.samples filled,
 * → how many. Each sample: { track, contact, kind, value (N; m/s a strike; rad/s a motor), F (N), J (N·s, a
 * strike's), E (J, a strike's ½ m v²), area (m²), pressure (Pa), dir (the track's, the rig's frame) }.
 */
export function sampleRigForces(R, clipId, t0, t1) {
  const C = R.clips[clipId];
  R.n = 0;
  if (!C) return 0;
  for (let i = 0; i < C.tracks.length; i++) {
    const T = C.tracks[i];
    const c = T.ci >= 0 ? R.contacts[T.ci] : null;
    let value, F = 0, J = 0, E = 0;
    if (T.kind === 'strike') {
      // (the moment it lands: the first key in (t0, t1])
      let hit = -1;
      for (let k = 0; k < T.kt.length; k++) if (T.kt[k] > t0 && T.kt[k] <= t1) (hit = k), (k = T.kt.length);
      if (hit < 0) continue;
      value = T.kv[hit];
      const m = T.mass != null ? T.mass * (c?.scale === 'k' ? R.k ** 3 : 1) : c?.C.mass ?? 0;
      J = m * value;
      E = 0.5 * m * value * value;
      F = J / (T.contactTime ?? c?.contact ?? STRIKE_CONTACT);
    } else if (T.kind === 'ram') {
      value = 0; // (its energy is the rig's own speed's: rigRamEnergy)
    } else if (T.kind === 'motor') {
      if (t1 < (T.from ?? -Infinity) || t1 > (T.to ?? Infinity)) continue;
      value = T.kt.length ? keyValue(T.kt, T.kv, t1) : 0;
      F = T.arm > 0 ? (T.maxTorque ?? 0) / T.arm : 0;
    } else if (T.mi >= 0) {
      // (a part a motor swings: its torque at the part's lever, u of the motor's arm)
      const M = C.tracks[T.mi];
      if (t1 < (M.from ?? -Infinity) || t1 > (M.to ?? Infinity)) continue;
      value = F = (M.maxTorque ?? 0) / Math.max(0.05, (c?.u ?? 1) * (M.arm ?? 1) * (c?.scale === 'k' ? R.k : 1));
    } else {
      if (t1 < (T.from ?? -Infinity) || t1 > (T.to ?? Infinity)) continue;
      value = keyValue(T.kt, T.kv, t1);
      F = value;
    }
    const S = R.samples[R.n++];
    S.track = T;
    S.contact = c;
    S.kind = T.kind;
    S.value = value;
    S.F = F;
    S.J = J;
    S.E = E;
    S.area = c ? c.C.area || 1 : 1;
    S.pressure = F / S.area;
    S.dir[0] = T.dir[0];
    S.dir[1] = T.dir[1];
    S.dir[2] = T.dir[2];
    S.hit = false;
  }
  return R.n;
}

/**
 * The other body's answer to a force F (world [x, y, z] N, at a contact) by its mass and friction: body
 * { mass (kg), mu (its friction on what it stands on), g }. Lifted when F's up part beats its weight; else
 * held while the part along the ground is within μ N (the static friction), slid when over it.
 * → out { state: 'held' | 'slid' | 'lifted', a: [x, y, z] m/s², N (N: what it bears down with), grip (N) }.
 */
export function answerBody(F, body, out = { state: 'held', a: [0, 0, 0], N: 0, grip: 0 }) {
  const m = Math.max(1e-6, body.mass ?? 1), g = body.g ?? G, mu = body.mu ?? 0.5;
  const W = m * g;
  const up = F[1];
  out.a[0] = out.a[1] = out.a[2] = 0;
  if (up > W) {
    out.state = 'lifted';
    out.N = 0;
    out.grip = 0;
    out.a[0] = F[0] / m;
    out.a[1] = (up - W) / m;
    out.a[2] = F[2] / m;
    return out;
  }
  const N = W - up;
  const fh = Math.hypot(F[0], F[2]);
  const grip = mu * N;
  out.N = N;
  out.grip = grip;
  if (fh <= grip) {
    out.state = 'held';
    return out;
  }
  out.state = 'slid';
  const k = (fh - grip) / (fh * m);
  out.a[0] = F[0] * k;
  out.a[2] = F[2] * k;
  return out;
}

/**
 * The rim a contact presses round on a sheet (m): a sphere's or a disc's circle 2πr, a box's, a patch's or a
 * capsule's face round its width and height (at scale k). A sheet pressed by it carries its force out across
 * that rim (a membrane under a punch: its tension per metre there F / rim).
 */
export function contactRim(c, k = 1) {
  const C = contactAt(c, k);
  return c.shape === 'sphere' || c.shape === 'disc' ? 2 * Math.PI * C.r : 2 * (C.width + C.height);
}

/**
 * Does a contact's force tear a sheet it presses on (a sail, a cloth, a soft body's skin)? Its line load F / rim
 * (N/m) against the sheet's strength (N/m: sim/lines.js CLOTHS strength, a skin's tear). → { tears, q (N/m),
 * strength, over (q / strength) }. (sim/rigForceSinks.js rigTear lands it on a net's own threads.)
 */
export function answerSheet(F, rim, strength) {
  const q = F / Math.max(1e-6, rim);
  return { tears: q > strength, q, strength, over: q / Math.max(1e-9, strength) };
}

/** Does a contact's pressure (Pa) break into a stuff (its ballistic class)? → { crush, strength, over (pressure / strength) }. */
export function answerSolid(pressure, cls) {
  const strength = CRUSH[cls] ?? CRUSH.soft;
  return { crush: pressure > strength, strength, over: pressure / strength };
}

/**
 * A joint motor against its load: it drives at its keyed speed (value rad/s) while the load's torque (N·m) is
 * under its maximum; over it, it is held back (stalled: the load wins, a heavy container is not moved).
 * → out { speed (rad/s), torque (N·m it puts out), stalled, margin (the share of its torque left over), force (N at its arm) }.
 */
export function answerMotor(track, load, value, out = { speed: 0, torque: 0, stalled: false, margin: 0, force: 0 }) {
  const T = track.maxTorque ?? Infinity;
  const L = Math.abs(load);
  out.stalled = L >= T;
  out.speed = out.stalled ? 0 : value;
  out.margin = Number.isFinite(T) && T > 0 ? Math.max(0, 1 - L / T) : 1;
  out.torque = Math.min(T, L);
  out.force = track.arm > 0 ? out.torque / track.arm : 0;
  return out;
}

/**
 * A swung part's energy (J): ½ I ω² of `mass` share of the rig's weight (kg at k = 1, × k³) as a rod of length L
 * turning at its root (I = m L² / 3), × body (what swings behind it: the hips behind a tail), at the motor's speed ω.
 */
export function motorEnergy(track, rigKg, L, omega, k = 1) {
  const m = (track.mass ?? 1) * rigKg * k ** 3;
  return 0.5 * ((m * L * L) / (track.inertia ?? 3)) * omega * omega * (track.body ?? 1);
}
/** The swing's speed (rad/s) of a motor track that sweeps `swing` rad each way in `time` s (× √k). */
export const motorSpeed = (track, k = 1) => (2 * (track.swing ?? 1)) / ((track.time ?? 1) * Math.sqrt(k));

/** A ram track's energy (J): the rig's body behind its contact (mass × k³ kg at v m/s), the track's share of it. */
export const rigRamEnergy = (track, v, k = 1, massK = 1) => 0.5 * (track.mass ?? 0) * k ** 3 * massK * v * v * (track.share ?? 1);

/**
 * A strike through the one impact model (ballistics.js resolveImpact): what it does to a stuff (cls) it meets
 * along d (unit) on a face of normal n: its speed and energy (½ m v² of what is behind it), the layer behind
 * the face. A blunt contact: it glances off, dents in (embed: depth) or goes through.
 */
export function strikeOutcome(sample, cls, d, n, o = {}) {
  const T = sample.track;
  return resolveImpact({ cls, d, n, v: sample.value, E: sample.E, layer: o.layer ?? null, rand: o.rand ?? (() => 0.5), tumble: !!T?.tumble });
}

/**
 * The loop, each step: the clip's tracks at t1, each contact posed in the world (world.pose(sample, pos, dir):
 * false if it is not there), what it touches found (world.touch(sample, pos, dir): a hit or null), the answer
 * applied by the caller's physics (world.apply(sample, hit)). → how many touched. Allocation-free with an
 * allocation-free world; its cost kept in R.stats (ms per step, summed).
 */
export function stepRigForces(R, clipId, t0, t1, world) {
  if (!world) return 0;
  const t = typeof performance !== 'undefined' ? performance.now() : 0;
  const n = sampleRigForces(R, clipId, t0, t1);
  let applied = 0;
  for (let i = 0; i < n; i++) {
    const S = R.samples[i];
    if (world.pose && !world.pose(S, S.pos, S.dir)) continue;
    const hit = world.touch ? world.touch(S, S.pos, S.dir) : null;
    if (!hit) continue;
    S.hit = true;
    applied++;
    world.apply?.(S, hit);
  }
  R.stats.steps++;
  R.stats.applied += applied;
  if (typeof performance !== 'undefined') R.stats.ms += performance.now() - t;
  return applied;
}

/** A compiled rig's track by clip and kind/contact (the first), or null. */
export function rigTrack(R, clipId, pick = {}) {
  for (const T of R?.clips?.[clipId]?.tracks ?? []) if ((!pick.kind || T.kind === pick.kind) && (!pick.contact || T.contact === pick.contact) && (!pick.joint || T.joint === pick.joint)) return T;
  return null;
}
/** A compiled rig's contact by id, or null. */
export const rigContact = (R, id) => (R?.index?.[id] != null ? R.contacts[R.index[id]] : null);

/** A readout of a sample (the Rig's): "push 12.0 kN on fist (0.010 m²): 1.20 MPa". */
export function sampleText(S) {
  const kN = (x) => (Math.abs(x) >= 1000 ? `${(x / 1000).toFixed(1)} kN` : `${x.toFixed(0)} N`);
  const Pa = (p) => (p >= 1e6 ? `${(p / 1e6).toFixed(2)} MPa` : p >= 1e3 ? `${(p / 1e3).toFixed(1)} kPa` : `${p.toFixed(0)} Pa`);
  const on = S.contact ? `on ${S.contact.id} (${S.area.toFixed(3)} m²)` : `at ${S.track?.joint ?? '?'}`;
  if (S.kind === 'strike') return `strike ${S.value.toFixed(1)} m/s ${on}: ${kN(S.F)} peak, ${Pa(S.pressure)}, ${S.E.toFixed(0)} J`;
  if (S.kind === 'motor') return `motor ${S.value.toFixed(2)} rad/s ${on}, up to ${S.track.maxTorque ?? '∞'} N·m`;
  if (S.kind === 'ram') return `ram ${on}: its body's speed`;
  return `${S.kind} ${kN(S.F)} ${on}: ${Pa(S.pressure)}`;
}

/* ─────────────── a chain of points moved by its rig's forces (FEAT-208, PLAN3 HM: the kraken's arms) ─────────────── */

/**
 * A chain of its rig file's (a kraken's arm: kraken.rig.json `chains`, its flesh `arm`) as points moved by forces, not
 * placed: each free point a unit of the chain's mass under
 *   - its muscle: a spring of its task's stiffness k (1/s²) to its goal g, damped by c against the frame it works in
 *     (tv: a ship's way it is carried with), no more than amax (m/s²: the muscle's most);
 *   - its weight: what is left over in the sea (barely heavier than the water) or in the air (what the muscle does not
 *     carry), sink (m/s²);
 *   - the water's or the air's drag, drag (1/s: a decay of its speed).
 * Integrated semi-implicitly (its speed first, its place by it). Pure; no allocation.
 *   chainPointStep(x, v, g, i, F, sub, tvx, tvy, tvz, dt)   one point (its index i = 3k), F { k, c, amax, sink, drag }
 *   chainLengths(x, n, iters, restOf(k, fa), heldOf(k))     its segments' lengths kept (a held point not moved;
 *                                                           restOf: the rest length of segment k, fa its first end held)
 */
export function chainPointStep(x, v, g, i, F, sub, tvx, tvy, tvz, dt) {
  const kg = F.k, cg = F.c, amax = F.amax;
  let ax = kg * (g[i] - x[i]) - cg * (v[i] - tvx);
  let ay = kg * (g[i + 1] - x[i + 1]) - cg * (v[i + 1] - tvy);
  let az = kg * (g[i + 2] - x[i + 2]) - cg * (v[i + 2] - tvz);
  const al = Math.hypot(ax, ay, az);
  if (al > amax) (ax *= amax / al), (ay *= amax / al), (az *= amax / al);
  ay -= sub ? F.sink.sea : F.sink.air;
  const dr = Math.exp(-dt * (sub ? F.drag.sea : F.drag.air));
  v[i] = (v[i] + ax * dt) * dr;
  v[i + 1] = (v[i + 1] + ay * dt) * dr;
  v[i + 2] = (v[i + 2] + az * dt) * dr;
  x[i] += v[i] * dt;
  x[i + 1] += v[i + 1] * dt;
  x[i + 2] += v[i + 2] * dt;
}
export function chainLengths(x, n, iters, restOf, heldOf) {
  for (let it = 0; it < iters; it++) {
    for (let k = 1; k < n; k++) {
      const i = k * 3, j = i - 3;
      const fa = heldOf(k - 1), fb = heldOf(k);
      if (fa && fb) continue;
      const dx = x[i] - x[j], dy = x[i + 1] - x[j + 1], dz = x[i + 2] - x[j + 2];
      const d = Math.hypot(dx, dy, dz) || 1e-6;
      const e = (d - restOf(k, fa)) / d;
      const wa = fa ? 0 : fb ? 1 : 0.5, wb = fb ? 0 : fa ? 1 : 0.5;
      x[j] += dx * e * wa;
      x[j + 1] += dy * e * wa;
      x[j + 2] += dz * e * wa;
      x[i] -= dx * e * wb;
      x[i + 1] -= dy * e * wb;
      x[i + 2] -= dz * e * wb;
    }
  }
}
