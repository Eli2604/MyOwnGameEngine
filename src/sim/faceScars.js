/**
 * Scars on the face (FEAT-368, WP-JEWEL): placed, sized, oriented and aged, kept in looks.face.scars (sim/faceSculpt.js
 * normalizeFace keeps them through sim/faceMakeup.js normalizeMakeup), drawn on the close ICT head as the skin's fine detail
 * (operator/faceMakeup.js: the uMK uniform's slots after the pimples and warts, MK_SCAR on). Pure (no three.js). Its numbers:
 * src/files/rules/faceScars.json.
 *
 *   FACE_SCARS                     the rules
 *   SCAR_MAX, SCAR_SLOTS           the most scars, the uniform's vec4s for them (three a scar)
 *   normalizeFaceScars(list)       → [{ x, y, z?, len, w, rot, age }] within range, at most SCAR_MAX, or null
 *   scarLine(s)                    → { a, c, b }: its ends and middle in the face's plane ([x, y])
 *   bodyScarsOnFace(scars, H)      the body's scars (bind space [x1, y1, z1, x2, y2, z2, width]) that lie on the head as face
 *                                  scars (old), by the head's frame H ({ o, x, y, z }: operator/sculpt.js P.H)
 *   snapScars(scars, H, n, out, at) each scar's three points onto the head at rest (H head-local, its first n vertices the
 *                                  skin) into out from vec4 slot at: [a, w], [c, age], [b, 0]; the rest 0 → how many
 *   scarAdd(face, p, o)            a scar put on a face at head-local p ([x, y, z]) → a new face
 *   headLocal(p, H), inHeadBox(q)  (WP-SCARBRUSH) a bind-space point in the head's frame H; is a head-local point on his head
 *   scarNear(scars, p, reach)      (WP-SCARBRUSH) the scar whose line passes nearest head-local p within reach → index or -1
 *   normalizeFaceMoles(list)       (FEAT-291 WP-PERSON2) → [{ x, y, z?, r, dark, raise }] within range, at most moles.max, or null
 *   molesAsScars(moles)            the moles as the scar slots take them (a point: len 0, w its radius, age 1 + dark, raise)
 */
import FACE_SCARS from '../files/rules/faceScars.json' with { type: 'json' };

export { FACE_SCARS };
export const SCAR_MAX = FACE_SCARS.max;
export const SCAR_SLOTS = SCAR_MAX * 3;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const R = FACE_SCARS.range, DEF = FACE_SCARS.defaults;
const inR = (k, v, d) => clamp(Number.isFinite(v) ? v : d, R[k][0], R[k][1]);
const r4 = (v) => Math.round(v * 10000) / 10000;
const r5 = (v) => Math.round(v * 100000) / 100000;

/** The face's scars made whole (each field within its range, the defaults where unset; one with no place left out). → list or null. */
export function normalizeFaceScars(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const s of list) {
    if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.y)) continue;
    if (out.length >= SCAR_MAX) break;
    out.push({
      x: r4(inR('x', s.x)),
      y: r4(inR('y', s.y)),
      ...(Number.isFinite(s.z) ? { z: r4(inR('z', s.z)) } : {}),
      len: r5(inR('len', s.len, DEF.len)),
      w: r5(inR('w', s.w, DEF.w)),
      rot: Math.round(inR('rot', s.rot, DEF.rot)),
      age: +inR('age', s.age, DEF.age).toFixed(2),
    });
  }
  return out.length ? out : null;
}

