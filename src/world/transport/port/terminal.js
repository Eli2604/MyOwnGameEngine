import { FT40, CH, CW, LINE_COLOURS, shipStowage } from './containers.js';
import { mulberry32 } from '../../../sim/rng.js';
import { rigOf, builtinRigFile } from '../../../rig/rigFiles.js';
import { tuningOf } from '../../../rig/rigTuning.js';
import { compileRigForces, rigTrack, answerMotor, G } from '../../../sim/rigForces.js';
import { alongPath } from '../../gen/city/streets.js';
import { createDispatch } from '../../../ai/dispatch.js';
import { floatMotion, carried, shipFloatAt } from '../../../sim/shipAfloat.js';
import DISPATCH_RULES from '../../../files/rules/dispatch.json' with { type: 'json' };

/**
 * The container terminal at work (PLAN2 J, PLAN3 AH: the Port city's harbour, the Port city's file;
 * no three.js). Its place and its operation are its def's (the scene's file: the place's `terminal`: its ground, ship
 * and how full she comes in (shipFill), cranes, blocks (their bays, rows, bayGap, rowGap, tiers, fill), lanes, gaps,
 * merges, its vessels and their calls, its seed; terminalDefGaps says what a def lacks: WP-F205b); its machines' are their rig files'
 * (cranes.rig.json); this module is only the behaviour (WP-O: moved from src/harbour/, the one-file folder, next to the
 * city's traffic; a route's point and heading read along it as the traffic's are, world/gen/city/streets.js alongPath). After a straddle-carrier terminal like Antwerp's: the ship-to-shore gantry cranes
 * on the quay take the boxes out of the ship at its berth and set them down on the apron under
 * their portals; the straddle carriers pick them up there and drive them into the yard's rows,
 * where they set them down on a stack; for the export, the other way round.
 *
 *   attachTerminal(sim, def, lands)   world.terminal from the place's `terminal` (the Port city's file; its blocks name
 *                              the scene's lands[def.land] stack blocks)
 *   stepTerminal(sim, dt)      each step (sim/simulation.js), at real time (sub-steps of 0.1 s)
 *   terminalShipMotion(T, w)   how the ship at the berth has moved since she was built (her float), or null
 *   boxPose(b, M)              where a box is now: { p, R } (on her deck carried by M)
 *   terminalDeckRise(T, st, y) how far up from as built her stack st's top at y is now (her float): a crane's spreader
 *                              lowered onto her deck goes there (WP-PORTROUTES)
 *
 * The scheduler: a ship at the berth is a *call* (a vessel of a line, def.vessels: her name, her moves); each
 * crane works the bays in its reach, its share of the call's discharge first (the highest stack of
 * its bays first), then its share of the load (the lowest stack first); the call done, she sails
 * and, after a pause (def.call.pause; def.call.perBay moves each way a bay), the next vessel is alongside (the hull stays: the place's ship; only the
 * boxes on her deck are the terminal's, drawn by render/terminal.js; with her when she is afloat: boxPose, WP-PORTDECK). The dispatch (FEAT-194: ai/dispatch.js, its
 * numbers src/files/rules/dispatch.json `terminal`) holds the jobs and the places: a crane's discharge move, then the
 * carrier's import job that waits for it (the box set down under the crane: to the free carrier nearest in time, a stack
 * in the yard reserved for it); a crane's load move waits for the carrier's export job (a box fetched from a stack to the
 * quay slot under it); the ship's and the yard's stacks and the quay slots reserved, one owner each; the gaps and merges
 * locked (one way, or one at a time; the one stopped in line first). A broken carrier is towed off (breakCarrier) and its
 * job not begun handed on. The idle carriers queue in two lanes at the east end of the apron, the first in the first out.
 *
 * Their motion, as the machines move (no teleporting, no instant speeds):
 *  - a crane: its gantry along its rails (0.75 m/s), the trolley along the boom (3 m/s), the hoist
 *    (1.2 m/s with a box, 2.2 empty), each with its acceleration (trapezoidal profiles); the
 *    spreader swings on its ropes as a damped pendulum driven by the trolley's acceleration, and
 *    the driver waits for it to settle before he sets a box down; cranes keep 22 m apart (their
 *    gantries interlocked); the spreader locks (4 s) and unlocks (3 s); it lowers a box onto the
 *    apron only when no carrier is under it.
 *  - a carrier: along its route at up to 6 m/s with a box (7.5 empty), accelerating at 0.5 m/s²,
 *    braking at 1.1, slowing for its turns (a lateral 1.2 m/s² on arcs of up to 5 m), stopping for
 *    the carrier in front, for a crane's spreader low over the lane, at the end; its hoist at
 *    0.45 m/s while it drives (a box carried over the stacks of the rows, 3 high, it lifts before
 *    it goes into a row). One-way lanes: east along the apron under the cranes (z 82), west along
 *    the yard's front (z 66.5), the rows westwards; the gaps between the blocks two-way, taken by
 *    one carrier at a time (a lock on each: the dispatch's; one direction at a time with the rules' shareGaps).
 */
/**
 * The machines are their rig files' (public/examples/rigs/cranes.rig.json: the 📦 objects machines/harbour/sts-crane and
 * machines/harbour/straddle-carrier): a crane's joints (the gantry x, the trolley tz, the hoist ys, each with its motion) and
 * its machine values (its `tuning`, the same numbers the crane's shape and the editor's parameters read: once
 * models/port.js stsCrane's); the carrier's. The scheduler moves a crane by its joints (doOp: an op names the joint's drive),
 * render/terminal.js poses each by the same joints.
 */
const CRANE_RIG = rigOf('cranes', 'stsCrane');
const CARRIER_RIG = rigOf('cranes', 'straddleCarrier');
/**
 * The hoists are motors of the rig files (FEAT-201, sim/rigForces.js): a crane's hoistEmpty and hoistLoaded clips, a
 * carrier's hoist, each a motor track on the hoist joint (its drum's speed and arm, its maxTorque). A hoist goes up
 * at its track's speed (rad/s × arm) unless the box and the spreader weigh more than its torque holds: then it is
 * stalled under the hook (answerMotor), a hoistStalled event; lowering, the weight is with it. (A kept copy of the rig
 * file without the forces: the built-in file's.)
 */
const forcesOf = (rig, id) => compileRigForces(rig.forces ? rig : builtinRigFile('cranes').rigs[id]);
const CRANE_FORCES = forcesOf(CRANE_RIG, 'stsCrane');
const CARRIER_FORCES = forcesOf(CARRIER_RIG, 'straddleCarrier');
/** A box's gross mass (kg): 4 to 28 t, by its number (no draw of the terminal's random numbers). */
export const boxKg = (id) => 4000 + ((((id + 1) * 2654435761) >>> 0) % 1000) * 24;
/** A crane's joints by the value of its state they drive (x, tz, ys): their motion. */
export const CRANE_JOINTS = Object.fromEntries(Object.entries(CRANE_RIG.joints).filter(([, J]) => J.motion).map(([id, J]) => [J.drive, { id, ...J }]));
export const TERMINAL = {
  crane: { ...tuningOf(CRANE_RIG), gantry: CRANE_RIG.joints.gantry.motion, trolley: CRANE_RIG.joints.trolley.motion, hoist: CRANE_RIG.joints.hoist.motion },
  carrier: { ...CARRIER_RIG.machine },
};
const C = TERMINAL.crane, K = TERMINAL.carrier;
const hyp = Math.hypot;

const rng = (seed) => mulberry32(seed >>> 0 || 1);

/* ------------------------------------------------------------------ the layout */

/**
 * The terminal's layout from its place's def: the ship's stowage, the cranes, the yard's working blocks, the lanes. All
 * its places are the def's (the scene's file: the place's `terminal`), none of this module's: its lanes `lanes` (z of
 * the apron's lane under the cranes T, of the yard's front B, of the queue's second lane Q; x of the west turn xW, the
 * east turn xE, the far turns xFar and xFar2, the queue's places park, its entry, the way into the second lane entryQ,
 * the furthest east a carrier drives on after setting down an export box xOn), its gaps between the blocks `gaps` (off: the
 * gap's lane off a block's end, half: its lock's half-width, top: the locks from that far north of the blocks), its
 * merges `merges` (the locked boxes where lanes meet, one carrier at a time).
 */
