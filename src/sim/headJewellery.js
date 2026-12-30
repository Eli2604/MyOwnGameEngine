/**
 * Jewellery as a library (FEAT-368, WP-JEWEL): earrings, ear, nose, brow and lip piercings, and (the user's addition) rings on
 * any finger's segment, necklaces, bracelets and upper-arm bands, as worn 📦 library objects, many models a kind (kit/jewellery/<model id>, baked from these numbers by scripts/bakeHeadJewellery.mjs), each worn at its
 * points on the head (the ICT head's skin, snapped to its nearest vertex for his identity; the sculpted head's fixed places)
 * or the body (BODY_POINTS: the chest, the neck, the limbs' bones, a finger's segment followed by the hand's bones), or
 * (FEAT-459, WP-HAIRACC) in the hair: a tiara, a diadem, a hairband, clips and pins, a hair tie (sim/hairAccessories.js).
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
 *                                  (the hair's too, FEAT-459: crown, tie, clipSideL/R, clipBack, pinTempleL/R)
 *   normalizeJewellery(list)       → [entry…] his looks' jewellery kept: the old kinds and the models (an entry 'id' or
 *                                  'id:metal'), one model a kind's point at most (the last wins), or null. Rings: one an
 *                                  entry a finger ('ring-band@indexL1', 'ring-signet@middleL1', …): a different model on
 *                                  each finger, several on a hand (FEAT-368, WP-JEWEL3)
 *   jewelEntry(e)                  → { id, point, metal, layer? } of an entry ('id', 'id@point', 'id:metal', each with
 *                                  '~over' | '~under' after it; metal null: his looks' or its own; layer only when given
 *                                  for a kind that has one)
 *   withJewel(list, kind, id, point) his list with the kind's model set to id (none: '' or null; point: there only) → a new list (or null)
 *   JEWEL_LAYERS                   the layers' rules (FEAT-368, WP-JEWEL3: worn over the clothes or under them)
 *   hasLayer(kind), jewelLayer(e)  whether a kind is worn over or under the clothes; an entry's layer ('over' | 'under',
 *                                  its own or its kind's default; null: a kind without one)
 *   withJewelLayer(list, kind, point, layer) his list with the kind's piece (at a point) worn over or under ('' or null:
 *                                  its kind's way) → a new list (or null)
 *   jewelProfile(sets, F, axis, bins) → { r (the piece's radius round its axis a bearing; 0: none there), lo, hi (its span
 *                                  along the axis there) } from its vertices in bind space (sets: flat arrays) in its frame F
 *   liftOver(F, axis, prof, cloth, lift, move) → { s (how much it is widened about its axis), d (moved along its frame's
 *                                  first axis across, at most move.across), h (along its axis, at most move.along), far (the
 *                                  cloth beyond lift.max: hidden), n (cloth vertices in its way) }: an over piece laid on his
 *                                  garments' outer surface
 *   jewelOfKind(list, kind, point) → the entry he wears of a kind (at a point) (or null)
 *   pickJewel(R, kind)             a crowd's model for personLooks' piercing kind (rules crowd, by weight) → id or null
 *   jewelPieces(id)                → its pieces in its point's frame, whole (defaults filled; a chain as its links)
 *   pointFrame(P, side)            → { at, x, y, z } a point's frame (head-local; side 'ict' | 'sculpt')
 *   snapPoint(H, n, P)             → { i, at } the skin vertex of H (head-local, its first n the skin) nearest a point's
 *                                  ICT place (within three times its snap; else i -1 and its own place)
 */
