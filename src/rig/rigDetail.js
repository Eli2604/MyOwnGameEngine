/**
 * A rig's detail by the level of detail (FEAT-202, PLAN3 HA `rigDetail`): its digits (fingers, thumbs, toes, claws, a
 * gripper's jaws), the named poses that bend them, the muscles that work under load, and for each bone, chain and
 * muscle the furthest rung of the ladder it is simulated and drawn at (render/people.js RUNG: close, near, figure,
 * crowd). Nothing here is the human's: the human's rig file (public/examples/rigs/human.rig.json) holds his five
 * fingers, his toes and his muscles and the defaults, and any rig file may hold its own (an alien's three fingers and
 * two thumbs, a dragon's claws, a robot's gripper). Pure: no three.js, no DOM.
 *
 * In a rig of a rig file (rig/rigFiles.js), beside its joints, contacts and forces:
 *
 *   bones:   { <bone>: { lod } }                  its own skeleton's bones (the human's: operator/rig.js BONES)
 *   digits:  { <id>: { label, parent (the bone it hangs from), role (thumb, index, middle, ring, little, toe, claw…),
 *                      kind ('finger' | 'thumb' | 'toe': what a pose's curl falls back to), side,
 *                      joints: [{ name, at: [x, y, z] (m, the rig's bind frame), r (m: its thickness) }], tip,
 *                      axis: [x, y, z] (the curl's: a positive turn bends it to the palm, the sole), bind: [rad a joint:
 *                      how bent it is as modelled], min, max (rad: its range a joint), axis2 (a thumb's: the root's
 *                      second axis, opposition: the metacarpal swung across the palm; a finger sculpted out of the hand's
 *                      plane, the right index along the trigger: its knuckle's side swing, WP-HANDS3), axes: [[x, y, z] a joint] (each
 *                      joint's own hinge, in the bind frame: across its bone and along the knuckles' line, a finger's
 *                      knuckle tilted by its converge so a fist's fingers close toward the wrist's thumb side; without
 *                      it every joint turns about axis), converge (rad: that tilt), couple (the last joint's bend as a
 *                      share of the one before's: a finger's 2/3), lod } }
 *   chains:  { <id>: { label, digits: [ids], lod, whole (the furthest rung its pose is kept as a whole: no joint simulated,
 *                      the hand drawn posed; the human's near rung; none: nothing past its lod) } }
 *   poses:   { <name>: { label, curl: { <digit id> | <role> | <kind> | '*': [rad a joint, root first] }, oppose: { <digit
 *                      id> | <role> | <kind>: rad about the digit's axis2 (the thumb across the palm to the fingers; the right index
 *                      swung in line with the others) }, grip: true
 *                      (bent round what the hand holds: its rig file's grip radius), radius (m, the grip's default), uncouple: true (the
 *                      last joints as the curl gives them, not by their digit's couple: a climber's crimp) } }
 *   muscles: { <id>: { label, joint (the bone whose turn it works: the elbow's is the forearm's), chain: [bones beyond
 *                      it, whose weight it holds], maxTorque (N·m: all it gives), bulge (m: how far it swells at its
 *                      most), slot (the human's shader region: bicepsR … neck), veins (where they rise: armR, armL,
 *                      neck, hands), face (a strained face when it works hard), lod } }
 *   grip:    { radius, pose }                     on a held object's rig: how a hand closes on its handle
 *
 * A `lod` is a rung's name or number: the furthest it runs at (close: only the nearest; crowd: always). The quality
 * setting can only lower it (render/quality.js figureLadder.digits, muscles): lodOn(lod, rung, cap).
 *
 *   LOD_RUNGS, rungIndex(lod), lodOn(lod, rung, cap), effectiveLod(lod, cap)
 *   normalizeDetail(rig)             the tables kept whole (each item a lod, digits' joints numbers)
 *   detailItems(rig)                 [{ kind: 'bone' | 'digit' | 'chain' | 'muscle', id, label, lod, … }]: the LOD view's
 *   setDetailLod(rig, kind, id, lod) a new rig with one item's lod changed (the workbench's, the assistant's)
 *   setPoseOppose(rig, pose, digit, rad) a new rig with a pose's opposition of a digit (a thumb: its role or its id) set
 *                                    (the Rig's Skeleton › Hand poses row, FEAT-284 WP-HANDS3)
 *   detailAt(rig, rung, caps)        what runs at a rung: { bones, digits, joints, chains, muscles } (counts and ids)
 *   digitFrame(points)               a digit's curl axis and bind bends from its joints' points (the files are made so)
 *   poseCurl(rig, pose, digitId, o)  a pose's bends for a digit (rad a joint: its own, its role's, its kind's, '*')
 *   gripCurl(radius, lens)           the bends that close a digit round a handle of radius r
 *   blendCurl(a, b, t, out)          one pose to another
 *   digitPoints(d, curl)             a digit's joints and tip where a curl puts them (the bind frame)
 *   solveGrip(d, points, o)          a digit closed on a mesh's points until its flesh meets them, the rest wrapping on
 *   gripOnMesh(rig, ids, points, o)  a hand's digits closed on what it holds (from `open` toward `fist`)
 *   gripForces(rig, ids, kg, o)      the force each digit holds with (the load over the friction, the thumb against the
 *                                    fingers; hook: hanging from them)
 *   jointTorque(joint, parts, g, F)  the torque (N·m) a joint holds: the weight beyond it on its lever, a force at a point
 *   muscleLoad(muscle, torque)       0..1 of its most
 *   rungAtDistance(d, T)             the rung a figure is at d m (people.js peopleTier's reaches)
 *   rigDetailMethods / rigDetailPlans   the assistant's getRigDetail / editRigDetail
 */