const TOP = ['ground', 'craneZ', 'cranes', 'ship', 'shipFill', 'seed', 'blocks', 'lanes', 'gaps', 'merges', 'vessels', 'call'];
const RECT = ['x0', 'z0', 'x1', 'z1'];
const BLOCK = ['bays', 'rows', 'bayGap', 'rowGap', 'tiers', 'fill'];
/**
 * A working block's rectangle (x0, z0, x1, z1): the yard ground's stack block it names (FEAT-247 (1): `block`, the index
 * in the land's `blocks`, the def's `land`: the scene's lands[land], the coordinates written once), else its own.
 */
export function terminalBlockRect(def, B, lands = null) {
  if (B?.block == null) return B;
  const R = lands?.[def?.land]?.blocks?.[B.block];
  if (!R) throw new Error(`terminal: its block ${B.block} is not in the land "${def?.land}"'s blocks (the scene's lands, given to attachTerminal)`);
  return { x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1 };
}
/**
 * What a terminal's def lacks of what the module reads (none of its numbers are the code's, WP-F205b: the ship's fill,
 * the blocks' bays, rows, gaps, tiers and fill, the seed are the scene's): the missing keys' paths ('shipFill',
 * 'blocks[1].bayGap'), [] when it has them all. (Written by the local model, qwen2.5-coder:7b, from its spec.)
 */
export function terminalDefGaps(def) {
  if (def === null || def === undefined) return TOP.slice();
  const missing = TOP.filter((k) => def[k] === undefined || def[k] === null);
  if (Array.isArray(def.blocks)) def.blocks.forEach((B, i) => (B?.block == null ? [...RECT, ...BLOCK] : BLOCK).forEach((k) => (B?.[k] === undefined || B?.[k] === null) && missing.push(`blocks[${i}].${k}`)));
  if (Array.isArray(def.blocks) && def.blocks.some((B) => B?.block != null) && !def.land) missing.push('land');
  return missing;
}

export function terminalLayout(def, lands = null) {
  const gaps = terminalDefGaps(def);
  if (gaps.length) throw new Error(`terminal: its def (the place's terminal in the scene) lacks ${gaps.join(', ')}`);
  if (!def.vessels.length) throw new Error('terminal: no vessels in its def (the place\'s terminal.vessels)');
  const LN = def.lanes;
  const GP = def.gaps;
  const G = def.ground;
  const sp = def.ship;
  const S = shipStowage(sp);
  const ship = {
    x: sp.x, z: sp.z, keel: sp.keel, floor: sp.keel + S.floor,
    bays: S.bays.map((b) => sp.x + b + FT40 / 2), rows: S.rows.map((r) => sp.z + r + CW / 2),
  };
  const blocks = def.blocks.map((B0, k) => {
    const B = { ...B0, ...terminalBlockRect(def, B0, lands) };
    const { bays, rows, tiers } = B;
    const pitchX = FT40 + B.bayGap, pitchZ = CW + B.rowGap;
    const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
    const X0 = -(bays * pitchX - B.bayGap) / 2, Z0 = -(rows * pitchZ - B.rowGap) / 2;
    return {
      k, x0: B.x0, x1: B.x1, z0: B.z0, z1: B.z1, tiers, fill: B.fill,
      bayX: Array.from({ length: bays }, (_, i) => cx + X0 + i * pitchX + FT40 / 2),
      rowZ: Array.from({ length: rows }, (_, r) => cz + Z0 + r * pitchZ + CW / 2),
      gapE: B.x1 + GP.off, gapW: B.x0 - GP.off,
    };
  });
  // the gaps between the blocks: two-way, locked by direction
  const gx = [...new Set(blocks.flatMap((b) => [b.gapE, b.gapW]))];
  const zTop = Math.min(...blocks.map((b) => b.z0)) - GP.top;
  // (each gap with its mouth on the yard's front lane: up it, down it, or along the lane past it)
  // (their locks: the dispatch's lanes by their ids)
  const zones = gx.map((x) => ({ id: `gap${x}`, x0: x - GP.half, x1: x + GP.half, z0: zTop, z1: LN.B + K.halfW + 0.5 }));
  // the merges: the apron's lane's way down onto the yard's lane; the queues' ways out onto it (one at a time)
  for (const M of def.merges) zones.push({ id: M.id, x0: M.x0, x1: M.x1, z0: M.z0, z1: M.z1, excl: true });
  // the cranes: their bays (each crane the bays nearest its start), their homes (a bay of theirs, clear of the others)
  const cranes = def.cranes.map((cr) => ({ x0: cr.x }));
  const nb = ship.bays.length, nc = cranes.length;
  cranes.forEach((cr, i) => {
    const a = Math.round((i * nb) / nc), b = Math.round(((i + 1) * nb) / nc);
    cr.bays = Array.from({ length: b - a }, (_, j) => a + j);
    cr.home = ship.bays[i === 0 ? cr.bays[0] : i === nc - 1 ? cr.bays.at(-1) : cr.bays[Math.floor(cr.bays.length / 2)]];
  });
  return { G, ship, blocks, zones, cranes, lanes: LN, craneZ: def.craneZ, waterRail: def.craneZ + C.gauge / 2, landRail: def.craneZ - C.gauge / 2 };
}

/* ------------------------------------------------------------------ attach */

export function attachTerminal(sim, def, lands = null) {
  const L = terminalLayout(def, lands);
  const R = rng(def.seed);
  const LN = L.lanes;
  const T = {
    def, L, R, t: 0, boxes: [], cranes: [], carriers: [], slots: [], ship: [], yard: [], call: null, calls: 0, nextCall: 0,
    stats: { discharged: 0, loaded: 0, yardIn: 0, yardOut: 0, carrierM: 0, waits: 0 }, log: [], events: [],
    // (the dispatch: the jobs, the places reserved, the lanes locked; its numbers the rules' terminal entry)
    D: createDispatch(DISPATCH_RULES.terminal),
  };
  const box = () => {
    const b = { id: T.boxes.length, color: LINE_COLOURS[Math.floor(R() * LINE_COLOURS.length) % LINE_COLOURS.length], kg: boxKg(T.boxes.length), x: 0, y: 0, z: 0, yaw: 0, at: null };
    T.boxes.push(b);
    return b;
  };
  // the ship's deck: her bays, rows and tiers (as loaded as the voxel ship drew them)
  for (let i = 0; i < L.ship.bays.length; i++) {
    T.ship.push([]);
    for (let r = 0; r < L.ship.rows.length; r++) {
      const h = Math.max(0, Math.min(C.maxTiers, Math.round(C.maxTiers * def.shipFill + (R() - 0.5) * 2.5)));
      const st = { key: `ship:${i}:${r}`, bay: i, row: r, boxes: [] };
      for (let k = 0; k < h; k++) {
        const b = box();
        b.at = { k: 'ship', st };
        st.boxes.push(b);
      }
      T.ship[i].push(st);
    }
  }
  // the yard's working blocks
  for (const B of L.blocks) {
    const bl = [];
    for (let i = 0; i < B.bayX.length; i++) {
      bl.push([]);
      for (let r = 0; r < B.rowZ.length; r++) {
        const h = Math.max(0, Math.min(B.tiers, Math.round(B.tiers * B.fill + (R() - 0.5) * 2.2)));
        const st = { key: `yard:${B.k}:${i}:${r}`, block: B.k, bay: i, row: r, boxes: [] };
        for (let k = 0; k < h; k++) {
          const b = box();
          b.at = { k: 'yard', st };
          st.boxes.push(b);
        }
        bl[i].push(st);
      }
    }
    T.yard.push(bl);
  }
  for (const b of T.boxes) placeBox(T, b);
  // the cranes: spreader up at travel height over the apron
  L.cranes.forEach((cr, i) => {
    T.cranes.push({ i, x: cr.x0, tz: LN.T, ys: L.G + C.travel, v: { x: 0, tz: 0, ys: 0 }, xGoal: cr.x0, bays: cr.bays, home: cr.home, box: null, ops: [], oi: 0, opT: 0, th: 0, om: 0, aT: 0, dis: 0, load: 0, pre: [], st: null, log: [] });
  });
  // the carriers: in the queue lanes, their spreaders up
  for (let i = 0; i < (def.carriers ?? K.n); i++) {
    const lane = i % 2 ? 'Q' : 'T';
    const idx = Math.floor(i / 2);
    const c = { i, x: LN.park[idx], z: LN[lane], yaw: 0, ux: 1, uz: 0, v: 0, b: K.bTop - CH, bGoal: K.bTop - CH, box: null, route: null, ops: [], oi: 0, opT: 0, job: null, where: { k: 'park', lane, idx }, queued: lane, waitT: 0, odo: 0, log: [] };
    T.carriers.push(c);
  }
  T.queue = { T: T.carriers.filter((c) => c.where.lane === 'T'), Q: T.carriers.filter((c) => c.where.lane === 'Q') };
  T.pend = { T: 0, Q: 0 };
  sim.world.terminal = T;
  T.sim = sim;
  startCall(T);
  return T;
}

