import RULES from '../files/rules/shipAfloat.json' with { type: 'json' };
import { bodyFromSpec, hydro, equilibrium, toWorld, rot, G as GRAV } from './buoyancy.js';
import { MAT } from './materials.js';
import { onWorldStep } from './worldSteps.js';

/**
 * A library ship afloat where she is placed (FEAT-269, WP-PORTCITY2: the Port city's container ship,
 * ships/ships/container-ship): an object of the 📦 library whose entry gives her numbers (`vessel`: length, beam, depth,
 * draught; `afloat`: her centre of mass, her run aft) and the sea as her element (its physics' environment) is, placed on
 * the sea, a float (sim/buoyancy.js stepFloats: Archimedes on the harbour's waves, heave, roll and pitch) as well as
 * her voxels:
 *  - her hull a ship's (sim/buoyancy.js shipHull) of her length, beam and depth; her weight that of the water she
 *    displaces upright at her draught (so she floats at it, as the 40 m ferry does: src/world/transport/routes/
 *    ferryAfloat.js); her topsides to the wind;
 *  - moored: no helm and no drift, she lies where she was put, rising and falling, rolling and pitching on the water
 *    there; her drawing goes with the float (render/floatPoses.js); her voxels (what is walked on, hit, burnt) are
 *    her float's own (library/models/imported.json tags them `float: 0`), a moving body restamped where she is once she has
 *    moved half a voxel, as a boat's are (sim/buoyancy.js stampFloat; WP-PORTDECK); the bottom under her is not her
 *    own voxels (`hullStays`: where the world has no floor under her keel, `deepWater` m of water);
 *  - what rides on her deck (the terminal's boxes: world/transport/port/terminal.js shipBoxPose) goes with her: a
 *    point of her as she was built (world) carried by how she has moved since (floatMotion, carried);
 *  - her gangway rigged (her entry's vessel.gangway: the gangway object, its head at her named point, the side it goes
 *    down): hinged at its head on her deck, its foot on a roller on the quay. Its foot finds the quay (the first solid
 *    ground the gangway reaches, lowered from its head out over her side); each step its head goes where her deck is
 *    now and it turns about it so its foot stays on the quay. A walk body (sim/walkBodies.js: its deck, its rails)
 *    walked up and down; drawn in its pose (render/floatPoses.js).
 *
 *   vesselSpec(vessel)          → the float spec: { hull, loads, windage, keelY, mass }
 *   vesselFloat(E, gangway?)    → the float of a placed library ship (its entry E; gangway: the gangway object's
 *                                 entry), in the object's frame (library/models/imported.json build)
 *   gangwayBoxes(G)             → the gangway's walk boxes in its frame (x from its head down to its foot, y up from
 *                                 its deck, z across): its deck and its rails
 *   rigGangway(w, f)            → its foot on the quay: { quay (y), reach } or null (nothing within its reach: it hangs)
 *   stepGangways(sim)           → each moored ship's gangway after her float's step (registered: sim/worldSteps.js 'ships')
 *   floatMotion(f)              → how she has moved from where she was built: { R, from, to } (q now = to + R·(q − from)), or null
 *   carried(M, q)               → a point of her as built (world) where it is now
 *   shipFloatAt(w, x, z)        → the library ship afloat (drawn as a prop) whose hull, as built, is over (x, z), or null
 */
export const SHIP_AFLOAT = RULES;