import { RUNG, RUNG_NAMES } from '../render/people.js';

export const LOD_RUNGS = RUNG_NAMES; // ['close', 'near', 'figure', 'crowd']
export const DETAIL_KINDS = ['bone', 'digit', 'chain', 'muscle'];
/** The human's muscle slots in the operator shader (operator/jiggleShader.js MUSCLE_VERT: uMus's order). */
export const MUSCLE_SLOTS = ['bicepsR', 'bicepsL', 'forearmR', 'forearmL', 'quadR', 'quadL', 'calfR', 'calfL', 'neck'];
/** Where veins rise under strain (operator/skinShader.js uVn's order). */
export const VEIN_SLOTS = ['armR', 'armL', 'neck', 'hands'];
/** The poses every hand knows (a rig may add its own). */
export const HAND_POSES = ['open', 'relaxed', 'fist', 'grip', 'pinch', 'point', 'crimp'];

const num = (v, d = 0) => (v !== null && v !== '' && Number.isFinite(+v) ? +v : d);
const vec = (v, d = [0, 0, 0]) => (Array.isArray(v) && v.length >= 3 ? [0, 1, 2].map((k) => num(v[k], d[k])) : d.slice());
const clean = (s) => String(s ?? '').trim().replace(/[^\w .:-]/g, '').slice(0, 40);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const r4 = (x) => Math.round(x * 10000) / 10000;

/* ---------------------------------------------------------------- the rungs */

/** A rung's index (0 close … 3 crowd) from its name or number; d when none. */
export function rungIndex(lod, d = RUNG.CROWD) {
  if (typeof lod === 'number' && Number.isFinite(lod)) return Math.max(0, Math.min(RUNG.CROWD, Math.round(lod)));
  const k = LOD_RUNGS.indexOf(String(lod ?? '').toLowerCase());
  return k >= 0 ? k : d;
}
/** The furthest rung an item runs at with the quality's cap (the cap can only lower it: a nearer rung). */
export const effectiveLod = (lod, cap = RUNG.CROWD) => (cap != null && (cap === -1 || cap < 0) ? -1 : Math.min(rungIndex(lod), cap == null ? RUNG.CROWD : rungIndex(cap, -1)));
/** Whether an item of lod runs at rung (the quality's cap lowering it). A cap below close (-1): never. */
export const lodOn = (lod, rung, cap = RUNG.CROWD) => rungIndex(rung, RUNG.CROWD) <= effectiveLod(lod, cap);
/** The rung a figure is at d m from the camera by the tier's reaches (people.js peopleTier: close, detail, far). */
export function rungAtDistance(d, T = { close: 5, detail: 6, far: 23 }) {
  if (d < T.close) return RUNG.CLOSE;
  if (d < T.detail) return RUNG.NEAR;
  if (d < T.far) return RUNG.FIGURE;
  return RUNG.CROWD;
}

/* ---------------------------------------------------------------- the tables */