/* ------------------------------------------------------------------ where a box is drawn */

/**
 * The ship at the berth afloat (FEAT-269, WP-PORTDECK): the library ship (sim/shipAfloat.js) whose hull, as built, is
 * under her stowage's middle, looked up again when the world's floats change; null when the hull is the place's voxels.
 */
export function terminalShipFloat(T, w) {
  const v = w?.floatsVersion ?? 0;
  if (T.shipFloat === undefined || T.shipFloatOf !== w || T.shipFloatV !== v) {
    const S = T.L.ship;
    T.shipFloat = shipFloatAt(w, (S.bays[0] + S.bays.at(-1)) / 2, (S.rows[0] + S.rows.at(-1)) / 2);
    T.shipFloatOf = w;
    T.shipFloatV = v;
  }
  return T.shipFloat;
}
/** How the ship at the berth has moved since she was built (sim/shipAfloat.js floatMotion), or null (a hull that stays). */
export const terminalShipMotion = (T, w) => floatMotion(terminalShipFloat(T, w));
/**
 * Where a box is now: on her deck it rides with her (its place on the deck as she was built carried by how she has
 * moved: heave, roll, pitch; M from terminalShipMotion), anywhere else where the terminal put it. → out: { p, R } (R:
 * its turn, row-major 3×3).
 */
export function boxPose(b, M, out = { p: [0, 0, 0], R: [1, 0, 0, 0, 1, 0, 0, 0, 1] }) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  const R = out.R;
  if (M && b.at?.k === 'ship') {
    carried(M, [b.x, b.y, b.z], out.p);
    // (her turn after its own: M.R · Ry(yaw))
    const m = M.R;
    for (let i = 0; i < 3; i++) {
      R[3 * i] = m[3 * i] * c - m[3 * i + 2] * s;
      R[3 * i + 1] = m[3 * i + 1];
      R[3 * i + 2] = m[3 * i] * s + m[3 * i + 2] * c;
    }
  } else {
    out.p[0] = b.x;
    out.p[1] = b.y;
    out.p[2] = b.z;
    R[0] = c, R[1] = 0, R[2] = s, R[3] = 0, R[4] = 1, R[5] = 0, R[6] = -s, R[7] = 0, R[8] = c;
  }
  return out;
}

function placeBox(T, b) {
  const L = T.L, a = b.at;
  b.yaw = 0;
  if (a.k === 'ship') {
    b.x = L.ship.bays[a.st.bay];
    b.z = L.ship.rows[a.st.row];
    b.y = L.ship.floor + a.st.boxes.indexOf(b) * CH;
  } else if (a.k === 'yard') {
    const B = L.blocks[a.st.block];
    b.x = B.bayX[a.st.bay];
    b.z = B.rowZ[a.st.row];
    b.y = L.G + a.st.boxes.indexOf(b) * CH;
  } else if (a.k === 'ground') {
    b.x = a.slot.x;
    b.z = a.slot.z;
    b.y = L.G;
  } else if (a.k === 'crane') {
    const cr = a.cr;
    b.x = cr.x;
    b.z = cr.tz + swayOf(T, cr);
    b.y = cr.ys - CH;
  } else if (a.k === 'carrier') {
    const c = a.c;
    b.x = c.x;
    b.z = c.z;
    b.y = L.G + c.b;
    b.yaw = c.yaw;
  }
}
/** A crane's spreader's swing (m along the boom) from its pendulum. */
export function swayOf(T, cr) {
  return ropeLen(T, cr) * Math.sin(cr.th);
}
const ropeLen = (T, cr) => Math.max(1, T.L.G + C.height - 1 - (cr.ys + 0.6));

/* ------------------------------------------------------------------ the calls */

function startCall(T) {
  const V = T.def.vessels, { name, line } = V[T.calls % V.length];
  T.calls++;
  T.call = { n: T.calls, name, line, t0: T.t, moves: 0 };
  for (const cr of T.cranes) {
    cr.dis = T.def.call.perBay * cr.bays.length;
    cr.load = T.def.call.perBay * cr.bays.length;
  }
  ev(T, { type: 'vesselBerthed', name, line, call: T.calls });
  log(T, `${name} (${line}) alongside: ${T.cranes.reduce((s, c) => s + c.dis, 0)} off, ${T.cranes.reduce((s, c) => s + c.load, 0)} on`);
}
function endCall(T) {
  const C0 = T.call;
  ev(T, { type: 'vesselSailed', name: C0.name, line: C0.line, call: C0.n, moves: C0.moves, minutes: (T.t - C0.t0) / 60 });
  log(T, `${C0.name} sails: ${C0.moves} moves in ${((T.t - C0.t0) / 60).toFixed(1)} min`);
  T.call = null;
  T.nextCall = T.t + T.def.call.pause;
}
function ev(T, e) {
  const w = T.sim?.world;
  const o = { time: w?.time ?? T.t, ...e, terminal: true };
  T.events.push(o);
  if (T.events.length > 200) T.events.splice(0, 50);
  w?.events?.push(o);
}
function log(T, s) {
  T.log.push(`${T.t.toFixed(0)} s ${s}`);
  if (T.log.length > 150) T.log.splice(0, 50);
}

/* ------------------------------------------------------------------ motion: one axis */

/** An axis of a machine towards `to` (trapezoidal: vmax, a); true when it is there and stopped. */
/**
 * A machine's hoist speed (m/s) by its motor track: its keyed speed at its drum, unless the load (the box and the
 * spreader, going up) is over its torque: stalled (0), a hoistStalled event when it starts.
 */
function hoistSpeed(T, R, clip, o, spreaderKg, up) {
  const M = rigTrack(R, clip, { kind: 'motor', joint: 'hoist' });
  if (!M) return 0;
  const load = up ? ((o.box?.kg ?? 0) + spreaderKg) * G * M.arm : 0;
  const A = answerMotor(M, load, M.kv.length ? M.kv[0] : 0, (o.motor ??= { speed: 0, torque: 0, stalled: false, margin: 0, force: 0 }));
  if (A.stalled && !o.stalled) T.events.push({ type: 'hoistStalled', what: `${clip === 'hoist' ? 'carrier' : 'crane'} ${o.i}`, box: o.box?.id ?? null, kg: o.box?.kg ?? 0, torque: load, max: M.maxTorque });
  o.stalled = A.stalled;
  return A.speed * M.arm;
}

function axis(o, k, to, vmax, a, dt) {
  const d = to - o[k];
  let v = o.v[k];
  if (Math.abs(d) < 0.004 && Math.abs(v) < 0.04) {
    o[k] = to;
    o.v[k] = 0;
    return true;
  }
  const want = Math.sign(d) * Math.min(vmax, Math.sqrt(2 * a * Math.abs(d)));
  const dv = want - v;
  v += Math.sign(dv) * Math.min(Math.abs(dv), a * 1.6 * dt);
  let s = v * dt;
  if (Math.sign(s) === Math.sign(d) && Math.abs(s) >= Math.abs(d)) {
    s = d;
    v = 0;
  }
  o[k] += s;
  o.v[k] = v;
  return false;
}

/* ------------------------------------------------------------------ the step */

export function stepTerminal(sim, dt) {
  const T = sim?.world?.terminal;
  if (!T || !(dt > 0)) return;
  // (a long step, a frame after a stall: at most 2 s of the terminal, in sub-steps of 0.1 s)
  dt = Math.min(dt, 2);
  const n = Math.max(1, Math.ceil(dt / 0.1 - 1e-9));
  const h = dt / n;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  for (let k = 0; k < n; k++) tick(T, h);
  T.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
}