const MO = FACE_SCARS.moles, MR = MO.range, MD = MO.defaults;
const inM = (k, v) => clamp(Number.isFinite(v) ? v : MD[k], MR[k][0], MR[k][1]);
/** (FEAT-291 WP-PERSON2) the face's moles made whole (x, y, z as a scar's; r, dark, raise within range); at most moles.max. → list or null. */
export function normalizeFaceMoles(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const m of list) {
    if (!m || !Number.isFinite(m.x) || !Number.isFinite(m.y)) continue;
    if (out.length >= MO.max) break;
    out.push({ x: r4(inR('x', m.x)), y: r4(inR('y', m.y)), ...(Number.isFinite(m.z) ? { z: r4(inR('z', m.z)) } : {}), r: r5(inM('r', m.r)), dark: +inM('dark', m.dark).toFixed(2), raise: +inM('raise', m.raise).toFixed(2) });
  }
  return out.length ? out : null;
}
/** The moles as the scars' slots draw them: a point (len 0: its three points one), w its radius, age 1 + dark (> 1: a mole), raise. */
export const molesAsScars = (moles) => (moles ?? []).map((m) => ({ x: m.x, y: m.y, ...(Number.isFinite(m.z) ? { z: m.z } : {}), len: 0, w: m.r, rot: 0, age: 1 + m.dark, raise: m.raise, mole: true }));

/** Its ends and middle in the face's plane: [x, y] each. */
export function scarLine(s) {
  const t = (s.rot * Math.PI) / 180, h = s.len / 2, dx = Math.cos(t) * h, dy = Math.sin(t) * h;
  return { a: [s.x - dx, s.y - dy], c: [s.x, s.y], b: [s.x + dx, s.y + dy] };
}

/** (WP-SCARBRUSH) A point of the figure's bind space ([x, y, z]) in the head's frame H ({ o, x, y, z }: operator/sculpt.js P.H) → head-local [x, y, z]. */
export function headLocal(p, H) {
  const d = [p[0] - H.o[0], p[1] - H.o[1], p[2] - H.o[2]];
  return ['x', 'y', 'z'].map((k) => d[0] * H[k][0] + d[1] * H[k][1] + d[2] * H[k][2]);
}
/** (WP-SCARBRUSH) Is head-local q on his head: inside the head's box (rules body: |x| ≤ x, y within y, z ≥ z)? */
export function inHeadBox(q) {
  const B = FACE_SCARS.body;
  return Array.isArray(q) && q.length >= 3 && q.every(Number.isFinite) && Math.abs(q[0]) <= B.x && q[1] >= B.y[0] && q[1] <= B.y[1] && q[2] >= B.z;
}

/**
 * The body's scars on his head (sim/bodyLayers.js skin.scars: [x1, y1, z1, x2, y2, z2, width], the figure's bind space) as
 * face scars: both ends taken into the head's frame H ({ o, x, y, z }), kept where both lie in the head's box (rules body),
 * as old scars. → [{ x, y, z, len, w, rot, age, body: true }].
 */
export function bodyScarsOnFace(scars, H) {
  if (!Array.isArray(scars) || !H) return [];
  const B = FACE_SCARS.body, out = [];
  const loc = (p) => headLocal(p, H), on = inHeadBox;
  for (const s of scars) {
    if (!Array.isArray(s) || s.length < 7 || !s.every(Number.isFinite)) continue;
    const a = loc(s.slice(0, 3)), b = loc(s.slice(3, 6));
    if (!on(a) || !on(b)) continue;
    const m = a.map((v, k) => (v + b[k]) / 2);
    out.push({ x: r4(m[0]), y: r4(m[1]), z: r4(m[2]), len: r5(clamp(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), R.len[0], R.len[1])), w: r5(clamp(s[6] * 0.5, R.w[0], R.w[1])), rot: Math.round((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI), age: B.age, body: true });
  }
  return out;
}

/**
 * The skin vertex for a point of the face (x, y; z: its depth where known, else the front-most skin there): the nearest
 * within snap in x and y (scored by depth), else within three times that. → its index or -1.
 */
function snapOne(H, n, x, y, z, snap) {
  let b0 = -Infinity, i0 = -1, b1 = -Infinity, i1 = -1;
  const s1 = snap * 3;
  for (let i = 0; i < n; i++) {
    const hx = H[i * 3], hy = H[i * 3 + 1], hz = H[i * 3 + 2];
    const dx = Math.abs(hx - x), dy = Math.abs(hy - y);
    if (dx > s1 || dy > s1 || !Number.isFinite(hz)) continue;
    const sc = Number.isFinite(z) ? -Math.abs(hz - z) - Math.hypot(dx, dy) : hz - Math.hypot(dx, dy) * 0.5;
    if (dx <= snap && dy <= snap) {
      if (sc > b0) (b0 = sc), (i0 = i);
    } else if (sc > b1) (b1 = sc), (i1 = i);
  }
  return i0 >= 0 ? i0 : i1;
}