import HEAD_JEWELLERY from '../files/rules/headJewellery.json' with { type: 'json' };
import HAIR_ACC_RULES from '../files/rules/hairAccessories.json' with { type: 'json' };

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
/** The point's label (the head's, the body's, or the hair's: FEAT-459, sim/hairAccessories.js HAIR_POINTS). */
export const pointLabel = (p) => JEWEL_POINTS[p]?.label ?? BODY_POINTS[p]?.label ?? hairPointLabel(p) ?? p;
/** (a hair point's label: its rules' points (a mirrored one by its side), crown and tie) */
function hairPointLabel(p) {
  const R = HAIR_ACC_RULES.points, base = /[LR]$/.test(p) ? p.slice(0, -1) : null;
  if (R[p]?.label) return R[p].label;
  if (base && R[base]?.mirror) return `${R[base].label}, his ${p.endsWith('L') ? 'left' : 'right'}`;
  return HAIR_ACC_RULES.labels?.[p] ?? null;
}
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

/**
 * The layers (FEAT-368, WP-JEWEL3; the user's answer 341: "a necklace is mostly worn over it"): a piece of a kind with a
 * layer is worn over his clothes (laid on their outer surface, never hidden by them) or under them (tucked: hidden where
 * they cover it). An entry's '~over' or '~under', else its kind's default (rules layers.kinds: necklaces over; a bracelet
 * and an arm band under, so shown past a short or rolled sleeve). Rings and the head's pieces have none.
 */
export const JEWEL_LAYERS = HEAD_JEWELLERY.layers;
const LAYERS = new Set(['over', 'under']);
/** Whether a kind is worn over or under the clothes (a necklace, a bracelet, an arm band). */
export const hasLayer = (kind) => !!JEWEL_LAYERS?.kinds?.[kind];
/** An entry split from its layer: [the rest, 'over' | 'under' | null]. */
function splitLayer(e) {
  const s = String(e ?? '');
  const i = s.lastIndexOf('~');
  if (i < 0) return [s, null];
  const L = s.slice(i + 1);
  return [s.slice(0, i), LAYERS.has(L) ? L : null];
}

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
  const [rest, layer] = splitLayer(e);
  const [idp, metal] = rest.split(':');
  const [id, point] = idp.split('@');
  const E = { id, point: point && pointOk(id, point) ? point : null, metal: JEWEL_METALS[metal] ? metal : null };
  // (its layer only where given, for a kind that has one: an old save's entry reads as it did)
  if (layer && hasLayer(jewelModelOf(id)?.kind)) E.layer = layer;
  return E;
}
/** An entry's layer: 'over' | 'under' (its own, else its kind's default), or null (a ring, a head's piece). */
export function jewelLayer(e) {
  const E = typeof e === 'string' ? jewelEntry(e) : e;
  const kind = jewelModelOf(E?.id)?.kind;
  if (!hasLayer(kind)) return null;
  return E.layer ?? JEWEL_LAYERS.kinds[kind];
}
/** The points an entry is worn at. */
export const entryPoints = (e) => {
  const E = typeof e === 'string' ? jewelEntry(e) : e;
  return E.point ? [E.point] : jewelModelOf(E.id)?.at ?? [];
};
const entryText = (E) => `${E.id}${E.point ? '@' + E.point : ''}${E.metal ? ':' + E.metal : ''}${E.layer ? '~' + E.layer : ''}`;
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
    } else {
      // (an old kind's object, its layer kept (WP-JEWEL3): once, the last given wins)
      const [base, layer] = splitLayer(raw);
      if (!(oldKinds ? oldKinds[base] : /^[a-zA-Z]+$/.test(base))) continue;
      const e = base + (layer && hasLayer(JEWEL_LEGACY[base]?.kind) ? '~' + layer : '');
      const k = out.findIndex((x) => splitLayer(x)[0] === base);
      if (k >= 0) out[k] = e;
      else out.push(e);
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
  let was = null;
  const rest = listOf(list).filter((e) => {
    const E = jewelEntry(e);
    if (jewelModelOf(E.id)?.kind !== kind) return true;
    const keep = point ? !entryPoints(E).includes(point) : false;
    if (!keep) was ??= E.layer ?? null;
    return keep;
  });
  const E = id ? jewelEntry(id) : null;
  if (E && jewelModelOf(E.id)?.kind === kind) {
    if (point && JEWEL_MODELS[E.id] && pointOk(E.id, point) && !JEWEL_MODELS[E.id].at.includes(point)) E.point = point;
    // (another model in its place worn the way the one before was: a tucked pendant swapped stays tucked)
    if (!E.layer && was) E.layer = was;
    rest.push(JEWEL_MODELS[E.id] ? entryText(E) : E.id + (E.layer ? '~' + E.layer : ''));
  }
  return normalizeJewellery(rest);
}
/**
 * His list with the kind's piece (at a point: that one; none: every one of the kind) worn over or under his clothes
 * (layer 'over' | 'under'; '' or null: its kind's way) → a new list or null (FEAT-368, WP-JEWEL3).
 */