function tick(T, dt) {
  T.t += dt;
  if (!T.call && T.t >= T.nextCall) startCall(T);
  for (const cr of T.cranes) stepCrane(T, cr, dt);
  dispatch(T);
  compactQueues(T);
  // (who is in whose way: worked out once for all the carriers)
  const sees = T.carriers.map((c) => T.carriers.map((o) => o !== c && aheadOf(c, o)));
  T.carriers.forEach((c, i) => stepCarrier(T, c, dt, sees, i));
  for (const b of T.boxes) if (b.at.k === 'crane' || b.at.k === 'carrier') placeBox(T, b);
  // the call done: every crane through its moves, nothing between the ship and the yard
  if (T.call && T.cranes.every((cr) => !cr.dis && !cr.load && !cr.ops.length) && !T.slots.length && T.carriers.every((c) => !c.job)) endCall(T);
}

/* ------------------------------------------------------------------ the cranes */

const run = (m, ops) => {
  m.ops = ops;
  m.oi = 0;
  m.opT = 0;
};
const deckY = (T, st, h = st.boxes.length) => T.L.ship.floor + h * CH;
/**
 * How far her stack's top (y, as built, at the stack st) is up from where she was built, now (her float's heave, roll and
 * pitch: sim/shipAfloat.js carried; FEAT-269, WP-PORTROUTES): the spreader lowered onto her deck follows it (her few
 * centimetres); 0 for a hull that stays.
 */
export function terminalDeckRise(T, st, y) {
  const M = terminalShipMotion(T, T.sim?.world);
  if (!M) return 0;
  const q = carried(M, [T.L.ship.bays[st.bay], y, T.L.ship.rows[st.row]], [0, 0, 0]);
  return Number.isFinite(q[1]) ? q[1] - y : 0;
}

function gantryOk(T, cr, x) {
  return T.cranes.every((o) => o === cr || (Math.abs(o.x - x) >= C.clear && Math.abs(o.xGoal - x) >= C.clear));
}
/**
 * A crane kept from its bay by another (its bay chosen a move ahead, FEAT-194: the other has come near it since): an
 * idle one there steps aside along its rails, clear of that bay; of two that keep each other from their bays, the
 * higher number steps back first.
 */
function makeWay(T, cr, x) {
  for (const o of T.cranes) {
    if (o === cr || (Math.abs(o.x - x) >= C.clear && Math.abs(o.xGoal - x) >= C.clear)) continue;
    const op = o.ops[o.oi];
    const idle = !op;
    const mutual = op?.k === 'x' && !gantryOk(T, o, op.to) && Math.abs(cr.x - op.to) < C.clear && cr.i > o.i;
    if (idle) {
      const to = x + Math.sign(o.x - x || 1) * (C.clear + 0.5);
      if (gantryOk(T, o, to)) run(o, [{ k: 'x', to }]);
    } else if (mutual) {
      const to = op.to + Math.sign(cr.x - op.to || 1) * (C.clear + 0.5);
      if (gantryOk(T, cr, to) && cr.ops[cr.oi]?.to !== to) cr.ops.splice(cr.oi, 0, { k: 'x', to });
    }
  }
}
/** No carrier under a crane's drop (within laneBand of the lane, clearUnder past its half-length along it). */
function laneClear(T, x, but = null) {
  const LN = T.L.lanes;
  return T.carriers.every((c) => c === but || Math.abs(c.z - LN.T) > K.laneBand || Math.abs(c.x - x) > K.half + K.clearUnder);
}

function stepCrane(T, cr, dt) {
  // the spreader's swing: a pendulum on its ropes, driven by the trolley's acceleration, damped
  const Lr = ropeLen(T, cr);
  const al = -(G / Lr) * Math.sin(cr.th) - (cr.aT / Lr) * Math.cos(cr.th) - C.swayDamp * cr.om;
  cr.om += al * dt;
  cr.th += cr.om * dt;
  cr.aT = 0;
  if (cr.oi >= cr.ops.length) {
    cr.ops = [];
    plan(T, cr);
    if (!cr.ops.length) return;
  }
  const op = cr.ops[cr.oi];
  cr.opT += dt;
  if (doOp(T, cr, op, dt)) {
    cr.oi++;
    cr.opT = 0;
  }
}

function doOp(T, cr, op, dt) {
  switch (op.k) {
    // (a joint of the crane's rig moved by its own motion: the hoist, loaded or empty; the trolley, whose
    // acceleration swings the spreader; the gantry, kept clear of the next crane)
    case 'ys': {
      const M = CRANE_JOINTS.ys.motion;
      // (onto her deck: where it is now, afloat)
      const to = op.deck ? op.to + terminalDeckRise(T, op.deck, op.to) : op.to;
      return axis(cr, 'ys', to, hoistSpeed(T, CRANE_FORCES, cr.box ? 'hoistLoaded' : 'hoistEmpty', cr, C.spreaderKg, to > cr.ys), M.a, dt);
    }
    case 'tz': {
      const v0 = cr.v.tz, M = CRANE_JOINTS.tz.motion;
      const done = axis(cr, 'tz', op.to, M.v, M.a, dt);
      cr.aT = (cr.v.tz - v0) / dt;
      return done;
    }
    case 'x': {
      if (!gantryOk(T, cr, op.to) && Math.abs(cr.x - op.to) > 0.01 && cr.xGoal !== op.to) {
        makeWay(T, cr, op.to);
        return false;
      }
      cr.xGoal = op.to;
      const M = CRANE_JOINTS.x.motion;
      return axis(cr, 'x', op.to, M.v, M.a, dt);
    }
    case 'settle':
      return (Math.abs(cr.th) < C.settleAngle && Math.abs(cr.om) < C.settleRate) || cr.opT > C.settleMax;
    case 'until':
      return op.f();
    case 'pause':
      return cr.opT >= op.s;
    case 'do':
      op.f();
      return true;
  }
  return true;
}

/**
 * A quay slot: the apron's lane opposite a bay of the ship (a crane sets a box down there, and a carrier brings one;
 * the bays a box's length and more apart): its key among the dispatch's places, held by the box set down there.
 */
const quayKey = (bay) => `quay:${bay}`;