/** One digit kept whole. */
export function normalizeDigit(id, d = {}) {
  const joints = (Array.isArray(d.joints) ? d.joints : []).map((j, k) => ({ name: clean(j?.name) || `${id}${k + 1}`, at: vec(j?.at), r: Math.max(0.001, num(j?.r, 0.01)) }));
  const n = joints.length;
  const role = clean(d.role) || 'finger';
  const kind = ['finger', 'thumb', 'toe'].includes(d.kind) ? d.kind : role === 'thumb' ? 'thumb' : role === 'toe' ? 'toe' : 'finger';
  const arr = (a, f) => Array.from({ length: n }, (_, k) => num(Array.isArray(a) ? a[Math.min(k, a.length - 1)] : a, f));
  return {
    label: String(d.label ?? id).slice(0, 60), parent: clean(d.parent) || null, role, kind, side: d.side === 'L' || d.side === 'R' ? d.side : null,
    joints, tip: vec(d.tip, joints.at(-1)?.at ?? [0, 0, 0]), axis: vec(d.axis, [1, 0, 0]),
    // (a thumb's second axis at its root: opposition, its metacarpal swung across the palm; FEAT-284 WP-HANDS2)
    ...(Array.isArray(d.axis2) ? { axis2: vec(d.axis2) } : {}),
    // (each joint's own hinge, and the last joint's bend coupled to the one before's; WP-HANDS3)
    axes: Array.from({ length: n }, (_, k) => unit(vec(Array.isArray(d.axes?.[k]) ? d.axes[k] : d.axis, [1, 0, 0]))),
    ...(Number.isFinite(d.couple) ? { couple: d.couple } : {}),
    ...(Number.isFinite(d.converge) ? { converge: d.converge } : {}),
    bind: arr(d.bind, 0), min: arr(d.min, kind === 'toe' ? -0.9 : -0.35), max: arr(d.max, kind === 'toe' ? 0.6 : 1.9),
    lod: LOD_RUNGS[rungIndex(d.lod, RUNG.CLOSE)],
  };
}
/** A rig's detail tables kept whole: { bones, digits, chains, poses, muscles } (each item with its lod). */
export function normalizeDetail(rig = {}) {
  const bones = {};
  for (const [n, b] of Object.entries(rig?.bones ?? {})) bones[clean(n)] = { ...b, lod: LOD_RUNGS[rungIndex(b?.lod, RUNG.CROWD)] };
  const digits = {};
  for (const [id, d] of Object.entries(rig?.digits ?? {})) digits[clean(id)] = normalizeDigit(clean(id), d);
  const chains = {};
  for (const [id, c] of Object.entries(rig?.chains ?? {})) {
    const ds = (Array.isArray(c?.digits) ? c.digits : []).map(clean).filter((x) => digits[x]);
    const lod = rungIndex(c?.lod, RUNG.NEAR);
    // (whole: the furthest rung its pose is kept as a whole once its joints are not simulated; none: nothing then)
    chains[clean(id)] = { label: String(c?.label ?? id).slice(0, 60), digits: ds, lod: LOD_RUNGS[lod], whole: c?.whole != null ? LOD_RUNGS[Math.max(lod, rungIndex(c.whole, lod))] : null, ...(c?.parent ? { parent: clean(c.parent) } : {}) };
  }
  const poses = {};
  for (const [id, p] of Object.entries(rig?.poses ?? {})) {
    const curl = {};
    for (const [k, v] of Object.entries(p?.curl ?? {})) curl[k] = (Array.isArray(v) ? v : [v]).map((x) => num(x));
    const oppose = {};
    for (const [k, v] of Object.entries(p?.oppose ?? {})) oppose[k] = num(v);
    poses[clean(id)] = { label: String(p?.label ?? id).slice(0, 60), curl, ...(Object.keys(oppose).length ? { oppose } : {}), ...(p?.grip ? { grip: true, radius: Math.max(0.003, num(p.radius, 0.016)) } : {}), ...(p?.uncouple ? { uncouple: true } : {}) };
  }
  const muscles = {};
  for (const [id, m] of Object.entries(rig?.muscles ?? {})) {
    muscles[clean(id)] = {
      label: String(m?.label ?? id).slice(0, 60), joint: clean(m?.joint) || null, chain: (Array.isArray(m?.chain) ? m.chain : []).map(clean),
      maxTorque: Math.max(0.1, num(m?.maxTorque, 50)), bulge: Math.max(0, Math.min(0.03, num(m?.bulge, 0.004))),
      ...(m?.slot ? { slot: clean(m.slot) } : {}), ...(m?.veins ? { veins: clean(m.veins) } : {}), ...(m?.face ? { face: true } : {}),
      ...(m?.at ? { at: vec(m.at) } : {}), lod: LOD_RUNGS[rungIndex(m?.lod, RUNG.CLOSE)],
    };
  }
  return { bones, digits, chains, poses, muscles };
}

/** Every item that has a lod, for the LOD view and the editor: [{ kind, id, label, lod, parent, … }]. */
export function detailItems(rig = {}) {
  const D = normalizeDetail(rig);
  const out = [];
  for (const [id, b] of Object.entries(D.bones)) out.push({ kind: 'bone', id, label: b.label ?? id, lod: b.lod });
  for (const [id, c] of Object.entries(D.chains)) out.push({ kind: 'chain', id, label: c.label, lod: c.lod, whole: c.whole, digits: c.digits, parent: c.parent ?? null });
  for (const [id, d] of Object.entries(D.digits)) out.push({ kind: 'digit', id, label: d.label, lod: d.lod, parent: d.parent, joints: d.joints.map((j) => j.name) });
  for (const [id, m] of Object.entries(D.muscles)) out.push({ kind: 'muscle', id, label: m.label, lod: m.lod, joint: m.joint });
  return out;
}