export function withJewelLayer(list, kind, point, layer) {
  if (!hasLayer(kind)) return normalizeJewellery(list);
  const L = LAYERS.has(layer) ? layer : null;
  const out = listOf(list).map((e) => {
    const E = jewelEntry(e);
    if (jewelModelOf(E.id)?.kind !== kind || (point && !entryPoints(E).includes(point))) return e;
    if (L) E.layer = L;
    else delete E.layer;
    return JEWEL_MODELS[E.id] ? entryText(E) : E.id + (E.layer ? '~' + E.layer : '');
  });
  return normalizeJewellery(out);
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
    // (FEAT-459: a piece's own part over its type's: a hairband's plastic ring, a scrunchie's velvet)
    const part = p.part === 'stone' || p.part === 'metal' ? p.part : p.type === 'gem' ? 'stone' : 'metal';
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
    out.push({ ...p, part, ...(p.type === 'ring' ? { axis: norm(p.axis), arc: p.arc ?? 360, spin: p.spin ?? 0 } : {}), ...(p.type === 'disc' ? { axis: norm(p.axis) } : {}), stretch: p.stretch ?? null, stone: part === 'stone' ? (JEWEL_STONES[p.stone] ? p.stone : Object.keys(JEWEL_STONES)[0]) : undefined });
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

/* ---------- worn over the clothes (FEAT-368, WP-JEWEL3) ---------- */
/** (the two axes across a piece's axis, the bearing measured from the first toward the second) */
const ACROSS = { x: ['y', 'z'], y: ['z', 'x'], z: ['x', 'y'] };
const local = (p, F) => {
  const d = [p[0] - F.at[0], p[1] - F.at[1], p[2] - F.at[2]];
  return { x: dot(d, F.x), y: dot(d, F.y), z: dot(d, F.z) };
};
const binAt = (qu, qv, bins) => {
  const b = Math.floor(((Math.atan2(qv, qu) + Math.PI) / (2 * Math.PI)) * bins);
  return ((b % bins) + bins) % bins;
};
/**
 * A piece's shape round its axis (its frame F in bind space, axis 'x' | 'y' | 'z' the one it goes round): from its vertices
 * (sets: flat [x, y, z, …] arrays in bind space), at each of bins bearings its farthest radius (r; 0: none of it there) and
 * its span along the axis there (lo, hi). → { r, lo, hi }
 */
export function jewelProfile(sets, F, axis, bins = JEWEL_LAYERS.lift.bins) {
  const r = new Float32Array(bins), lo = new Float32Array(bins).fill(Infinity), hi = new Float32Array(bins).fill(-Infinity), [u, v] = ACROSS[axis];
  for (const P of sets) {
    for (let i = 0; i + 2 < P.length; i += 3) {
      const q = local([P[i], P[i + 1], P[i + 2]], F);
      const b = binAt(q[u], q[v], bins);
      r[b] = Math.max(r[b], Math.hypot(q[u], q[v]));
      lo[b] = Math.min(lo[b], q[axis]);
      hi[b] = Math.max(hi[b], q[axis]);
    }
  }
  return { r, lo, hi };
}
/**
 * An over piece laid on his garments (FEAT-368, WP-JEWEL3): their cloth near it (cloth: [{ pos (flat, bind space, the
 * drape's mid-surface), half (m: half its cloth's thickness) }]) sampled round its axis: at each bearing where the piece is,
 * the cloth within lift.band of the piece's own span along the axis there (where the cloth's surface crosses it: a shoulder
 * sloping away below a necklace is not in its way) and no farther than lift.reach out from it must lie inside it by its
 * outer face and lift.clear. The piece widened about its axis by s and, up to move.across m, moved along its frame's first
 * axis across (the neck's forward: a necklace lies on the chest in front and the collar behind) and up to move.along m
 * along its axis (the neck's up: lifted onto the cloth over the shoulders rather than spread out), in steps of lift.step:
 * the least move (s's spread at the piece's mean radius, and the two moves) taken. → { s (≥ 1), d (m across), h (m along),
 * far (more than lift.max needed: the cloth over it, hidden), n (the cloth's vertices in its way) }.
 */
export function liftOver(F, axis, prof, cloth, lift = JEWEL_LAYERS.lift, move = null) {
  const bins = prof.r.length, [u, v] = ACROSS[axis];
  const across = move?.across ?? 0, along = move?.along ?? 0;
  let rMax = 0, rSum = 0, rN = 0;
  for (const r of prof.r) if (r > 0) (rMax = Math.max(rMax, r)), (rSum += r), rN++;
  const none = { s: 1, d: 0, h: 0, far: false, n: 0 };
  if (!(rMax > 0)) return none;
  // (the cloth that may be in its way, in the piece's frame: across its two axes and along it, its outer face out)
  const U = [], V = [], A = [], O = [];
  let aLo = Infinity, aHi = -Infinity;
  for (let b = 0; b < bins; b++) if (prof.r[b] > 0) (aLo = Math.min(aLo, prof.lo[b])), (aHi = Math.max(aHi, prof.hi[b]));
  for (const C of cloth ?? []) {
    const P = C.pos, out = (C.half ?? 0) + lift.clear;
    if (!P) continue;
    for (let i = 0; i + 2 < P.length; i += 3) {
      const q = local([P[i], P[i + 1], P[i + 2]], F);
      if (q[axis] < aLo - lift.band || q[axis] > aHi + lift.band + along) continue;
      if (Math.hypot(q[u], q[v]) > rMax + lift.reach + across) continue;
      U.push(q[u]), V.push(q[v]), A.push(q[axis]), O.push(out);
    }
  }
  if (!U.length) return none;
  const widen = (d, h) => {
    let s = 1, n = 0;
    for (let k = 0; k < U.length; k++) {
      const qu = U[k] - d, qv = V[k], qa = A[k] - h;
      const b = binAt(qu, qv, bins), rp = prof.r[b];
      if (!(rp > 0) || qa < prof.lo[b] - lift.band || qa > prof.hi[b] + lift.band) continue;
      const rc = Math.hypot(qu, qv);
      if (rc > rp + lift.reach) continue;
      const need = (rc + O[k]) / rp;
      if (need > 1) n++;
      if (need > s) s = need;
    }
    return { s, n };
  };
  const rMean = rSum / rN, cost = (W, d, h) => (Math.min(W.s, lift.max) - 1) * rMean + Math.abs(d) + Math.abs(h) + (W.s > lift.max ? 1 : 0);
  let best = { ...widen(0, 0), d: 0, h: 0 };
  let bestCost = cost(best, 0, 0);
  const step = lift.step > 0 ? lift.step : 0.002;
  const ds = [0];
  for (let m = step; m <= across + 1e-9; m += step) ds.push(m, -m);
  for (let h = 0; h <= along + 1e-9; h += step) {
    for (const d of ds) {
      if (!d && !h) continue;
      const W = widen(d, h), c = cost(W, d, h);
      if (c < bestCost - 1e-9) (best = { ...W, d, h }), (bestCost = c);
    }
  }
  return { s: Math.min(best.s, lift.max), d: best.d, h: best.h, far: best.s > lift.max, n: best.n };
}