/** The crane's next move (or none): discharge, then load, then home. Each move a job of the dispatch, the crane's own. */
function plan(T, cr) {
  const LN = T.L.lanes, D = T.D, P = D.rules.prio;
  const L = T.L, G = L.G, top = G + C.travel;
  if (T.call && cr.dis > 0) {
    // the highest stack of its bays (ties: the nearest), reachable without meeting another crane
    let best = null, bs = -Infinity;
    for (const i of cr.bays) {
      if (!gantryOk(T, cr, L.ship.bays[i])) continue;
      for (const st of T.ship[i]) {
        if (!st.boxes.length || D.holder(st.key)) continue;
        const sc = st.boxes.length * 100 - Math.abs(L.ship.bays[i] - cr.x) - (st.row % 2) * 0.1;
        if (sc > bs) {
          bs = sc;
          best = st;
        }
      }
    }
    if (!best) {
      if (!cr.bays.some((i) => T.ship[i].some((st) => st.boxes.length))) cr.dis = 0;
      return;
    }
    D.reserve(best.key, cr);
    const x = L.ship.bays[best.bay], z = L.ship.rows[best.row];
    cr.st = best;
    // (its move, and the carrier's job that waits for it: the box from under the crane to the yard)
    const mv = D.give(D.job({ kind: 'discharge', only: cr, data: { crane: cr } }), cr, T.t);
    D.start(mv, T.t);
    const slot = { x: 0, z: LN.T, bay: best.bay, box: null, kind: 'import', crane: cr, carrier: null, t: 0 };
    const imp = D.job({ kind: 'import', prio: P.import, after: [mv], needs: { kind: 'straddleCarrier', load: 1 }, data: { crane: cr, slot } });
    run(cr, [
      { k: 'ys', to: top },
      { k: 'x', to: x },
      { k: 'tz', to: z },
      { k: 'settle' },
      { k: 'ys', to: deckY(T, best), deck: best },
      { k: 'pause', s: C.lock },
      { k: 'do', f: () => {
        const b = best.boxes.pop();
        D.release(best.key, cr);
        b.at = { k: 'crane', cr };
        cr.box = b;
        T.stats.discharged++;
      } },
      { k: 'ys', to: top },
      { k: 'tz', to: LN.T },
      // (the quay slot under it free: no box still waiting there, and no carrier under it; then it is the box's)
      { k: 'until', f: () => D.holder(quayKey(slot.bay)) == null && laneClear(T, cr.x) && D.reserve(quayKey(slot.bay), slot) },
      { k: 'settle' },
      { k: 'ys', to: G + CH },
      { k: 'pause', s: C.unlock },
      { k: 'do', f: () => {
        const b = cr.box;
        cr.box = null;
        slot.x = cr.x;
        slot.box = b;
        slot.t = T.t;
        imp.at = [slot.x, slot.z];
        b.at = { k: 'ground', slot };
        placeBox(T, b);
        T.slots.push(slot);
        cr.dis--;
        T.call.moves++;
        D.done(mv, T.t);
      } },
      { k: 'ys', to: top },
    ]);
    return;
  }
  if (T.call && cr.load > 0) {
    // the lowest stack of its bays with room (ties: the nearest), and the export box asked for it: a carrier's job, a box
    // from the yard to the quay slot opposite its bay; the crane's move waits for it. The next one asked for already
    // (rules.lookahead moves ahead: its stack chosen and reserved now, its box fetched while this one is worked)
    const want = () => {
      let st = null, bs = -Infinity;
      for (const i of cr.bays) {
        if (!gantryOk(T, cr, L.ship.bays[i])) continue;
        for (const o of T.ship[i]) {
          if (o.boxes.length >= C.maxTiers || D.holder(o.key)) continue;
          const sc = -o.boxes.length * 100 - Math.abs(L.ship.bays[i] - cr.x);
          if (sc > bs) {
            bs = sc;
            st = o;
          }
        }
      }
      if (!st) return null;
      D.reserve(st.key, cr);
      const x = L.ship.bays[st.bay];
      return { st, exp: D.job({ kind: 'export', prio: P.export, needs: { kind: 'straddleCarrier', load: 1 }, data: { crane: cr, x, slot: { x, z: LN.T, bay: st.bay, box: null, kind: 'export', crane: cr, carrier: null, t: 0 } } }) };
    };
    const W = cr.pre.shift() ?? want();
    if (!W) return;
    while (cr.pre.length < Math.min(D.rules.lookahead ?? 0, cr.load - 1)) {
      const n = want();
      if (!n) break;
      cr.pre.push(n);
    }
    const best = W.st, exp = W.exp;
    const x = L.ship.bays[best.bay], z = L.ship.rows[best.row];
    const mv = D.give(D.job({ kind: 'load', only: cr, after: [exp], data: { crane: cr } }), cr, T.t);
    D.start(mv, T.t);
    const slot = exp.data.slot;
    run(cr, [
      { k: 'ys', to: top },
      { k: 'x', to: x },
      { k: 'tz', to: LN.T },
      { k: 'until', f: () => D.ready(mv) && laneClear(T, cr.x) },
      { k: 'settle' },
      { k: 'ys', to: G + CH },
      { k: 'pause', s: C.lock },
      { k: 'do', f: () => {
        T.slots.splice(T.slots.indexOf(slot), 1);
        D.release(quayKey(slot.bay), slot);
        const b = slot.box;
        b.at = { k: 'crane', cr };
        cr.box = b;
      } },
      { k: 'ys', to: top },
      { k: 'tz', to: z },
      { k: 'settle' },
      { k: 'ys', to: deckY(T, best, best.boxes.length + 1), deck: best },
      { k: 'pause', s: C.unlock },
      { k: 'do', f: () => {
        const b = cr.box;
        cr.box = null;
        best.boxes.push(b);
        D.release(best.key, cr);
        b.at = { k: 'ship', st: best };
        placeBox(T, b);
        cr.load--;
        T.stats.loaded++;
        T.call.moves++;
        D.done(mv, T.t);
      } },
      { k: 'ys', to: top },
    ]);
    return;
  }
  // nothing to do: home (out of the others' way), the trolley back over the apron
  if (Math.abs(cr.x - cr.home) > 0.01 && gantryOk(T, cr, cr.home)) run(cr, [{ k: 'ys', to: top }, { k: 'tz', to: LN.T - C.homeBack }, { k: 'x', to: cr.home }]);
}

/* ------------------------------------------------------------------ the dispatcher */

/** The carriers free for a job: stopped, without one, not broken; of those in the queue only the first in its lane. */
function freeCarriers(T) {
  const out = [];
  for (const c of T.carriers) {
    if (c.broken || c.job || c.oi < c.ops.length) continue;
    if (c.queued && T.queue[c.queued][0] !== c) continue;
    out.push(c);
  }
  return out;
}

/**
 * A quay slot an export may be booked after (FEAT-194): its box down already (an export's, waiting for the crane); or
 * the carrier of the box that holds it on the apron's lane, before the slot (on its way: the one booked after it comes
 * onto the lane behind it, the lane one way); none booked yet.
 */
function quayAfter(T, q) {
  const D = T.D, h = D.holder(q);
  if (!h || D.booked(q).length) return false;
  if (h.kind === 'export' && T.slots.includes(h)) return true;
  const I = h.carrier;
  return !!I && onApron(T, I, h.x);
}
/** On the apron's lane, before x (the lane runs east). */
const onApron = (T, c, x) => Math.abs(c.z - T.L.lanes.T) <= 0.5 && c.x >= T.L.lanes.xW - 1 && c.x <= x + 0.5;
/**
 * May this carrier take this job (where it is): an export booked after a box whose carrier is on the apron's lane goes
 * to a carrier behind that one (not one on the lane ahead of it: it would come first and wait over the slot).
 */
function mayTake(T, j, c) {
  if (j.kind !== 'export') return true;
  const q = quayKey(j.data.slot.bay), h = T.D.holder(q);
  if (!h || h === j.data.slot || T.slots.includes(h) || !h.carrier) return true;
  return !(onApron(T, c, j.data.slot.x) && c.x > h.carrier.x);
}

/** How far a free carrier drives to a job's start (m): along its lanes (one way), its route's points. */
function wayTo(T, c, j) {
  const to = j.kind === 'import' ? { k: 'T', x: j.data.slot.x }
    : { k: 'row', block: j.data.src.block, row: j.data.src.row, x: T.L.blocks[j.data.src.block].bayX[j.data.src.bay] };
  const pts = waypoints(T, c, to);
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return d;
}

/** A job's places, as it is handed out (false: not now): an import's yard stack; an export's quay slot and its yard stack. */
function claimOf(T, j) {
  const D = T.D;
  if (j.kind === 'import') {
    if (j.data.dest) return true;
    const dest = yardStack(T, 'in');
    if (!dest) return false;
    D.reserve(dest.key, j);
    j.data.dest = dest;
    return true;
  }
  if (j.kind === 'export') {
    const cr = j.data.crane;
    // (the quay slot free; or its import box's carrier ahead on the apron's lane, on its way to it: booked after it)
    const q = quayKey(j.data.slot.bay);
    if (D.holder(q) !== j.data.slot && !D.reserve(q, j.data.slot)) {
      // (or an export box there before it: its carrier waits short of the slot until the crane has taken that one up)
      if (!quayAfter(T, q)) return false;
      D.book(q, j.data.slot);
    }
    let src = j.data.src;
    if (!src) {
      src = yardStack(T, 'out');
      if (!src) {
        D.release(q, j.data.slot);
        return false;
      }
      D.reserve(src.key, j);
      j.data.src = src;
    }
    const B = T.L.blocks[src.block];
    return { at: [B.bayX[src.bay], B.rowZ[src.row]] };
  }
  return false;
}

function dispatch(T) {
  const D = T.D;
  watch(T);
  // the ready jobs to the free carriers, each to the one nearest in time to its start (the rest: to the queue)
  const free = freeCarriers(T).map((c) => ({ id: c, kind: 'straddleCarrier', cap: 1, x: c.x, z: c.z, speed: K.vEmpty }));
  const given = D.assign(free, { now: T.t, claim: (j) => claimOf(T, j), travel: (m, at, j) => wayTo(T, m.id, j), may: (j, m) => mayTake(T, j, m.id) });
  for (const [j, m] of given) (j.kind === 'import' ? importJob : exportJob)(T, m.id, j);
  for (const m of free) if (!given.some(([, g]) => g === m) && !m.id.queued) goPark(T, m.id);
}

/**
 * The jobs overdue: a broken carrier's job not begun handed on (its places kept: the job's); one not begun in time, or
 * whose carrier has stood stuck, handed on when the carrier is between its routes (it can turn from there), else an
 * event (once). A job begun on a broken carrier stays with it (its box is on it): an event.
 */
