/**
 * Scars on the body (FEAT-462, WP-BODYSCARS, the user's: "allow scars to appear not only on head but also belly, chest, knees,
 * legs, arms"): each in a zone of his body (belly, chest, back, upper arm, forearm, thigh, knee, shin), at a point of his skin
 * in the figure's bind pose, sized, turned and aged as the face's (sim/faceScars.js), kept in looks.bodyScars (saved with his
 * looks: ai/agents.js, ai/agentLooksSave.js). Drawn in his body's skin, the scars' slots of his material (operator/sculptLayers.js
 * bodyScarsOn; operator/skinShader.js uScA, uScB, render/tslBody.js scarMark). Pure (no three.js). Its numbers:
 * src/files/rules/bodyScars.json.
 *
 *   BODY_SCARS, BODY_SCAR_ZONES     the rules, the zones' keys
 *   BODY_SCAR_MAX                   the most kept (the slots are four, shared with the body layer's scars, wounds and bruises)
 *   normalizeBodyScars(list)        → [{ zone, x, y, z, len, w, rot, age }] within range, at most BODY_SCAR_MAX, or null
 *   bodyZoneOf(p)                   the zone of a bind-pose point on his skin → its key, or null (his head, hands, feet)
 *   scarFresh(age)                  the slot's freshness (uScB.w) for an age: fresh .. old (below 0: sunken)
 *   bodyScarSegment(s, rho?)        → { a, b, w, l, len }: its ends in the bind pose (wrapped round its zone's axis, the line
 *                                   pushed out to lie as near the skin at its middle as at its ends; shortened across a narrow
 *                                   limb), its width and freshness; rho: the skin's distance from the axis there (else its point's)
 *   bodyScarSlots(list, at, A, B, n, rhoOf?)  the scars into the slot arrays A, B (vec4s) from slot at, at most n → how many put
 *   bodyScarAt(zone, o?, seed?)     a scar on a zone's own spot (rules t, dir, rot), o { len, w, rot, age } → a scar or null
 *   bodyScarAdd(list, p, o?)        a scar put at a bind-pose point p → { list, done, why }
 *   bodyScarNear(list, p, reach?)   the scar whose line passes nearest p within reach → its index, or -1
 *   bodyScarsKey(list)              a short key of the list ('' none)
 */
import BODY_SCARS from '../files/rules/bodyScars.json' with { type: 'json' };

export { BODY_SCARS };
export const BODY_SCAR_MAX = BODY_SCARS.max;
export const BODY_SCAR_ZONES = Object.keys(BODY_SCARS.zones);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const R = BODY_SCARS.range, DEF = BODY_SCARS.defaults;
const inR = (k, v, d) => clamp(Number.isFinite(v) ? v : d, R[k][0], R[k][1]);
const r4 = (v) => Math.round(v * 10000) / 10000;
const r5 = (v) => Math.round(v * 100000) / 100000;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const l = len3(a);
  return l > 1e-9 ? mul(a, 1 / l) : null;
};
const isP = (p) => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every(Number.isFinite);

/** A zone's axis: its end a, its unit u (b → a: up or toward his middle), its length. */
function axisOf(Z) {
  const d = sub(Z.a, Z.b);
  return { a: Z.a, u: unit(d), L: len3(d) };
}
/** Point p about a zone's axis: the axis point q (unclamped along), t (0 at a, 1 at b), the way out n and the distance rho. */
function aboutAxis(Z, p) {
  const A = axisOf(Z);
  const s = dot(sub(p, A.a), A.u);
  const q = add(A.a, mul(A.u, s));
  const rv = sub(p, q), rho = len3(rv);
  return { q, u: A.u, t: -s / A.L, rho, n: rho > 1e-9 ? mul(rv, 1 / rho) : null, L: A.L };
}

/** The body's scars made whole (a zone that exists, its point, each field within range; the defaults where unset). → list or null. */
export function normalizeBodyScars(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const s of list) {
    if (!s || !BODY_SCARS.zones[s.zone] || ![s.x, s.y, s.z].every(Number.isFinite)) continue;
    if (out.length >= BODY_SCAR_MAX) break;
    out.push({
      zone: s.zone,
      x: r4(inR('p', s.x)),
      y: r4(inR('p', s.y)),
      z: r4(inR('p', s.z)),
      len: r5(inR('len', s.len, DEF.len)),
      w: r5(inR('w', s.w, DEF.w)),
      rot: Math.round(inR('rot', s.rot, DEF.rot)),
      age: +inR('age', s.age, DEF.age).toFixed(2),
    });
  }
  return out.length ? out : null;
}