const SPECS = new Map();
/** A ship's float spec from her vessel's numbers (see the head of the file). */
export function vesselSpec(V) {
  const A = V.afloat ?? {};
  const key = JSON.stringify([V.length, V.beam, V.depth, V.draft, A]);
  const had = SPECS.get(key);
  if (had) return had;
  const hull = { kind: 'ship', length: V.length, beam: V.beam, depth: V.depth, run: A.run ?? RULES.run };
  const kg = Math.min(A.kg ?? RULES.kg * V.depth, V.depth);
  // (Archimedes: upright, her keel her draught under still water at 0, the weight she carries there)
  // (her hull's own shell counted in: what she carries the rest of it)
  const b = bodyFromSpec({ hull, loads: [{ m: 1, p: [0, kg, 0], label: 'ship' }] });
  const m = hydro(b, { Y: b.G[1] - V.draft, roll: 0, pitch: 0 }, () => 0).F / GRAV - (b.M - 1);
  // (on an even keel: her weight over the middle of what she displaces, found from her trim with it at 0 and 1 m forward)
  const trim = (x) => equilibrium(bodyFromSpec({ hull, loads: [{ m, p: [x, kg, 0], label: 'ship' }] })).pitch;
  const p0 = trim(0), p1 = trim(1);
  const x = Math.abs(p1 - p0) > 1e-9 ? Math.round((-p0 / (p1 - p0)) * 1000) / 1000 : 0;
  const free = Math.max(1, V.depth - V.draft);
  const spec = { hull, loads: [{ m, p: [x, kg, 0], label: 'ship' }], windage: { area: V.length * free * RULES.windArea, height: V.draft + free * RULES.windHeight }, keelY: -V.draft, mass: m };
  SPECS.set(key, spec);
  return spec;
}

/** Whether a library entry floats where it is placed: a vessel's numbers and the sea its element. */
export const floatsAsShip = (E) => !!(E?.vessel?.length > 0 && E.vessel.draft > 0 && E.physics?.environment === 'sea');

/** The gangway's numbers: its entry's (the gangway object's `gangway`). */
export const gangwayOf = (GE) => (GE?.gangway?.length > 0 ? { id: GE.id, ...GE.gangway } : null);

/** The float of a placed library ship (see the head of the file). */
export function vesselFloat(E, GE = null) {
  const V = E.vessel;
  const spec = vesselSpec(V);
  const f = {
    model: 'ship', drawnBy: 'prop', label: E.name ?? 'ship', spec, physics: 'legacy', seamanship: false,
    params: { kind: 'ship', length: V.length, beam: V.beam, depth: V.depth, material: 'steel' },
    moor: { moored: true }, hullStays: true, deep: RULES.deepWater, anchored: true,
    // (her design waterline amidships: her keel her draught under it, at her origin)
    at: [0, V.draft, 0], yaw: 0,
  };
  const g = gangwayOf(GE);
  const head = E.layout?.points?.[V.gangway?.point ?? 'gangway']?.at;
  if (g && head) f.gangway = { ...g, head: head.slice(), side: V.gangway?.side ?? (head[2] < 0 ? -1 : 1) };
  return f;
}

/** The gangway's walk boxes (see the head of the file). */
export function gangwayBoxes(g) {
  const L = g.length, w = g.width / 2, t = g.deck, r = g.rail;
  return [
    { min: [0, -t, -w], max: [L, 0, w], kind: 'floor' },
    { min: [0, 0, -w - 0.06], max: [L, r, -w], kind: 'wall' },
    { min: [0, 0, w], max: [L, r, w + 0.06], kind: 'wall' },
  ];
}

/** The gangway's head (world) and the way out over her side (world, level): from her pose now. */
function headOf(f) {
  const g = f.gangway;
  const head = toWorld(f.body, g.head);
  const out = toWorld(f.body, [g.head[0], g.head[1], g.head[2] + g.side]);
  let dx = out[0] - head[0], dz = out[2] - head[2];
  const n = Math.hypot(dx, dz) || 1;
  return { head, dx: dx / n, dz: dz / n };
}