function watch(T) {
  const D = T.D;
  for (const { job: j, why } of D.overdue(T.t, (m) => (T.carriers.includes(m) ? { broken: m.broken, stuck: m.waitT } : {}))) {
    const c = j.machine;
    const between = !c.ops[c.oi] || c.ops[c.oi].k !== 'drive';
    if (j.state === 'assigned' && (why === 'broken' || between)) {
      if (!c.broken) {
        c.ops = [];
        c.oi = 0;
      }
      if (c.job?.job === j) c.job = null;
      if (j.data.slot && j.kind === 'import') j.data.slot.carrier = null;
      D.unassign(j);
      ev(T, { type: 'jobHandedOn', job: j.kind, carrier: c.i, why });
      log(T, `carrier ${c.i} ${why}: its ${j.kind} job handed on`);
    } else if (j.data.late !== why) {
      j.data.late = why;
      ev(T, { type: 'jobOverdue', job: j.kind, carrier: c.i, why, begun: j.state === 'started' });
    }
  }
}

/** A stack of the yard to put a box on ('in': the lowest with room) or take one from ('out': the highest); not reserved. */
function yardStack(T, way) {
  let best = null, bs = -Infinity;
  for (const bl of T.yard)
    for (const bay of bl)
      for (const st of bay) {
        if (T.D.holder(st.key)) continue;
        const B = T.L.blocks[st.block];
        if (way === 'in' ? st.boxes.length >= B.tiers : !st.boxes.length) continue;
        const sc = (way === 'in' ? -st.boxes.length : st.boxes.length) * 10 + T.R();
        if (sc > bs) {
          bs = sc;
          best = st;
        }
      }
  return best;
}

/**
 * A carrier broken down (FEAT-194): stopped, towed off the lanes (beside the queue's far turn: the rules' tow), out of
 * its lanes and its queue; the job it had not begun handed on by the dispatch (a box on it stays with it).
 */
export function breakCarrier(T, c) {
  if (c.broken) return;
  const LN = T.L.lanes, tow = T.D.rules.tow ?? [14, 8];
  c.broken = true;
  c.v = 0;
  if (c.route) for (const g of c.route.gates) if (g.zone && g.held) releaseZone(T, c, g);
  T.D.leaveAll(c);
  if (c.queued) {
    if (!T.queue[c.queued].includes(c)) T.pend[c.queued]--;
    leaveQueue(T, c);
  }
  c.ops = [];
  c.oi = 0;
  c.route = null;
  const k = T.carriers.filter((o) => o.broken).length - 1;
  c.x = LN.xFar2 + tow[0] + k * (2 * K.halfW + 1);
  c.z = LN.Q + tow[1];
  c.where = { k: 'park', lane: 'Q', idx: -1 };
  ev(T, { type: 'carrierBroken', carrier: c.i, box: c.box?.id ?? null });
}
/** Mended: back to work (it drives from where it was towed onto the queue's far turn, to the queue). */
export function repairCarrier(T, c) {
  if (!c.broken) return;
  c.broken = false;
  ev(T, { type: 'carrierRepaired', carrier: c.i });
}

/* ------------------------------------------------------------------ the carriers' jobs */

const rowClear = (T, st, loaded) => {
  const B = T.L.blocks[st.block];
  return loaded ? B.tiers * CH + 0.5 : B.tiers * CH + 0.4 - CH;
};

function leaveQueue(T, c) {
  if (!c.queued) return;
  const q = T.queue[c.queued];
  const k = q.indexOf(c);
  if (k >= 0) q.splice(k, 1);
  c.queued = null;
}
/** The queues move up: each stopped carrier in a lane to its place in the line (forward: east). */
function compactQueues(T) {
  for (const lane of ['T', 'Q']) {
    T.queue[lane].forEach((o, k) => {
      if (o.job || o.oi < o.ops.length || o.where.k !== 'park' || o.where.idx === k) return;
      run(o, [{ k: 'drive', to: { k: 'park', lane, idx: k, move: true } }]);
    });
  }
}

function importJob(T, c, j) {
  const D = T.D, s = j.data.slot, dest = j.data.dest;
  leaveQueue(T, c);
  s.carrier = c;
  c.job = { kind: 'import', slot: s, dest, job: j };
  const B = T.L.blocks[dest.block];
  run(c, [
    { k: 'drive', to: { k: 'T', x: s.x } },
    { k: 'hoist', to: 0 },
    { k: 'pause', s: K.lock },
    { k: 'do', f: () => {
      T.slots.splice(T.slots.indexOf(s), 1);
      D.release(quayKey(s.bay), s);
      s.box.at = { k: 'carrier', c };
      c.box = s.box;
      D.start(j, T.t);
    } },
    { k: 'lift', to: rowClear(T, dest, true) },
    { k: 'drive', to: { k: 'row', block: dest.block, row: dest.row, x: B.bayX[dest.bay] } },
    { k: 'hoist', to: dest.boxes.length * CH, live: () => dest.boxes.length * CH },
    { k: 'pause', s: K.unlock },
    { k: 'do', f: () => {
      const b = c.box;
      c.box = null;
      dest.boxes.push(b);
      D.release(dest.key, j);
      b.at = { k: 'yard', st: dest };
      placeBox(T, b);
      T.stats.yardIn++;
    } },
    { k: 'hoist', to: rowClear(T, dest, false) },
    { k: 'do', f: () => {
      c.job = null;
      D.done(j, T.t);
    } },
  ]);
}

function exportJob(T, c, j) {
  const D = T.D, src = j.data.src, cr = j.data.crane, x = j.data.x, slot = j.data.slot;
  const LN = T.L.lanes;
  leaveQueue(T, c);
  c.job = { kind: 'export', src, crane: cr, job: j };
  const B = T.L.blocks[src.block];
  run(c, [
    { k: 'lift', to: rowClear(T, src, false) },
    { k: 'drive', to: { k: 'row', block: src.block, row: src.row, x: B.bayX[src.bay] } },
    { k: 'hoist', to: (src.boxes.length - 1) * CH },
    { k: 'pause', s: K.lock },
    { k: 'do', f: () => {
      const b = src.boxes.pop();
      D.release(src.key, j);
      b.at = { k: 'carrier', c };
      c.box = b;
      T.stats.yardOut++;
      D.start(j, T.t);
    } },
    { k: 'hoist', to: rowClear(T, src, true) },
    // (the quay slot not yet its own (booked after a box there): it waits short of it, clear of the crane's drop)
    { k: 'drive', to: { k: 'T', x: x - K.half - K.clearUnder - 1 }, skip: () => D.holder(quayKey(slot.bay)) === slot },
    { k: 'until', f: () => D.holder(quayKey(slot.bay)) === slot },
    { k: 'drive', to: { k: 'T', x } },
    // (not under a crane lowering or hoisting a box: the crane waits for it to go, and it for the crane)
    { k: 'hoist', to: 0 },
    { k: 'pause', s: K.unlock },
    { k: 'do', f: () => {
      const b = c.box;
      c.box = null;
      slot.box = b;
      slot.carrier = c;
      slot.t = T.t;
      b.at = { k: 'ground', slot };
      placeBox(T, b);
      T.slots.push(slot);
    } },
    { k: 'lift', to: K.dropLift },
    { k: 'drive', to: { k: 'T', x: Math.min(x + K.passOn, LN.xOn) } },
    { k: 'do', f: () => {
      slot.carrier = null;
      c.job = null;
      D.done(j, T.t);
    } },
  ]);
}

/**
 * To the queue: the lane with fewer in it (or on their way to it); its place in the line given
 * when it comes into the lane (so none has to pass another standing in it), then up to it.
 */
function goPark(T, c) {
  const lane = T.queue.T.length + T.pend.T <= T.queue.Q.length + T.pend.Q ? 'T' : 'Q';
  T.pend[lane]++;
  c.queued = lane;
  const q = T.queue[lane];
  let idx = 0;
  run(c, [
    { k: 'lift', to: K.bTop - CH },
    { k: 'drive', to: { k: 'park', lane, idx: 'entry' } },
    { k: 'do', f: () => {
      T.pend[lane]--;
      q.push(c);
      idx = q.length - 1;
    } },
    { k: 'drive', to: { k: 'park', lane, get idx() { return idx; }, move: true } },
  ]);
}