/**
 * The zone of a bind-pose point on his skin: the zone (not one reached only by another, `only`) whose axis is nearest by
 * |its distance - r| / r (beyond either end its distance to that end) × prefer, within off; a trunk zone's point facing back
 * (its way out's z below backZ): the back. → its key or null.
 */
export function bodyZoneOf(p) {
  if (!isP(p)) return null;
  let best = null, bs = BODY_SCARS.off;
  for (const [k, Z] of Object.entries(BODY_SCARS.zones)) {
    if (Z.only) continue;
    const X = aboutAxis(Z, p);
    // (past an end: how far past it, along the axis, counted with the distance off the skin)
    const past = X.t < 0 ? -X.t * X.L : X.t > 1 ? (X.t - 1) * X.L : 0;
    const sc = (Math.hypot(Math.abs(X.rho - Z.r), past) / Z.r) * (Z.prefer ?? 1);
    if (sc < bs) (bs = sc), (best = k);
  }
  if (best && BODY_SCARS.zones[best].trunk) {
    const n = aboutAxis(BODY_SCARS.zones[best], p).n;
    if (n && n[2] < BODY_SCARS.backZ) {
      const back = Object.entries(BODY_SCARS.zones).find(([, Z]) => Z.only === 'back');
      if (back) best = back[0];
    }
  }
  return best;
}

/** The slot's freshness (uScB.w) for an age 0 fresh .. 1 old: the rules' fresh to old (below 0: an old scar, sunken and paler). */
export const scarFresh = (age) => {
  const a = clamp(Number.isFinite(age) ? age : DEF.age, 0, 1);
  return Math.round((BODY_SCARS.fresh + (BODY_SCARS.old - BODY_SCARS.fresh) * a) * 10000) / 10000;
};

/**
 * Its segment in the bind pose: the middle at its point (rho: the skin's distance from the zone's axis there, else the point's
 * own), its ends half its length off along its turn (0 round the axis, 90 along it toward a), wrapped round the axis at that
 * distance; the line between them pushed out by 2 / (1 + cos θ) (θ the half-angle it spans round the axis) so it is as near the
 * skin at its middle as at its ends; that gap kept within sag × its width (shortened across a narrow limb). → { a, b, w, l, len }.
 */
export function bodyScarSegment(s, rho0) {
  const Z = BODY_SCARS.zones[s?.zone];
  if (!Z || ![s.x, s.y, s.z].every(Number.isFinite)) return null;
  const p = [s.x, s.y, s.z];
  const X = aboutAxis(Z, p);
  const rho = Number.isFinite(rho0) && rho0 > 1e-4 ? rho0 : X.rho;
  // (on the axis itself: none to wrap round; the zone's own way out)
  const n = X.n ?? unit(sub(Z.dir, mul(X.u, dot(Z.dir, X.u)))) ?? [0, 0, 1];
  const round = unit(cross(X.u, n)) ?? [1, 0, 0];
  const t = (inR('rot', s.rot, DEF.rot) * Math.PI) / 180;
  let h = inR('len', s.len, DEF.len) / 2;
  const w = inR('w', s.w, DEF.w);
  const c = Math.abs(Math.cos(t));
  // (the gap of a chord over its arc: rho·tan²(θ/2) ≤ sag·w → θ ≤ 2·atan(√(sag·w / rho)))
  const thMax = 2 * Math.atan(Math.sqrt((BODY_SCARS.sag * w) / Math.max(rho, 1e-4)));
  if (c > 1e-6 && (h * c) / rho > thMax) h = (thMax * rho) / c;
  const th = (h * c) / rho, along = h * Math.sin(t), sg = Math.cos(t) < 0 ? -1 : 1;
  const out = (2 * rho) / (1 + Math.cos(th));
  const end = (k) => add(add(X.q, mul(X.u, k * along)), add(mul(n, out * Math.cos(th)), mul(round, k * sg * out * Math.sin(th))));
  return { a: end(-1).map(r5), b: end(1).map(r5), w, l: scarFresh(s.age), len: r5(2 * h) };
}

/**
 * The scars into the slot arrays A, B (Float32Array, vec4s: A [a.xyz, w], B [b.xyz, its freshness]) from slot at, at most n of
 * them; rhoOf(scar, i) the skin's distance from its zone's axis where the operator found his skin (else its point's). → how many.
 */