/** The top of the solid ground at (x, z) from `from` down `below` m (not water, not her own voxels), or null. */
function groundTop(w, x, z, from, below, owner) {
  const h = w.h;
  const cx = Math.floor(x / h), cz = Math.floor(z / h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return null;
  for (let y = Math.min(w.ny - 1, Math.floor(from / h)); y >= 0 && y * h >= from - below; y--) {
    const i = w.idx(cx, y, cz);
    const m = w.mat[i];
    if (m && m !== MAT.water && w.owner[i] !== owner) return (y + 1) * h;
  }
  return null;
}

/** rigGangway: see the head of the file. */
export function rigGangway(w, f) {
  const g = f.gangway;
  if (!g || !f.body?.pose || !w.mat) return null;
  const { head, dx, dz } = headOf(f);
  // (out over her side from her hull's edge, the first ground the gangway's length reaches lowered from its head)
  for (let s = RULES.gangway.search; s <= g.length * RULES.gangway.reach; s += RULES.gangway.search) {
    const y = groundTop(w, head[0] + dx * s, head[2] + dz * s, head[1] + 1, RULES.gangway.below, f.owner);
    if (y == null) continue;
    const drop = head[1] - y;
    if (Math.hypot(s, drop) > g.length + 1e-6 && s > 0.5) break;
    return { quay: y, reach: s };
  }
  return null;
}

/** The gangway's pose now: its head on her deck, its foot on the quay (or hanging at its most). → { origin, yaw, R, angle } */
export function gangwayPose(f) {
  const g = f.gangway;
  const { head, dx, dz } = headOf(f);
  const drop = g.rig ? head[1] - g.rig.quay : g.length * Math.sin((g.max * Math.PI) / 180);
  const lo = (g.min * Math.PI) / 180, hi = (g.max * Math.PI) / 180;
  const a = Math.max(lo, Math.min(hi, Math.asin(Math.max(-1, Math.min(1, drop / g.length)))));
  // (turned to point out over her side, pitched down by a: R = Ry(yaw) · Rz(−a), its frame to the world's)
  const yaw = Math.atan2(-dz, dx);
  const c = Math.cos(yaw), s = Math.sin(yaw), ca = Math.cos(-a), sa = Math.sin(-a);
  const R = [c * ca, -c * sa, s, sa, ca, 0, -s * ca, s * sa, c];
  return { origin: head, yaw, R, angle: a };
}

/** stepGangways: see the head of the file. */
export function stepGangways(sim) {
  const w = sim.world;
  for (const f of w.floats ?? []) {
    if (!f.gangway || !f.body?.pose) continue;
    const g = f.gangway;
    if (g.rig === undefined) g.rig = rigGangway(w, f);
    const P = gangwayPose(f);
    g.angle = P.angle;
    const B = (w.walkBodies ?? []).find((b) => b.owner === f.owner && b.id === 'gangway');
    if (!B) continue;
    B.origin = P.origin;
    B.yaw = P.yaw;
    B.R = P.R;
  }
}
onWorldStep('ships', 'gangways', (sim) => stepGangways(sim));

/** floatMotion: see the head of the file. As built: her keel amidships her draught under her design waterline (f.at), level, at her heading. */
export function floatMotion(f) {
  const P = f?.body?.pose;
  if (!P || !f.at) return null;
  const R0 = rot(f.yaw ?? 0, 0, 0);
  const k = f.spec?.keelY ?? 0;
  const from = [f.at[0] + R0[1] * k, f.at[1] + R0[4] * k, f.at[2] + R0[7] * k];
  const R = P.R, M = new Array(9);
  // (R · R0ᵀ: from her frame as built to her frame now)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[3 * i + j] = R[3 * i] * R0[3 * j] + R[3 * i + 1] * R0[3 * j + 1] + R[3 * i + 2] * R0[3 * j + 2];
  return { R: M, from, to: P.p };
}

/** carried: see the head of the file. */
export function carried(M, q, out = [0, 0, 0]) {
  const dx = q[0] - M.from[0], dy = q[1] - M.from[1], dz = q[2] - M.from[2], R = M.R;
  out[0] = M.to[0] + R[0] * dx + R[1] * dy + R[2] * dz;
  out[1] = M.to[1] + R[3] * dx + R[4] * dy + R[5] * dz;
  out[2] = M.to[2] + R[6] * dx + R[7] * dy + R[8] * dz;
  return out;
}

/** shipFloatAt: see the head of the file. */
export function shipFloatAt(w, x, z) {
  for (const f of w?.floats ?? []) {
    if (f.drawnBy !== 'prop' || !f.at || !f.params?.length) continue;
    const c = Math.cos(f.yaw ?? 0), s = Math.sin(f.yaw ?? 0), dx = x - f.at[0], dz = z - f.at[2];
    // (her frame's x along her, z across: the heading's inverse)
    const lx = c * dx - s * dz, lz = s * dx + c * dz;
    if (Math.abs(lx) <= f.params.length / 2 && Math.abs(lz) <= f.params.beam / 2) return f;
  }
  return null;
}
