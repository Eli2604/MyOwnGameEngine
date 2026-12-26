/**
 * Jewellery as a library (FEAT-368, WP-JEWEL): earrings, ear, nose, brow and lip piercings, and (the user's addition) rings on
 * any finger's segment, necklaces, bracelets and upper-arm bands, as worn 📦 library objects, many models a kind (kit/jewellery/<model id>, baked from these numbers by scripts/bakeHeadJewellery.mjs), each worn at its
 * points on the head (the ICT head's skin, snapped to its nearest vertex for his identity; the sculpted head's fixed places)
 * or the body (BODY_POINTS: the chest, the neck, the limbs' bones, a finger's segment followed by the hand's bones).
 * The kit's single necklace, chain, bracelet, rings and piercings stay by their old ids, each in its kind's list (JEWEL_LEGACY).
 * A figure's looks.jewellery lists them by their model ids (beside the old kinds, ai/agentKit.js KIT_OBJECTS.jewel, kept as
 * they were); his looks' metal over each model's own. Pure (no three.js). Its numbers: src/files/rules/headJewellery.json.
 *
 *   HEAD_JEWELLERY                 the rules
 *   JEWEL_MODELS, JEWEL_KINDS      model id → model; kind → { label, models }
 *   JEWEL_METALS, JEWEL_STONES     the metals ({ key: label }) and stones
 *   JEWEL_POINTS                   point name (lobeL, lobeR, helixL, …) → { label, ict: { at, snap }, sculpt: { at }, out, up }
 *   jewelObjectId(id)              its library object: kit/jewellery/<id>
 *   isHeadJewel(id)                a model of the library?
 *   jewelModelOf(id), jewelName(id) a model or an old kind's object; its name for a picker
 *   BODY_POINTS, pointLabel(p)     the body's points (neck, throat, wristL/R, upperArmL/R, <digit><L|R><1|2>); a point's label
 *   normalizeJewellery(list)       → [entry…] his looks' jewellery kept: the old kinds and the models (an entry 'id' or
 *                                  'id:metal'), one model a kind's point at most (the last wins), or null
 *   jewelEntry(e)                  → { id, metal } of an entry ('id' or 'id:metal'; metal null: his looks' or its own)
 *   withJewel(list, kind, id, point) his list with the kind's model set to id (none: '' or null; point: there only) → a new list (or null)
 *   jewelOfKind(list, kind, point) → the entry he wears of a kind (at a point) (or null)
 *   pickJewel(R, kind)             a crowd's model for personLooks' piercing kind (rules crowd, by weight) → id or null
 *   jewelPieces(id)                → its pieces in its point's frame, whole (defaults filled; a chain as its links)
 *   pointFrame(P, side)            → { at, x, y, z } a point's frame (head-local; side 'ict' | 'sculpt')
 *   snapPoint(H, n, P)             → { i, at } the skin vertex of H (head-local, its first n the skin) nearest a point's
 *                                  ICT place (within three times its snap; else i -1 and its own place)
 */
import HEAD_JEWELLERY from '../files/rules/headJewellery.json' with { type: 'json' };

export { HEAD_JEWELLERY };
export const JEWEL_MODELS = HEAD_JEWELLERY.models;
export const JEWEL_KINDS = HEAD_JEWELLERY.kinds;
export const JEWEL_METALS = HEAD_JEWELLERY.metals;
export const JEWEL_STONES = HEAD_JEWELLERY.stones;
/** The kit's single objects kept by their old ids (ai/agentKit.js KIT_OBJECTS.jewel), each in a kind's list. */
export const JEWEL_LEGACY = HEAD_JEWELLERY.legacy;
/** A model of the library or an old kind's object: { kind, at, name? | label }. */
export const jewelModelOf = (id) => JEWEL_MODELS[id] ?? JEWEL_LEGACY[id] ?? null;
/** Its name for a picker (a model's name, an old kind's label), or the id. */
export const jewelName = (id) => JEWEL_MODELS[id]?.name ?? JEWEL_LEGACY[id]?.label ?? id;
/** The point's label (the head's or the body's). */
export const pointLabel = (p) => JEWEL_POINTS[p]?.label ?? BODY_POINTS[p]?.label ?? p;
const BP = HEAD_JEWELLERY.bodyPoints;
/** The body's points (FEAT-368, the user's addition: fingers, neck, arms): name → { label, body: true } (operator/headJewels.js places them). */
export const BODY_POINTS = (() => {
  const out = { neck: { label: BP.neck.label, body: true }, throat: { label: BP.throat.label, body: true } };
  for (const s of ['L', 'R']) {
    const side = s === 'L' ? 'left' : 'right';
    for (const [k, L] of Object.entries(BP.limbs)) out[k + s] = { label: `${L.label}, ${side}`, body: true };
    for (const d of BP.fingers.digits) for (const g of BP.fingers.segments) out[d + s + g] = { label: `${BP.fingers.labels[d]}, ${side} (${g === 1 ? 'by the knuckle' : 'middle'})`, body: true, digit: d + s, segment: g };
  }
  return out;
})();