const TABLE = { bone: 'bones', digit: 'digits', chain: 'chains', muscle: 'muscles' };
/** A new rig with one item's lod changed (kind: bone, digit, chain, muscle; lod: a rung's name or number). `whole`: a chain's. */
export function setDetailLod(rig = {}, kind, id, lod, { whole } = {}) {
  const t = TABLE[kind];
  if (!t) throw new Error(`Unknown kind “${kind}”: ${DETAIL_KINDS.join(', ')}.`);
  const R = clone(rig) ?? {};
  R[t] ??= {};
  if (!R[t][id] && kind !== 'bone') throw new Error(`No ${kind} “${id}” (${Object.keys(R[t]).join(', ') || 'none'}).`);
  const k = rungIndex(lod, -1);
  if (k < 0) throw new Error(`lod: one of ${LOD_RUNGS.join(', ')}.`);
  R[t][id] = { ...(R[t][id] ?? {}), lod: LOD_RUNGS[k] };
  if (kind === 'chain' && whole !== undefined) R[t][id].whole = LOD_RUNGS[Math.max(k, rungIndex(whole, k))];
  return R;
}

/**
 * What runs at a rung (caps: { digits, chains, muscles }: the quality's, a rung index each; none: no cap):
 * { rung, bones, digits, joints (the digit bones simulated), chains (posed as a whole: no joint), muscles, ids }.
 */
export function detailAt(rig, rung, caps = {}) {
  const D = normalizeDetail(rig);
  const r = rungIndex(rung);
  const ids = { bones: [], digits: [], chains: [], muscles: [] };
  for (const [id, b] of Object.entries(D.bones)) if (lodOn(b.lod, r)) ids.bones.push(id);
  let joints = 0;
  for (const [id, d] of Object.entries(D.digits)) if (lodOn(d.lod, r, caps.digits)) (ids.digits.push(id), (joints += d.joints.length));
  for (const [id, c] of Object.entries(D.chains)) {
    const live = c.digits.some((x) => ids.digits.includes(x));
    if (!live && c.whole && lodOn(c.whole, r, caps.chains)) ids.chains.push(id);
  }
  for (const [id, m] of Object.entries(D.muscles)) if (lodOn(m.lod, r, caps.muscles)) ids.muscles.push(id);
  return { rung: r, name: LOD_RUNGS[r], bones: ids.bones.length, digits: ids.digits.length, joints, chains: ids.chains.length, muscles: ids.muscles.length, ids };
}

/* ---------------------------------------------------------------- a digit's frame and its poses */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** The signed angle from u to v about axis a (both laid in the plane across a). */
export function bendAbout(u, v, a) {
  const pu = sub(u, a.map((x) => x * dot(u, a))), pv = sub(v, a.map((x) => x * dot(v, a)));
  return Math.atan2(dot(cross(pu, pv), a), dot(pu, pv));
}
/**
 * A digit's frame from its points: base (where it comes from: the wrist, the ankle), its joints' points root first and its
 * tip; fallback (an axis when the digit is straighter than minSin (the sine of its bend): its hand's). → { axis, bind: [rad a joint], lens: [m a bone] }.
 */
export function digitFrame(base, joints, tip, fallback = null, minSin = 0.25) {
  const P = [base, ...joints, tip];
  const d = P.slice(1).map((p, i) => sub(p, P[i]));
  const lens = d.slice(1).map(len);
  // (its curl's axis: across the first and the last of its bones when it is bent enough, else the hand's)
  let c = cross(unit(d[1]), unit(d.at(-1)));
  if (len(c) < minSin && !fallback) c = d.length > 2 ? cross(unit(d[0]), unit(d.at(-1))) : c;
  const axis = len(c) >= minSin || !fallback ? unit(len(c) > 1e-6 ? c : [1, 0, 0]) : unit(fallback);
  const bind = joints.map((_, k) => bendAbout(d[k], d[k + 1], axis));
  return { axis, bind, lens };
}

/**
 * Each joint's own hinge and its bend as modelled (WP-HANDS3: one axis for the whole digit turned a finger not lying in
 * its plane, the right index along the trigger, the thumb, sideways as it curled): the digit's axis laid across each
 * joint's bone (a hinge square to its phalanx, along the knuckles' line), the root's turned by converge (rad) in the
 * palm's plane, oblique to its bone (as a knuckle's own axis is), so the digit curls toward the point toward (a fist's fingers closing on the wrist's thumb side, not side by side).
 * A joint past the root bent more than trueAbove (rad) as modelled turns on its own bones' hinge. base, joints, tip as
 * digitFrame's. → { axes: [[x, y, z] a joint], bind: [rad a joint] }.
 */
export function digitHinges(base, joints, tip, axis, converge = 0, toward = null, trueAbove = 0.5) {
  const P = [base, ...joints, tip];
  const d = P.slice(1).map((p, i) => sub(p, P[i]));
  const A = unit(axis);
  const axes = joints.map((_, k) => {
    const b = unit(d[k + 1]), a = unit(sub(A, b.map((x) => x * dot(A, b))));
    // (a joint past the root bent more than trueAbove as modelled: its own bones' hinge (the thumb's last joint lies
    // 20-25° off the thumb's axis), so straightening it lines its bones up)
    const c = k ? cross(unit(d[k]), b) : null;
    if (c && Math.asin(Math.min(1, len(c))) > trueAbove) return unit(dot(c, a) < 0 ? c.map((x) => -x) : c);
    if (k || !converge || !toward) return a;
    // (the root's hinge turned in the palm's plane, oblique to its bone by converge: as it bends, the bone swings toward
    // the side of a its target is on by sin φ (1 − cos θ); a hinge turned about its own bone only twists the finger's
    // plane, and the fist's tip came back beside its knuckle)
    const f = Math.sign(dot(sub(toward, joints[0]), a)) * converge;
    return unit(a.map((x, i) => x * Math.cos(f) + b[i] * Math.sin(f)));
  });
  return { axes, bind: joints.map((_, k) => bendAbout(d[k], d[k + 1], axes[k])) };
}