/* ------------------------------------------------------------------ routes */

/**
 * The points of its way from where it is to `to` (a carrier's routes follow the lanes): from the
 * apron's lane (east), the yard's front lane (west), a row (west), its queue (east); to a point on
 * the apron's lane, a bay in a row, a spot in a queue.
 */
function waypoints(T, c, to) {
  const LN = T.L.lanes;
  const L = T.L;
  const pts = [[c.x, c.z]];
  let st = c.where; // where it is now: { k: 'T' | 'B' | 'row' | 'park', ... }
  const toB = () => {
    // onto the yard's front lane, heading west
    if (st.k === 'T') {
      pts.push([LN.xE, LN.T], [LN.xE, LN.B]);
    } else if (st.k === 'row') {
      const B = L.blocks[st.block];
      pts.push([B.gapW, L.blocks[st.block].rowZ[st.row]], [B.gapW, LN.B]);
    } else if (st.k === 'park') {
      const z = LN[st.lane];
      const xf = st.lane === 'T' ? LN.xFar : LN.xFar2;
      pts.push([xf, z], [xf, LN.B]);
    }
    st = { k: 'B', x: pts.at(-1)[0] };
  };
  const toT = () => {
    // onto the apron's lane heading east (from the yard's front lane: round its west end)
    if (st.k !== 'T') {
      if (st.k !== 'B') toB();
      pts.push([LN.xW, LN.B], [LN.xW, LN.T]);
      st = { k: 'T', x: LN.xW };
    }
  };
  if (to.k === 'T') {
    if (st.k === 'T' && to.x >= c.x - 0.5) pts.push([to.x, LN.T]);
    else {
      if (st.k === 'T') toB();
      toT();
      pts.push([to.x, LN.T]);
    }
  } else if (to.k === 'row') {
    const B = L.blocks[to.block];
    const zr = B.rowZ[to.row];
    const Bo = st.k === 'row' ? L.blocks[st.block] : null;
    if (st.k === 'row' && st.block === to.block && st.row === to.row && to.x <= c.x + 0.5) pts.push([to.x, zr]);
    else if (Bo && Math.abs(Bo.gapW - B.gapE) < 0.5) {
      // (out of a row of the block east of it: across the gap into the row, west, no way round)
      pts.push([Bo.gapW, Bo.rowZ[st.row]], [B.gapE, zr], [to.x, zr]);
    } else {
      toB();
      // (its way in, the gap east of the block, is behind it: round again)
      if (st.x < B.gapE + 0.5) {
        toT();
        pts.push([LN.xE, LN.T], [LN.xE, LN.B]);
      }
      pts.push([B.gapE, LN.B], [B.gapE, zr], [to.x, zr]);
    }
  } else if (to.k === 'park') {
    const z = LN[to.lane];
    if (to.move) pts.push([LN.park[to.idx], z]);
    else {
      // (to the lane's entry: into it from the apron's lane, east of the cranes)
      toT();
      if (to.lane === 'Q') pts.push(...LN.entryQ);
      else pts.push([LN.entry, LN.T]);
    }
  }
  // (no zero-length legs)
  return pts.filter((p, i) => i === 0 || hyp(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.05);
}

/** A route along points: the corners rounded (arcs of up to rMax), sampled every ~0.5 m; its corners' speeds; its gates. */
export function makeRoute(pts, rMax = K.rMax) {
  const xs = [], zs = [];
  const corners = [];
  const push = (x, z) => {
    xs.push(x);
    zs.push(z);
  };
  push(pts[0][0], pts[0][1]);
  let from = pts[0];
  for (let i = 1; i < pts.length; i++) {
    const P = pts[i];
    let to = P;
    let arc = null;
    if (i < pts.length - 1) {
      const N = pts[i + 1];
      const l1 = hyp(P[0] - pts[i - 1][0], P[1] - pts[i - 1][1]), l2 = hyp(N[0] - P[0], N[1] - P[1]);
      const u1 = [(P[0] - pts[i - 1][0]) / l1, (P[1] - pts[i - 1][1]) / l1], u2 = [(N[0] - P[0]) / l2, (N[1] - P[1]) / l2];
      const th = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])));
      if (th > 0.01) {
        const tn = Math.tan(th / 2);
        const R = Math.max(0.5, Math.min(rMax, (0.48 * Math.min(l1, l2)) / tn));
        const d = R * tn;
        const A = [P[0] - u1[0] * d, P[1] - u1[1] * d], Bp = [P[0] + u2[0] * d, P[1] + u2[1] * d];
        const side = Math.sign(u1[0] * u2[1] - u1[1] * u2[0]);
        const n = [-u1[1] * side, u1[0] * side];
        const Cc = [A[0] + n[0] * R, A[1] + n[1] * R];
        arc = { A, B: Bp, C: Cc, R, th, side };
        to = A;
      }
    }
    // the straight to `to`
    const l = hyp(to[0] - from[0], to[1] - from[1]);
    const m = Math.max(1, Math.ceil(l / 0.5));
    for (let k = 1; k <= m; k++) push(from[0] + ((to[0] - from[0]) * k) / m, from[1] + ((to[1] - from[1]) * k) / m);
    if (arc) {
      const a0 = Math.atan2(arc.A[1] - arc.C[1], arc.A[0] - arc.C[0]);
      const m2 = Math.max(2, Math.ceil((arc.R * arc.th) / 0.4));
      const i0 = xs.length - 1;
      for (let k = 1; k <= m2; k++) {
        const a = a0 + arc.side * arc.th * (k / m2);
        push(arc.C[0] + Math.cos(a) * arc.R, arc.C[1] + Math.sin(a) * arc.R);
      }
      corners.push({ i0, i1: xs.length - 1, v: Math.sqrt(K.aLat * arc.R) });
      from = arc.B;
    } else from = to;
  }
  const n = xs.length;
  const cum = new Float64Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + hyp(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
  for (const k of corners) {
    k.s0 = cum[k.i0];
    k.s1 = cum[k.i1];
  }
  return { x: xs, z: zs, cum, len: cum[n - 1], corners, gates: [], s: 0 };
}

/** The point and heading s along a route (into c.x, c.z, c.ux, c.uz, c.yaw). */
function poseAt(R, s, c) {
  if (R.cum.length < 2) return;
  const P = alongPath(R, s, (R.at ??= [0, 0, 0, 0]));
  c.x = P[0];
  c.z = P[1];
  const ux = P[2], uz = P[3];
  if (hyp(ux, uz) > 0.5) {
    c.ux = ux;
    c.uz = uz;
    c.yaw = Math.atan2(-uz, ux);
  }
}

/** Its gates: where it waits for a gap (two-way: one direction at a time), and before a row until its box is over the stacks. */
function gatesOf(T, c, R, to) {
  const n = R.x.length;
  const inZ = (Z, i) => R.x[i] >= Z.x0 && R.x[i] <= Z.x1 && R.z[i] >= Z.z0 && R.z[i] <= Z.z1;
  const dist = (Z, i) => Math.max(Z.x0 - R.x[i], R.x[i] - Z.x1, Z.z0 - R.z[i], R.z[i] - Z.z1, 0);
  for (const Z of T.L.zones) {
    for (let i = 0; i < n; i++) {
      if (!inZ(Z, i)) continue;
      let j = i;
      while (j < n - 1 && inZ(Z, j + 1)) j++;
      // (the way it goes through: north or south)
      const dz = R.z[j] - R.z[i];
      const dir = Z.excl || Math.abs(dz) < 1 ? 0 : Math.sign(dz);
      // (where it waits: far enough back that one coming out the other way passes it)
      let g = i;
      while (g > 0 && dist(Z, g) < K.half + K.halfW + 1) g--;
      R.gates.push({ s: R.cum[g], zone: Z, dir, enter: R.cum[i], exit: R.cum[j] + K.half + 1 });
      i = j;
    }
  }
  // (into a row: the box carried over its stacks)
  if (to.k === 'row') {
    const B = T.L.blocks[to.block];
    for (let i = 0; i < n; i++)
      if (R.x[i] <= B.x1 + 0.5 && Math.abs(R.z[i] - B.rowZ[to.row]) < 0.3 && R.z[i] >= B.z0 && R.z[i] <= B.z1) {
        R.gates.push({ s: Math.max(0, R.cum[i] - K.half - 0.5), lift: true });
        break;
      }
  }
}

