import RULES from '../files/rules/hitMarks.json' with { type: 'json' };
import { hitAt, dirToLocal } from './anatomy.js';
import { regionAt, chartOf, chartPoint, FLUIDS } from './traceMap.js';

/**
 * What a hit leaves on him where it struck (FEAT-273, WP-WOUNDS): a mark kept on the one hit (e.hitMarks) in his bind
 * pose (the frame of his skin's and his trace map's points: sim/traceMap.js's chart), by the weapon and the force
 * (src/files/rules/hitMarks.json): a cut, a stab, a puncture or a bruise; the blood put there; the hole or tear in the
 * garment over it. Kept until it is healed (its type's healS) or the marks are cleared (healMarks: the Rig's Reset);
 * the blood washed off (washMarks: wading, a wash) leaves the wound. Pure: no three.js. Drawn by operator/hitMarksFig.js
 * (the skin's scar slots, the trace map's blood, the garments' holes).
 *
 *   markOf(kind)                       → { type, T (its rules), size } or null (no mark: a sting, fire, water)
 *   markHit(e, p, kind, o)             a hit in the simulation (sim/wounds.js wound): world point p, o.dir, o.dmg, o.t → the mark
 *   addMark(e, o)                      a mark at a bind-pose point (o.p, o.dir, o.kind, o.dmg, o.t; o.n its normal) → the mark
 *   bindOfSegment(P)                   anatomy's segment hit (sim/anatomy.js hitAt) as a bind-pose point on its surface
 *   woundSlots(marks, now, n)          the skin's scar slots for the newest n: [[a: x y z width, b: x y z freshness | age]]
 *   holeSlots(marks, n)                the garments' holes for the newest n: [{ a, b, w, n }]
 *   healMarks(e, now?)                 the healed ones gone (now given), or all of them
 *   washMarks(e)                       their blood washed off (not painted again on a new map)
 */
export const HIT_MARKS = RULES;
const TYPES = RULES.types;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nz = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** The mark a weapon (sim/wounds.js WEAPONS; 'bullet' a rifle round) makes: { type, T, size }, or null. */
export function markOf(kind) {
  const k = kind === 'bullet' ? 'rifle' : kind;
  const type = RULES.weapons[k];
  return type && TYPES[type] ? { type, T: TYPES[type], size: RULES.size[k] ?? 1 } : null;
}

/** The force's share of the size: sqrt of the damage factor, within the rules' bounds. */
export const forceK = (dmg = 1) => clamp(Math.sqrt(Math.max(0, dmg)), RULES.force.min, RULES.force.max);

/**
 * The bind-pose point of a segment hit (sim/anatomy.js hitAt's P: its segment as he stands, t along it, x and f its
 * offset across: his left and his front, whatever his stance): along its axis as he stands, out to its radius on the
 * side it was struck.
 */
export function bindOfSegment(P) {
  const s = P.seg;
  const ax = add(s.a, mul(sub(s.b, s.a), clamp(P.t ?? 0.5, 0, 1)));
  const l = Math.hypot(P.x ?? 0, P.f ?? 0);
  const out = l > 1e-6 ? [P.x / l, 0, P.f / l] : [0, 0, 1];
  return add(ax, mul(out, s.r));
}

/** A bind-pose point on his chart's surface (the region it is on): { p, n, r }. */
function onSurface(p) {
  const r = Math.max(0, regionAt(p));
  const [u, v] = chartOf(p, r);
  const c = chartPoint(r, u, v);
  return { p: c.p, n: c.n, r };
}

/**
 * A hit in the simulation (sim/wounds.js wound, after it got through): at the world point p by kind, coming along
 * o.dir (world), o.dmg the damage factor (the weapon's dmg × what got through), o.t the world's time. → the mark, or null.
 */
export function markHit(e, p, kind, o = {}) {
  if (!e || !p || !markOf(kind)) return null;
  const P = hitAt(e, p);
  if (!P) return null;
  const S = onSurface(bindOfSegment(P));
  const dir = o.dir && Math.hypot(...o.dir) > 0 ? dirToLocal(e, o.dir) : mul(S.n, -1);
  return addMark(e, { p: S.p, n: S.n, r: S.r, dir, kind, dmg: o.dmg ?? 1, t: o.t ?? 0 });
}

/**
 * A mark on e at a bind-pose point: o.p (on his skin: the Rig's ray on his mesh; or the chart's), o.dir (the blow's
 * way, bind pose), o.kind (a weapon), o.dmg (the damage factor), o.t (time), o.n its normal (else the chart's). The
 * oldest dropped past the rules' max. → the mark: { id, type, kind, r, p, n, tan, len, w, blood, bloodR, along, hole, t }.
 */