/** The bends (rad a joint, root first) that close a digit round a handle of radius r: each bone wrapped on it. */
export function gripCurl(radius, lens, thick = 0.009) {
  const R = Math.max(0.003, radius) + thick;
  const out = lens.map((L, k) => (k === 0 ? 0.25 + (0.5 * L) / R : (0.5 * (lens[k - 1] + L)) / R));
  const most = [1.6, 1.9, 1.2];
  return out.map((v, k) => Math.min(most[Math.min(k, 2)], v));
}

/** A curl laid on n joints: as it is when it has n values, else resampled along the digit (a tentacle's eight from three). */
export function fitCurl(c, n) {
  if (!c?.length) return new Array(n).fill(0);
  if (c.length === n) return c.slice();
  if (c.length === 1) return new Array(n).fill(c[0]);
  // (the total bend kept: a long digit shares it out)
  const out = [];
  for (let k = 0; k < n; k++) {
    const u = n > 1 ? (k / (n - 1)) * (c.length - 1) : 0;
    const i = Math.min(c.length - 2, Math.floor(u));
    out.push(c[i] + (c[i + 1] - c[i]) * (u - i));
  }
  const s0 = c.reduce((a, x) => a + x, 0), s1 = out.reduce((a, x) => a + x, 0);
  return Math.abs(s1) > 1e-6 ? out.map((x) => (x * s0) / s1) : out;
}

/**
 * A pose's bends for a digit (rad a joint, root first): the pose's curl for the digit by its id, else its role ('index'),
 * else its kind ('finger', 'thumb', 'toe'), else '*'; a grip pose wrapped round o.radius (the held object's rig file's,
 * else the pose's); o.bindGrip: the grip is as the digit was modelled (the sculpt holds the rifle). Within its range.
 */
export function poseCurl(rig, pose, digitId, o = {}) {
  // (rig: a rig, normalized here (prepared(rig) keeps that for each frame's call), or with o.raw normalizeDetail's tables)
  const D = rig?.__norm ?? (o.raw ? rig : normalizeDetail(rig));
  const d = D.digits?.[digitId];
  if (!d) return [];
  const n = d.joints.length;
  const P = D.poses?.[pose];
  let c;
  if (P?.grip && !P.curl?.[digitId] && !P.curl?.[d.role] && !P.curl?.[d.kind]) {
    if (o.bindGrip) return d.bind.slice();
    c = gripCurl(o.radius ?? P.radius ?? 0.016, digitLens(d));
    if (d.kind === 'thumb') c = c.map((x) => x * 0.6);
  } else c = P?.curl?.[digitId] ?? P?.curl?.[d.role] ?? P?.curl?.[d.kind] ?? P?.curl?.['*'] ?? d.bind;
  const out = fitCurl(c, n).map((v, k) => Math.max(d.min[k], Math.min(d.max[k], v)));
  // (the last joint follows the one before, a finger's DIP its PIP (WP-HANDS3): not a grip's, wrapped on what it holds)
  if (d.couple != null && n > 1 && !P?.grip && !P?.uncouple) out[n - 1] = Math.max(d.min[n - 1], Math.min(d.max[n - 1], d.couple * out[n - 2]));
  return out;
}
/** A digit's opposition across the palm in a pose (rad about its axis2 at its root: its own id's, its role's, its kind's), 0 without an axis2. */
export const OPPOSE_RANGE = [-0.6, 1.2];
/**
 * A new rig with one pose's opposition set (rad about the digit's axis2, within OPPOSE_RANGE): the key a digit's id or its
 * role ('thumb': both hands'); 0 drops it. Throws when the pose is unknown or no digit of that key has an axis2.
 */