export function bodyScarSlots(list, at, A, B, n, rhoOf = null) {
  let k = 0;
  for (const [i, s] of (list ?? []).entries()) {
    if (k >= n) break;
    const S = bodyScarSegment(s, rhoOf?.(s, i));
    if (!S) continue;
    A.set([...S.a, S.w], (at + k) * 4);
    B.set([...S.b, S.l], (at + k) * 4);
    k++;
  }
  return k;
}

/** The distance of a bind-pose point from a zone's axis (the operator's snap: where his skin is about a scar's zone). */
export function zoneRho(zone, p) {
  const Z = BODY_SCARS.zones[zone];
  return Z && isP(p) ? aboutAxis(Z, p).rho : null;
}
/** The point at a zone's distance r from its axis, in the way out of p (the operator's snap: p moved out or in to rho). */
export function zoneAt(zone, p, rho) {
  const Z = BODY_SCARS.zones[zone];
  if (!Z || !isP(p)) return null;
  const X = aboutAxis(Z, p);
  return X.n ? add(X.q, mul(X.n, rho)) : null;
}

/** A scar on a zone's own spot (rules t, dir, rot; seed: a little along and round it), o { len, w, rot, age }. → a scar or null. */
export function bodyScarAt(zone, o = {}, seed = 0) {
  const Z = BODY_SCARS.zones[zone];
  if (!Z) return null;
  const A = axisOf(Z);
  const t = clamp(Z.t + 0.12 * Math.sin(seed * 2.3), 0.1, 0.9);
  const q = add(Z.b, mul(A.u, A.L * (1 - t)));
  const n = unit(sub(Z.dir, mul(A.u, dot(Z.dir, A.u)))) ?? [0, 0, 1];
  const round = unit(cross(A.u, n)) ?? [1, 0, 0];
  const a = 0.25 * Math.sin(seed * 1.7);
  const p = add(q, mul(add(mul(n, Math.cos(a)), mul(round, Math.sin(a))), Z.r));
  return normalizeBodyScars([{ zone, x: p[0], y: p[1], z: p[2], len: o.len, w: o.w, rot: o.rot ?? Z.rot, age: o.age }])?.[0] ?? null;
}

/** A scar put at a bind-pose point p (o: zone (else the point's), len, w, rot, age) → { list, done, why }. */
export function bodyScarAdd(list0, p, o = {}) {
  const list = normalizeBodyScars(list0) ?? [];
  if (!isP(p)) return { list, done: null, why: 'not on his body' };
  const zone = o.zone && BODY_SCARS.zones[o.zone] ? o.zone : bodyZoneOf(p);
  if (!zone) return { list, done: null, why: 'not on a zone scars take (belly, chest, back, arms, thighs, knees, shins): on his head, the Where: head scars' };
  if (list.length >= BODY_SCAR_MAX) return { list, done: null, why: `body scars: at most ${BODY_SCAR_MAX} (the skin's four slots, shared with wounds and bruises)` };
  const next = normalizeBodyScars([...list, { zone, x: p[0], y: p[1], z: p[2], len: o.len, w: o.w, rot: o.rot, age: o.age }]);
  return { list: next, done: `scar on the ${BODY_SCARS.zones[zone].label.toLowerCase()}` };
}

/** The scar whose drawn line passes nearest bind-pose point p within reach (m; rules brush.erase). → its index, or -1. */
export function bodyScarNear(list, p, reach = BODY_SCARS.brush.erase) {
  if (!Array.isArray(list) || !isP(p)) return -1;
  let best = -1, bd = reach;
  list.forEach((s, i) => {
    const S = bodyScarSegment(s);
    if (!S) return;
    const ab = sub(S.b, S.a), L2 = dot(ab, ab);
    const h = L2 > 0 ? clamp(dot(sub(p, S.a), ab) / L2, 0, 1) : 0;
    const d = len3(sub(p, add(S.a, mul(ab, h))));
    if (d <= bd) (bd = d), (best = i);
  });
  return best;
}

/** A short key of the list ('' none): what the operator re-places the slots by. */
export const bodyScarsKey = (list) => (Array.isArray(list) && list.length ? list.map((s) => [s.zone, s.x, s.y, s.z, s.len, s.w, s.rot, s.age].join(',')).join(';') : '');