const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const flipX = (v) => (v ? [-v[0], v[1], v[2]] : v);

/** The points by name: a mirrored one as <name>L (his left, as written) and <name>R (x negated). */
export const JEWEL_POINTS = (() => {
  const out = {};
  for (const [k, P] of Object.entries(HEAD_JEWELLERY.points)) {
    if (!P.mirror) {
      out[k] = P;
      continue;
    }
    out[k + 'L'] = { ...P, label: `${P.label}, his left` };
    out[k + 'R'] = { ...P, label: `${P.label}, his right`, ict: { ...P.ict, at: flipX(P.ict.at) }, sculpt: { ...P.sculpt, at: flipX(P.sculpt.at) }, out: flipX(P.out), up: flipX(P.up) };
  }
  return out;
})();

/** A model's library object. */
export const jewelObjectId = (id) => `kit/jewellery/${id}`;
/** Is it a model of the jewellery library (not an old kind's object)? */
export const isHeadJewel = (id) => !!JEWEL_MODELS[id];
/** Can a model of a kind go at a point (its own points, or the kind's)? */
const pointOk = (id, p) => !!p && (jewelModelOf(id)?.at.includes(p) || !!JEWEL_KINDS[jewelModelOf(id)?.kind]?.points?.includes(p));

/**
 * An entry of his list ('id', 'id@point', 'id:metal', 'id@point:metal') → { id, point (null: its own points), metal (null:
 * his looks' metal, else the model's own) }.
 */
export function jewelEntry(e) {
  const [idp, metal] = String(e ?? '').split(':');
  const [id, point] = idp.split('@');
  return { id, point: point && pointOk(id, point) ? point : null, metal: JEWEL_METALS[metal] ? metal : null };
}
/** The points an entry is worn at. */
export const entryPoints = (e) => {
  const E = typeof e === 'string' ? jewelEntry(e) : e;
  return E.point ? [E.point] : jewelModelOf(E.id)?.at ?? [];
};
const entryText = (E) => `${E.id}${E.point ? '@' + E.point : ''}${E.metal ? ':' + E.metal : ''}`;
/** (one model a kind's place: a model of the same kind at the same points takes another's place) */
const slotOf = (E) => {
  const M = jewelModelOf(E.id);
  return M ? `${M.kind}@${entryPoints(E).join(',')}` : null;
};
const listOf = (list) => (Array.isArray(list) ? list : typeof list === 'string' ? list.split(/[ ,]+/) : []).map((x) => String(x ?? '').trim()).filter(Boolean);

/**
 * His looks' jewellery kept (an array or 'a, b'): the old kinds as they are (oldKinds: their keys; none given, any word not a
 * model), the models (an entry 'id' or 'id:metal'), one a kind's place (its kind and points: the last given wins). → list or null.
 */
export function normalizeJewellery(list, oldKinds = null) {
  const out = [], slots = new Map();
  for (const raw of listOf(list)) {
    const E = jewelEntry(raw);
    if (JEWEL_MODELS[E.id]) {
      const e = entryText(E);
      const s = slotOf(E);
      if (slots.has(s)) out[slots.get(s)] = e;
      else slots.set(s, out.push(e) - 1);
    } else if (oldKinds ? oldKinds[raw] : /^[a-zA-Z]+$/.test(raw)) {
      if (!out.includes(raw)) out.push(raw);
    }
  }
  return out.length ? out : null;
}
/** The entry he wears of a kind (a model or an old kind's object of it; point: the one there), or null. */
export function jewelOfKind(list, kind, point = null) {
  for (const e of listOf(list)) {
    const E = jewelEntry(e);
    if (jewelModelOf(E.id)?.kind === kind && (!point || entryPoints(E).includes(point))) return e;
  }
  return null;
}
/**
 * His list with a kind's model set (id; '' or null: none) → a new list or null. point: at that point only (a ring on that
 * finger, a bracelet on that wrist: the kind's others kept); none: in place of every one of the kind.
 */
export function withJewel(list, kind, id, point = null) {
  const rest = listOf(list).filter((e) => {
    const E = jewelEntry(e);
    if (jewelModelOf(E.id)?.kind !== kind) return true;
    return point ? !entryPoints(E).includes(point) : false;
  });
  const E = id ? jewelEntry(id) : null;
  if (E && jewelModelOf(E.id)?.kind === kind) {
    if (point && JEWEL_MODELS[E.id] && pointOk(E.id, point) && !JEWEL_MODELS[E.id].at.includes(point)) E.point = point;
    rest.push(entryText(E));
  }
  return normalizeJewellery(rest);
}

/** A crowd's model for one of personLooks' piercing kinds (rules crowd: by weight), drawn by R. → id or null. */
export function pickJewel(R, kind) {
  const W = Object.entries(HEAD_JEWELLERY.crowd[kind] ?? {}).filter(([id, w]) => w > 0 && JEWEL_MODELS[id]);
  const total = W.reduce((a, [, w]) => a + w, 0);
  if (!(total > 0)) return null;
  let t = R() * total;
  for (const [id, w] of W) if ((t -= w) <= 0) return id;
  return W.at(-1)[0];
}