export function setPoseOppose(rig = {}, pose, key, rad) {
  const R = clone(rig) ?? {};
  if (!R.poses?.[pose]) throw new Error(`No pose “${pose}” (${Object.keys(R.poses ?? {}).join(', ') || 'none'}).`);
  const D = normalizeDetail(rig);
  if (!Object.entries(D.digits ?? {}).some(([id, d]) => d.axis2 && (id === key || d.role === key || d.kind === key))) throw new Error(`No digit “${key}” opposes (a thumb's axis2).`);
  const v = Math.max(OPPOSE_RANGE[0], Math.min(OPPOSE_RANGE[1], Number(rad) || 0));
  const O = { ...(R.poses[pose].oppose ?? {}) };
  if (v) O[key] = Math.round(v * 1000) / 1000;
  else delete O[key];
  R.poses[pose] = { ...R.poses[pose] };
  if (Object.keys(O).length) R.poses[pose].oppose = O;
  else delete R.poses[pose].oppose;
  return R;
}
export function poseOppose(rig, pose, digitId) {
  const D = rig?.__norm ?? normalizeDetail(rig);
  const d = D.digits?.[digitId];
  if (!d?.axis2) return 0;
  const O = D.poses?.[pose]?.oppose;
  const v = O?.[digitId] ?? O?.[d.role] ?? O?.[d.kind] ?? 0;
  return Math.max(OPPOSE_RANGE[0], Math.min(OPPOSE_RANGE[1], v));
}
/** A digit's bones' lengths (m: joint to joint, the last to its tip). */
export function digitLens(d) {
  const P = [...d.joints.map((j) => j.at), d.tip];
  return P.slice(1).map((p, i) => len(sub(p, P[i])));
}
/** a to b by t (into out). */
export function blendCurl(a, b, t, out = []) {
  for (let k = 0; k < b.length; k++) out[k] = (a[k] ?? b[k]) + (b[k] - (a[k] ?? b[k])) * t;
  out.length = b.length;
  return out;
}

/* ---------------------------------------------------------------- a grip solved on the held object's mesh */

/** p turned by th about the line through c along the unit axis a (Rodrigues), into out. */
function turnAbout(p, c, a, th, out) {
  const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2];
  const co = Math.cos(th), si = Math.sin(th), d = (a[0] * x + a[1] * y + a[2] * z) * (1 - co);
  out[0] = c[0] + x * co + (a[1] * z - a[2] * y) * si + a[0] * d;
  out[1] = c[1] + y * co + (a[2] * x - a[0] * z) * si + a[1] * d;
  out[2] = c[2] + z * co + (a[0] * y - a[1] * x) * si + a[2] * d;
  return out;
}
/**
 * A digit's joints and tip where a curl puts them, in the rig's bind frame (each joint turned about its own hinge (axes)
 * by its bend from the bind, as operator/figureDetail.js turns its bones: each bone in the one before's frame, so the
 * last joint is turned first, in the bind, and carried by those before it). d: a normalized digit. → [[x, y, z] × (n + 1)].
 */
export function digitPoints(d, curl, out = null) {
  const P = out ?? [...d.joints.map((j) => j.at.slice()), d.tip.slice()];
  if (out) {
    d.joints.forEach((j, k) => ((P[k][0] = j.at[0]), (P[k][1] = j.at[1]), (P[k][2] = j.at[2])));
    (P[d.joints.length][0] = d.tip[0]), (P[d.joints.length][1] = d.tip[1]), (P[d.joints.length][2] = d.tip[2]);
  }
  const ax = d.axes ?? d.joints.map(() => unit(d.axis));
  for (let k = d.joints.length - 1; k >= 0; k--) {
    const th = (curl[k] ?? d.bind[k]) - d.bind[k];
    if (Math.abs(th) < 1e-9) continue;
    for (let i = k + 1; i < P.length; i++) turnAbout(P[i], P[k], ax[k], th, P[i]);
  }
  return P;
}
/** The nearest of the points (flat x y z …) to the segment a b: { d (m), i (its index) }. */
function nearestOnSeg(pts, idx, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const L2 = abx * abx + aby * aby + abz * abz || 1e-12;
  let best = Infinity, bi = -1;
  for (const i of idx) {
    const px = pts[i * 3] - a[0], py = pts[i * 3 + 1] - a[1], pz = pts[i * 3 + 2] - a[2];
    const t = Math.max(0, Math.min(1, (px * abx + py * aby + pz * abz) / L2));
    const dx = px - abx * t, dy = py - aby * t, dz = pz - abz * t;
    const q = dx * dx + dy * dy + dz * dz;
    if (q < best) (best = q), (bi = i);
  }
  return { d: Math.sqrt(best), i: bi };
}
/**
 * A digit closed on what the hand holds: from `open` toward `close` (curls, rad a joint), all its joints together, each
 * bone stopping where its flesh (its joint's r, + pad) meets one of the points (the held object's mesh, in the rig's bind
 * frame: flat x y z …); the joints past a stopped bone keep closing (they wrap on). Nothing met: it closes all the way.
 * → { curl, touch: [{ seg (the bone: its joint's index), at: [x, y, z] (the point it rests on), on: [x, y, z] (where on the
 * bone) }], steps }.
 */