/** Is o in c's way: ahead of it within reach, across its path (its own frame). */
function aheadOf(c, o) {
  const dx = o.x - c.x, dz = o.z - c.z;
  const f = dx * c.ux + dz * c.uz;
  const l = Math.abs(dx * c.uz - dz * c.ux);
  return f > 0 && f < 2 * K.half + K.gap + 6 && l < 2 * K.halfW + 0.6 ? f : 0;
}

/* ------------------------------------------------------------------ a carrier's step */

function stepCarrier(T, c, dt, sees, i) {
  // the hoist: towards its goal while it drives (and while it waits)
  axisB(T, c, dt);
  if (c.broken || c.oi >= c.ops.length) {
    c.v = 0;
    return;
  }
  const op = c.ops[c.oi];
  c.opT += dt;
  let done = false;
  switch (op.k) {
    case 'drive':
      // (a leg not needed when it comes to it: skipped)
      if (!op.R && op.skip?.()) {
        done = true;
        break;
      }
      done = drive(T, c, op, dt, sees, i);
      break;
    case 'hoist': {
      const to = op.live ? op.live() : op.to;
      c.bGoal = to;
      done = Math.abs(c.b - to) < 0.005;
      break;
    }
    case 'lift':
      // (set going: it goes on while it drives)
      c.bGoal = op.to;
      done = true;
      break;
    case 'pause':
      done = c.opT >= op.s;
      break;
    case 'until':
      done = op.f();
      break;
    case 'do':
      op.f();
      done = true;
      break;
  }
  if (done && c.ops[c.oi] === op) {
    c.oi++;
    c.opT = 0;
  }
}
function axisB(T, c, dt) {
  const d = c.bGoal - c.b;
  const s = Math.sign(d) * Math.min(Math.abs(d), hoistSpeed(T, CARRIER_FORCES, 'hoist', c, K.spreaderKg, d > 0) * dt);
  c.b += s;
}

function drive(T, c, op, dt, sees, i) {
  const LN = T.L.lanes;
  if (!op.R) {
    const pts = waypoints(T, c, op.to);
    op.R = makeRoute(pts);
    gatesOf(T, c, op.R, op.to);
    c.route = op.R;
  }
  const R = op.R;
  const loaded = !!c.box;
  const vmax = loaded ? K.vLoad : K.vEmpty;
  const s = R.s;
  // the speed it may have here: the end, its corners, its gates, what is in its way
  // (to a stop at its end: the last centimetres at a creep, so that it stops as it brakes)
  const dEnd = R.len - s;
  let vt = Math.min(vmax, Math.max(Math.sqrt(2 * K.b * Math.max(0, dEnd - 0.04)), dEnd > 0.02 ? 0.1 : 0));
  for (const k of R.corners) {
    if (k.s1 < s) continue;
    vt = Math.min(vt, Math.sqrt(k.v * k.v + 2 * K.b * Math.max(0, k.s0 - s)));
  }
  let held = false;
  // (the nearest carrier ahead in its line: of two that see each other, at a merge, the lower number's)
  let ahead = null, af = Infinity;
  for (let j = 0; j < T.carriers.length; j++) {
    const f = sees[i][j];
    if (f && !(sees[j][i] && j > i) && f < af) {
      af = f;
      ahead = T.carriers[j];
    }
  }
  for (const g of R.gates) {
    if (g.s < s - 0.2 && !(g.zone && !g.held && s < g.enter)) continue;
    // (a gap asked for only when it is near: within its stopping distance and a little)
    if (g.zone && !g.held && g.s - s > K.askGap) continue;
    let open = true;
    // (one ahead of it short of the gap, not in it: that one first; a lock not yet used given back, FEAT-194)
    if (g.zone && s < g.enter && ahead && af < g.enter - s && !T.D.lane(g.zone.id).in.has(ahead)) {
      if (g.held) releaseZone(T, c, g);
      open = false;
    } else if (g.zone) open = g.held || takeZone(T, c, g, s);
    else if (g.lift) open = c.b >= c.bGoal - 0.01 || c.b >= rowNeed(T, c);
    if (!open) {
      vt = Math.min(vt, Math.sqrt(2 * K.b * Math.max(0, g.s - s - 0.1)));
      held = true;
    }
  }
  // (other carriers ahead; a crane's spreader low over the apron's lane)
  for (let j = 0; j < T.carriers.length; j++) {
    const f = sees[i][j];
    if (!f) continue;
    // (two that see each other, at a merge: the lower number goes first)
    if (sees[j][i] && j > i) continue;
    vt = Math.min(vt, Math.sqrt(2 * K.b * Math.max(0, f - (2 * K.half + K.gap))));
    held = true;
  }
  for (const cr of T.cranes) {
    if (cr.ys > T.L.G + C.lowOver || Math.abs(cr.tz - LN.T) > C.laneHold) continue;
    const dx = cr.x - c.x, dz = LN.T - c.z;
    const f = dx * c.ux + dz * c.uz;
    if (Math.abs(dx * c.uz - dz * c.ux) > K.halfW + 1.5 || f <= 0 || f > 30) continue;
    // (the one whose box it is goes under it once the crane is up: it is not lowering on it)
    vt = Math.min(vt, Math.sqrt(2 * K.b * Math.max(0, f - (K.half + FT40 / 2 + 1))));
    held = true;
  }
  // its speed towards that (harder braking when something comes into its way at once)
  const v0 = c.v;
  if (vt > c.v) c.v = Math.min(vt, c.v + K.a * dt);
  else {
    // (the deceleration a stop at its end needs from here, as it brakes: no lag behind the profile)
    const need = c.v > 0.1 ? (c.v * c.v - 0.01) / (2 * Math.max(0.005, dEnd - 0.04)) : 0;
    const dec = Math.min(K.bMax, Math.max(vt < c.v - K.b * dt * 2 ? K.bMax : K.b, need));
    c.v = Math.max(vt, c.v - dec * dt);
  }
  if (c.v < 0.02 && vt < 0.05) c.v = 0;
  const ds = ((v0 + c.v) / 2) * dt;
  R.s = Math.min(R.len, s + ds);
  c.odo += ds;
  T.stats.carrierM += ds;
  poseAt(R, R.s, c);
  // the zones it has left
  for (const g of R.gates) if (g.zone && g.held && R.s > g.exit) releaseZone(T, c, g);
  if (held && c.v === 0) {
    c.waitT += dt;
    T.stats.waits += dt;
  } else c.waitT = 0;
  if (R.s >= R.len - 0.02 && c.v <= 0.12) {
    c.v = 0;
    for (const g of R.gates) if (g.zone && g.held) releaseZone(T, c, g);
    // where it is now
    const to = op.to;
    c.where = to.k === 'park' ? (to.idx === 'entry' ? { k: 'T', x: c.x } : { k: 'park', lane: to.lane, idx: to.idx }) : to.k === 'row' ? { k: 'row', block: to.block, row: to.row, x: c.x } : { k: 'T', x: c.x };
    c.route = null;
    return true;
  }
  return false;
}
function rowNeed(T, c) {
  const j = c.job;
  const st = j?.kind === 'import' ? j.dest : j?.src;
  return st ? rowClear(T, st, !!c.box) : 0;
}
/**
 * A gap or a merge asked for at its gate (the dispatch's lane lock by the zone's id): one at a time (a merge; a gap too
 * unless the rules' shareGaps: then one way at a time, but one coming out of a row's mouth into a gap that another
 * going the same way is already climbing meets it side on); one stopped in line nearer its entrance first; one waiting
 * long the other way let through.
 */
function takeZone(T, c, g, s) {
  const excl = !!g.zone.excl || !T.D.rules.shareGaps;
  if (!T.D.enter(g.zone.id, c, { dir: g.dir, excl, dist: Math.max(0, g.s - s), now: T.t })) return false;
  g.held = true;
  return true;
}
function releaseZone(T, c, g) {
  g.held = false;
  T.D.leave(g.zone.id, c);
}

/* ------------------------------------------------------------------ for the tests and the HUD */

/** Every box where it is: on the ship, in the yard, on the apron, on a crane or a carrier (counts). */
export function terminalCounts(T) {
  const n = { ship: 0, yard: 0, ground: 0, crane: 0, carrier: 0 };
  for (const b of T.boxes) n[b.at.k]++;
  return n;
}