/** Its pieces in its point's frame, whole: each its type's fields with their defaults, part metal or stone; a chain as its links (rings, link: drawn coarse), beads as stones (bead). */
export function jewelPieces(id) {
  const M = JEWEL_MODELS[id];
  if (!M) return [];
  const out = [];
  for (const p of M.pieces) {
    const part = p.type === 'gem' ? 'stone' : 'metal';
    if (p.type === 'chain') {
      const d = p.b.map((v, k) => v - p.a[k]), L = Math.hypot(...d), u = norm(d);
      const n = Math.max(1, Math.round(L / p.link));
      // (each link a small ring along the chain, every other turned a quarter about it)
      const side = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const s0 = norm(cross(u, side)), s1 = cross(u, s0);
      for (let i = 0; i < n; i++) {
        const c = p.a.map((v, k) => v + d[k] * ((i + 0.5) / n));
        out.push({ type: 'ring', part: 'metal', c, axis: i % 2 ? s0 : s1, R: (L / n) * 0.55, r: p.r, arc: 360, spin: 0, stretch: null, link: true });
      }
      continue;
    }
    if (p.type === 'loop' || p.type === 'beads') {
      // (a chain round a circle: its links; beads: stones round it)
      const a = norm(p.axis), side = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const u = norm(cross(a, side)), v = cross(a, u);
      const n = p.type === 'beads' ? p.n : Math.max(8, Math.round((2 * Math.PI * p.R) / p.link));
      for (let i = 0; i < n; i++) {
        const t = (2 * Math.PI * i) / n, c = p.c.map((x, k) => x + p.R * (Math.cos(t) * u[k] + Math.sin(t) * v[k]));
        const tan = u.map((x, k) => -Math.sin(t) * x + Math.cos(t) * v[k]);
        if (p.type === 'beads') out.push({ type: 'gem', part: 'stone', c, r: p.r, stretch: null, bead: true, stone: JEWEL_STONES[p.stone] ? p.stone : Object.keys(JEWEL_STONES)[0] });
        else out.push({ type: 'ring', part: 'metal', c, axis: norm(i % 2 ? a : cross(tan, a)), R: ((2 * Math.PI * p.R) / n) * 0.55, r: p.r, arc: 360, spin: 0, stretch: null, link: true });
      }
      continue;
    }
    out.push({ ...p, part, ...(p.type === 'ring' ? { axis: norm(p.axis), arc: p.arc ?? 360, spin: p.spin ?? 0 } : {}), ...(p.type === 'disc' ? { axis: norm(p.axis) } : {}), stretch: p.stretch ?? null, stone: p.type === 'gem' ? (JEWEL_STONES[p.stone] ? p.stone : Object.keys(JEWEL_STONES)[0]) : undefined });
  }
  return out;
}
/** The pieces' reach from the point (m): the farthest any comes (a test's and a picker's size). */
export function jewelReach(id) {
  let r = 0;
  for (const p of jewelPieces(id)) {
    const c = p.c ?? p.a;
    const ext = p.type === 'ring' ? p.R + p.r * Math.max(1, ...(p.stretch ?? [1])) : p.type === 'bar' ? p.r : p.type === 'disc' ? Math.max(p.r, p.h) : p.r * Math.max(1, ...(p.stretch ?? [1]));
    r = Math.max(r, Math.hypot(...c) + ext, p.b ? Math.hypot(...p.b) + p.r : 0);
  }
  return r;
}

/** A point's frame (head-local): at (side 'ict' its skin place, 'sculpt' the sculpted head's), z its out, y its up made square to it, x = y × z. */
export function pointFrame(P, side = 'ict', at = null) {
  const z = norm(P.out);
  const u = P.up, y = norm(u.map((v, k) => v - dot(u, z) * z[k]));
  const x = cross(y, z);
  return { at: at ?? (side === 'sculpt' ? P.sculpt.at : P.ict.at), x, y, z };
}

/**
 * A point snapped to his ICT head's skin at rest (H head-local; its first n vertices the skin): the vertex nearest its place,
 * within three times its snap. → { i (-1: none), at, d (how far it moved) }.
 */
export function snapPoint(H, n, P) {
  const q = P.ict.at, lim = (P.ict.snap ?? 0.005) * 3;
  let best = -1, bd = lim * lim;
  for (let i = 0; i < n; i++) {
    const dx = H[i * 3] - q[0];
    if (dx > lim || dx < -lim) continue;
    const dy = H[i * 3 + 1] - q[1], dz = H[i * 3 + 2] - q[2], d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bd) (bd = d2), (best = i);
  }
  if (best < 0) return { i: -1, at: q.slice(), d: 0 };
  return { i: best, at: [H[best * 3], H[best * 3 + 1], H[best * 3 + 2]], d: Math.sqrt(bd) };
}