export function solveGrip(d, points, o = {}) {
  const n = d.joints.length;
  const open = fitCurl(o.open ?? d.min, n).map((v, k) => Math.max(d.min[k], Math.min(d.max[k], v)));
  const close = fitCurl(o.close ?? d.max, n).map((v, k) => Math.max(d.min[k], Math.min(d.max[k], v)));
  const pad = o.pad ?? 0.002, steps = Math.max(4, o.steps ?? 28);
  const pts = points ?? [];
  // (only the points within the digit's reach)
  const lens = digitLens(d), reach = lens.reduce((s, x) => s + x, 0) + Math.max(...d.joints.map((j) => j.r)) + pad + 0.005;
  const root = d.joints[0].at, idx = [];
  for (let i = 0, m = pts.length / 3; i < m; i++) if (Math.hypot(pts[i * 3] - root[0], pts[i * 3 + 1] - root[1], pts[i * 3 + 2] - root[2]) < reach) idx.push(i);
  const curl = open.slice(), touch = [];
  if (!idx.length) return { curl: close.slice(), touch, steps: 0 };
  const P = digitPoints(d, curl);
  const radius = (k) => d.joints[k].r + pad;
  /** The first bone from k on that meets a point: { seg, d, i } or null. */
  const hit = (from) => {
    digitPoints(d, curl, P);
    for (let s = from; s < n; s++) {
      const h = nearestOnSeg(pts, idx, P[s], P[s + 1]);
      if (h.d < radius(s)) return { seg: s, ...h };
    }
    return null;
  };
  let frozen = 0, t = 0, used = 0;
  // (bones in it as it is opened: they stay where they are)
  for (let h = hit(0); h && frozen < n; h = hit(frozen)) (touch.push({ seg: h.seg, i: h.i })), (frozen = h.seg + 1);
  while (frozen < n && t < 1) {
    const t1 = Math.min(1, t + 1 / steps);
    const was = curl.slice();
    for (let k = frozen; k < n; k++) curl[k] = open[k] + (close[k] - open[k]) * t1;
    used++;
    const h = hit(frozen);
    if (h) {
      // (the bones up to the one that met it stay where they were; the rest go on from there)
      for (let k = frozen; k <= h.seg; k++) curl[k] = was[k];
      touch.push({ seg: h.seg, i: h.i });
      frozen = h.seg + 1;
      continue;
    }
    t = t1;
  }
  digitPoints(d, curl, P);
  return {
    curl, steps: used,
    touch: touch.map(({ seg, i }) => {
      const at = [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]];
      const a = P[seg], b = P[seg + 1];
      const ab = sub(b, a), L2 = dot(ab, ab) || 1e-12, u = Math.max(0, Math.min(1, dot(sub(at, a), ab) / L2));
      return { seg, at, on: [a[0] + ab[0] * u, a[1] + ab[1] * u, a[2] + ab[2] * u] };
    }),
  };
}
/**
 * The digits of a hand closed on a mesh (points: flat x y z … in the rig's bind frame), each from the rig's `open` pose to
 * its `fist` (o.open, o.close: other poses). → { [digit id]: { curl, touch } }.
 */
export function gripOnMesh(rig, ids, points, o = {}) {
  const D = rig?.__norm ?? normalizeDetail(rig);
  const out = {};
  for (const id of ids) {
    const d = D.digits[id];
    if (!d) continue;
    const open = poseCurl(D, o.open ?? 'open', id, { raw: true }), close = poseCurl(D, o.close ?? 'fist', id, { raw: true });
    out[id] = solveGrip(d, points, { ...o, open: open.length ? open : d.min, close: close.length ? close : d.max });
  }
  return out;
}

/** How a grip's force is shared among the fingers (the thumb opposes them all). */
const GRIP_SHARE = { index: 0.3, middle: 0.32, ring: 0.22, little: 0.16 };
/**
 * The force (N) each digit of a grip presses with to hold kg: friction μ on both sides of the handle (Σ N = m g / μ,
 * the thumb as much as the fingers together), at least o.squeeze a digit (a held knife is held firmly); o.hook (a
 * climber's crimp, a bag's handle on the fingers): the fingers take the weight itself, the thumb nothing. Only the digits
 * that touch (o.touching: ids) when given. → { [digit id]: N }.
 */
export function gripForces(rig, ids, kg, o = {}) {
  const D = rig?.__norm ?? normalizeDetail(rig);
  const g = o.g ?? 9.81, mu = Math.max(0.05, o.mu ?? 0.6), squeeze = o.squeeze ?? 0;
  const on = ids.filter((id) => D.digits[id] && (!o.touching || o.touching.includes(id)));
  const thumbs = on.filter((id) => D.digits[id].kind === 'thumb'), fingers = on.filter((id) => D.digits[id].kind === 'finger');
  const W = Math.max(0, kg) * g;
  const total = o.hook ? W : W / mu;
  const fingerSum = o.hook || !thumbs.length ? total : total / 2;
  const sh = fingers.map((id) => GRIP_SHARE[D.digits[id].role] ?? 1 / Math.max(1, fingers.length));
  const shSum = sh.reduce((a, x) => a + x, 0) || 1;
  const out = {};
  fingers.forEach((id, k) => (out[id] = Math.max(squeeze, (fingerSum * sh[k]) / shSum)));
  const fsum = fingers.reduce((a, id) => a + out[id], 0);
  for (const id of thumbs) out[id] = o.hook ? 0 : Math.max(squeeze, fsum / thumbs.length);
  return out;
}