export function addMark(e, o = {}) {
  const M = markOf(o.kind);
  if (!e || !M || !o.p) return null;
  const S = o.n ? { p: o.p, n: o.n, r: o.r ?? Math.max(0, regionAt(o.p)) } : { ...onSurface(o.p), p: o.p.slice() };
  const n = nz(S.n);
  // (a blade drawn across: the line along the blow's way over the skin; straight in: across him, level)
  const d = o.dir ?? mul(n, -1);
  let tan = sub(d, mul(n, dot(d, n)));
  if (Math.hypot(...tan) < 0.2 * (Math.hypot(...d) || 1)) tan = cross(n, [0, 1, 0]);
  if (Math.hypot(...tan) < 1e-3) tan = [1, 0, 0];
  tan = nz(tan);
  const T = M.T, k = forceK(o.dmg) * M.size;
  const mark = {
    id: (e.hitMarkN = (e.hitMarkN ?? 0) + 1),
    type: M.type, kind: o.kind, r: S.r, p: S.p.slice(), n, tan,
    len: (T.len ?? 0) * k, w: M.type === 'bruise' ? (T.radius ?? 0.03) * k : (T.width ?? 0.004) * Math.sqrt(k),
    blood: (T.blood ?? 0) * Math.min(1.5, k), bloodR: (T.bloodR ?? 0.025) * Math.sqrt(k), along: T.along ?? 1,
    hole: T.hole ? { w: T.hole * k, len: (T.len ?? 0) * k * (T.tear ?? 0) } : null,
    t: o.t ?? 0,
  };
  const L = (e.hitMarks ??= []);
  L.push(mark);
  if (L.length > RULES.max) L.splice(0, L.length - RULES.max);
  e.hitMarksV = (e.hitMarksV ?? 0) + 1;
  // (further off: his region's stain in his weather masks, sim/bodyWeather.js, tinted with the blood)
  const st = e.bw;
  if (mark.blood > 0 && st?.stain && S.r >= 0) {
    const a = RULES.mid.tint * mark.blood, i = S.r * 4, was = st.stain[i + 3];
    const col = FLUIDS.blood.col, w = a / (a + was || 1);
    for (let c = 0; c < 3; c++) st.stain[i + c] += (col[c] - st.stain[i + c]) * w;
    st.stain[i + 3] = Math.min(1, was + a);
    st.version = (st.version ?? 0) + 1;
  }
  return mark;
}

/** A mark's freshness (1 just made .. 0 healed) at now. */
export const freshness = (m, now = 0) => clamp(1 - (now - m.t) / (TYPES[m.type]?.healS ?? 1e6), 0, 1);

/**
 * The skin's scar slots (operator/skinShader.js uScA, uScB) for the newest n marks not healed: a wound a segment
 * [a.xyz, its width] → [b.xyz, its freshness (1 open and wet .. 0 a closed line)]; a bruise [p, −its radius] → [p, its
 * age 0 fresh .. 1 yellowed]. → [[a4, b4]], newest first.
 */
export function woundSlots(marks, now = 0, n = RULES.slots) {
  const out = [];
  for (let i = (marks?.length ?? 0) - 1; i >= 0 && out.length < n; i--) {
    const m = marks[i], f = freshness(m, now);
    if (f <= 0) continue;
    const P = m.skinP ?? m.p;
    if (m.type === 'bruise') {
      out.push([[P[0], P[1], P[2], -m.w], [P[0], P[1] + 0.001, P[2], 1 - f]]);
      continue;
    }
    const h = mul(m.tan, m.len / 2);
    const a = sub(P, h), b = add(P, h);
    out.push([[a[0], a[1], a[2], m.w], [b[0], b[1], b[2], Math.max(0.02, f)]]);
  }
  return out;
}

/** The garments' holes (operator/clothFigure.js uHoA, uHoB, uHoN) for the newest n marks that went through: [{ a, b, w, n }]. */
export function holeSlots(marks, n = RULES.slots) {
  const out = [];
  for (let i = (marks?.length ?? 0) - 1; i >= 0 && out.length < n; i--) {
    const m = marks[i];
    if (!m.hole) continue;
    const h = mul(m.tan, m.hole.len / 2);
    out.push({ a: sub(m.p, h), b: add(m.p, h), w: m.hole.w, n: m.n });
  }
  return out;
}

/** The healed marks gone (now given: those past their healS), or all of them (the Rig's Reset). → how many are left. */
export function healMarks(e, now = null) {
  if (!e?.hitMarks) return 0;
  const before = e.hitMarks.length;
  if (now == null) e.hitMarks.length = 0;
  else e.hitMarks = e.hitMarks.filter((m) => freshness(m, now) > 0);
  if (e.hitMarks.length !== before) e.hitMarksV = (e.hitMarksV ?? 0) + 1;
  if (!e.hitMarks.length) e.hitMarks = null;
  return e.hitMarks?.length ?? 0;
}

/** Their blood washed off (below a height in the bind pose, m: wading; all by default): not painted on his next map. */
export function washMarks(e, below = Infinity) {
  let n = 0;
  for (const m of e?.hitMarks ?? []) if (!m.washed && m.p[1] < below) (m.washed = true), n++;
  return n;
}