/**
 * Each scar onto the head at rest: its middle snapped (at its z where given, else the front-most skin), its ends at the
 * middle's depth; into out from vec4 slot at, three a scar: [a.xyz, w], [c.xyz, age], [b.xyz, 1]; the rest of the slots 0.
 * → how many placed.
 */
export function snapScars(scars, H, n, out, at, snap = 0.004) {
  out.fill(0, at * 4, (at + SCAR_SLOTS) * 4);
  let k = 0;
  for (const s of scars ?? []) {
    if (k >= SCAR_MAX) break;
    const L = scarLine(s);
    const ic = snapOne(H, n, L.c[0], L.c[1], s.z, snap);
    if (ic < 0) continue;
    const zc = H[ic * 3 + 2];
    const ia = snapOne(H, n, L.a[0], L.a[1], zc, snap), ib = snapOne(H, n, L.b[0], L.b[1], zc, snap);
    if (ia < 0 || ib < 0) continue;
    // (the ends where the line says, at the skin's depth there: the snapped vertices' depths, the line's own x and y)
    const P = (i, q) => [q[0], q[1], H[i * 3 + 2]];
    const o = (at + k * 3) * 4;
    out.set([...P(ia, L.a), s.w], o);
    out.set([H[ic * 3], H[ic * 3 + 1], zc, Math.max(1e-4, s.age)], o + 4);
    // (a mole's raise in the third slot's w, FEAT-291; a scar's 1, unused)
    out.set([...P(ib, L.b), s.mole ? s.raise ?? 0 : 1], o + 8);
    k++;
  }
  return k;
}

/** A scar put on a face at head-local p ([x, y, z]; o: len, w, rot, age) → { face, done, why }. */
export function scarAdd(face, p, o = {}) {
  if (!Array.isArray(p) || !p.slice(0, 3).every(Number.isFinite)) return { face, done: null, why: 'not on his head' };
  const list = normalizeFaceScars(face?.scars) ?? [];
  if (list.length >= SCAR_MAX) return { face, done: null, why: `scars: at most ${SCAR_MAX}` };
  const scars = normalizeFaceScars([...list, { x: p[0], y: p[1], z: p[2], len: o.len, w: o.w, rot: o.rot, age: o.age }]);
  return { face: { ...(face ?? {}), scars }, done: `scar at ${p.map((v) => v.toFixed(3)).join(', ')}` };
}

/**
 * (WP-SCARBRUSH) The scar nearest head-local p ([x, y, z]): its line (scarLine, in the face's plane) within reach (m; rules
 * brush.erase) of p's x and y; one with a depth only where that is within three reaches of p's z (the other side of his head
 * not taken). → its index in scars, or -1.
 */
export function scarNear(scars, p, reach = FACE_SCARS.brush.erase) {
  if (!Array.isArray(scars) || !Array.isArray(p) || !p.slice(0, 3).every(Number.isFinite)) return -1;
  let best = -1, bd = reach;
  scars.forEach((s, i) => {
    if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.y)) return;
    if (Number.isFinite(s.z) && Math.abs(s.z - p[2]) > reach * 3) return;
    const { a, b } = scarLine({ rot: 0, len: 0, ...s });
    const ux = b[0] - a[0], uy = b[1] - a[1], L2 = ux * ux + uy * uy;
    const t = L2 > 0 ? clamp(((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / L2, 0, 1) : 0;
    const d = Math.hypot(p[0] - (a[0] + ux * t), p[1] - (a[1] + uy * t));
    if (d <= bd) (bd = d), (best = i);
  });
  return best;
}