/* ---------------------------------------------------------------- muscles that work */

/**
 * The torque (N·m) a joint holds: parts [{ m (kg), at: [x, y, z] (its centre, the world, y up) }] beyond it under gravity g,
 * and forces [{ at, F: [x, y, z] (N) }] (FEAT-201's on its contacts, a load in the hand); joint: [x, y, z]. |Σ r × F|.
 */
export function jointTorque(joint, parts = [], g = 9.81, forces = []) {
  let tx = 0, ty = 0, tz = 0;
  for (const p of parts) {
    const r = sub(p.at, joint);
    // (r × (0, −m g, 0))
    tx += r[2] * p.m * g;
    tz -= r[0] * p.m * g;
  }
  for (const f of forces) {
    const r = sub(f.at, joint);
    const c = cross(r, f.F);
    tx += c[0];
    ty += c[1];
    tz += c[2];
  }
  return Math.hypot(tx, ty, tz);
}
/** How hard a muscle works (0..1): the torque over its most, a little held back (a muscle at rest is soft). */
export const muscleLoad = (m, torque) => Math.max(0, Math.min(1, (torque / (m?.maxTorque || 50) - 0.04) / 0.96));

/* ---------------------------------------------------------------- the assistant's tools */
import { loadRigEvents } from './rigEvents.js';
import { rigFile } from './rigFiles.js';

/** The rig's tables: the one edited (the rig events' store), else its rig file's. */
function rigTables(T, rig) {
  const k = String(rig ?? 'human');
  const own = T?.lib?.[k] ?? loadRigEvents(T?.o?.storage ?? globalThis.localStorage)?.[k];
  const F = rigFile(k);
  const fr = F ? Object.values(F.rigs)[0] : null;
  const pick = (key) => own?.[key] ?? fr?.[key];
  return { k, own, def: { bones: pick('bones'), digits: pick('digits'), chains: pick('chains'), poses: pick('poses'), muscles: pick('muscles') } };
}
/** The assistant's tables (editor/assistantApi.js LIBRARY_TOOLS: the rig events' store). */
export const RIG_DETAIL_LIBRARY = { editRigDetail: 'rigEvents' };
export const rigDetailMethods = {
  getRigDetail({ rig = 'human', rung } = {}) {
    const { k, def } = rigTables(this, rig);
    const items = detailItems(def);
    const at = rung != null ? detailAt(def, rung) : null;
    return { rig: k, rungs: LOD_RUNGS, items, poses: Object.keys(def.poses ?? {}), ...(at ? { at } : {}) };
  },
};
export const rigDetailPlans = {
  editRigDetail(a, T) {
    const k = String(a.rig ?? 'human');
    T.lib[k] ??= {};
    const { def } = rigTables({ lib: T.lib, o: T.o }, k);
    let D = def;
    let what;
    if (a.op === 'setLod') {
      D = setDetailLod(def, a.kind, a.id, a.lod, { whole: a.whole });
      what = `${a.kind} “${a.id}” runs out to the ${LOD_RUNGS[rungIndex(a.lod)]} rung`;
    } else if (a.op === 'setPose') {
      if (!a.pose) throw new Error('setPose: pose (its name) and curl ({ digit | role | kind | "*": [rad a joint] }).');
      D = clone(def);
      D.poses ??= {};
      D.poses[a.pose] = { ...(D.poses[a.pose] ?? {}), ...(a.label ? { label: a.label } : {}), curl: { ...(D.poses[a.pose]?.curl ?? {}), ...(a.curl ?? {}) } };
      what = `pose “${a.pose}” set`;
    } else throw new Error('op: setLod (kind, id, lod) or setPose (pose, curl).');
    T.lib[k] = { ...T.lib[k], bones: D.bones, digits: D.digits, chains: D.chains, poses: D.poses, muscles: D.muscles };
    return { summary: `Rig “${k}”: ${what}.`, result: { rig: k, items: detailItems(D) } };
  },
};

/** The digits' joints in a stable order (their bones' indices after a skeleton's own: operator/rig.js). */
export function digitJointList(rig) {
  const D = rig?.__norm ?? normalizeDetail(rig);
  const out = [];
  for (const [id, d] of Object.entries(D.digits)) d.joints.forEach((j, k) => out.push({ digit: id, k, name: j.name, at: j.at, r: j.r, parent: k ? d.joints[k - 1].name : d.parent, axis: d.axes?.[k] ?? d.axis }));
  return out;
}
/** A tables' normalized copy kept on it (poseCurl's fast path, each frame). */
export function prepared(rig) {
  if (!rig) return null;
  if (!rig.__norm) Object.defineProperty(rig, '__norm', { value: normalizeDetail(rig), enumerable: false });
  return rig.__norm;
}
export { r4 };
