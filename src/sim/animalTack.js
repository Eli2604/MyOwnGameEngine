import TACK_RULES from '../files/rules/animalTack.json' with { type: 'json' };
import TACK_FIT from '../files/rules/animalTackFit.json' with { type: 'json' };
import { BREEDS } from '../files/creatures.js';
import { ANIMAL_TACK, ANIMAL_CLOTH, ANIMAL_BAGS, ANIMAL_LEADS, KIT_OBJECTS, normalizeGear } from '../ai/agentKit.js';
import { makeLine, setPin, unpin, addNet, removeNet } from './lines.js';
import { SCULPTS, sculptKeyOf } from '../ai/archetypes.js';
import { sideOf } from '../ai/sides.js';
import { heelSpot } from './companions.js';

/**
 * Tack on animals (FEAT-461, WP-TACK; the user: "animals: can have a leash on their neck, saddle on the back, … e.g. dog,
 * horse"). Animals wear their kit by the people's tools: an agent's kit.gear (ai/agentKit.js normalizeGear: tack, lead,
 * cloth, bags), each item a 📦 library object (public/library/tables/kit.json kitObjects.tack, animalCloth, animalBags:
 * kit/tack/*) fitted to the creature's body (src/files/rules/animalTack.json; drawn by render/animalTack.js). Pure logic
 * here, no three.js:
 *
 *   TACK                       the rules (src/files/rules/animalTack.json)
 *   tackKind(e)                'dog' (a dog of world.dogs: e.breed), 'horse' (an animal of the rules' species), or null
 *   tackOffer(kind)            what that kind may wear: [{ key, table ('tack' | 'cloth' | 'bags'), label, object }]
 *   tackGear(e)                its gear (e.gear, normalized); a horse of an old scene with no tack of its own: the rules'
 *                              old (saddled, e.tack true or 'saddle': a saddle, a bridle, reins; a knight's barded horse,
 *                              e.tack 'barding': the same and the barding, FEAT-465)
 *   tackWorn(e)                what it wears that is drawn: [{ key, table, object, far, heraldic }] (a lead without its
 *                              collar or harness, reins without a bridle, left off; only the kind's own)
 *   tackHeraldry(e)            a heraldic cloth's colours and device (FEAT-465: the barding's, the caparison's):
 *                              { field, charge, device, key } from its gear, else its rider's, its side's, the default
 *   tackParam(s) / tackKitParam(gear)  a placed dog's or animal's `kit` text ('collar, leash' …) to gear and back
 *   rides(e)                   a saddle on: it can be ridden (ai/riding.js reads e.tack, set from it)
 *   anchorOf(e, name)          an anchor's world place: the renderer's posed one (e.tackPose, render/animalTack.js), else
 *                              its rest place on the creature (the rules' anchors[kind][name].rest × its scale, turned
 *                              by its yaw)
 *   leadMode(e)                where its lead or reins go now: 'hand' (a dog's handler; a horse led on foot by its
 *                              handler, WP-TACKREINS), 'rider' (a horse ridden), 'post', 'loose' (a dog's lead
 *                              trailing), 'rest' (a horse's reins on its neck: no line), or null (none worn)
 *   handOf(m, side, now)       where a man holds a line: his posed hand (m.handPose, put on him by his renderer at the
 *                              close rung: render/animalTack.js publishHands) while fresh, else the rules' estimate
 *   reinHand(e, side, now)     where a ridden horse's rein is held: its rider's posed hand, else the fixed point above
 *                              the withers (anchors.horse.hands) half the rules' handGap to that side
 *   ledOffset(a)               a horse led by its reins: its place at its handler's shoulder ({ lat, back }), or null
 *   seekHandler(w, d)          a placed dog with its lead and no handler: the nearest man of its side takes it (at
 *                              heel), else its lead tied to the nearest post, else trailing (the rules' seek)
 *   fitPoint(kind, p)          WP-TACK3: a point of the horse's bind pose on a kind fitted like it (cattle, goats: the
 *                              rules' kinds.<kind>.like) by their own body measures (src/files/rules/animalTackFit.json,
 *                              scripts/measureTackFit.mjs: the spine's chain and the hide's cross-sections along it):
 *                              the same link, the same way along it and round it, the same height over its own hide
 *   kindAnchors(kind)          its anchors (a fitted kind's: its like's, fitted to it)
 *   breedFit(breed)            a dog's neck and chest × the shepherd's (the rules' breeds, else by its build: every breed)
 *   drapeOf(e)                 WP-TACK3: its body's proxy for its lines to drape over (the rules' drape: a few capsules,
 *                              its renderer's posed ones e.tackDrape where fresh, else at rest), [{ a, b, r }] in the world
 *   tackOn(e, key)             it wears that item of its kind's (its needs met), drawn or not (a beast's lead: a line only)
 *   stepAnimalTack(sim, dt)    each step (sim/simulation.js, after the animals): the leads and reins as lines of the one
 *                              line simulation (sim/lines.js makeLine, in world.lines: drawn by render/ropes.js), pinned
 *                              to the ring or the bit's rings, to a hand (a dog's lead; a led horse's reins, their
 *                              middle), each rein to the rider's hand on its side, or the post; made within the
 *                              rules' lines.sim.within m of the eye, dropped past lines.sim.drop; a dog run off past its
 *                              lead's letGo slips its handler's hand (trailing, clipped on again at heel); one tied to a
 *                              post kept within reach of it. e.tackLine: the mode its line is drawn in (null: none, the
 *                              renderer draws the lead hanging or the reins resting on the neck).
 *
 * The anchors' rest places hold where the renderer has not posed the creature (a test, a dog out of view); a dog's scale is
 * its breed's withers over the figure's (e.tackS, set where it is made: library/models/dog.json, sim/companions.js) × its size.
 */
export const TACK = TACK_RULES;
const TABLES = { tack: () => ANIMAL_TACK, cloth: () => ANIMAL_CLOTH, bags: () => ANIMAL_BAGS };
const OBJ = { tack: () => KIT_OBJECTS.tack ?? {}, cloth: () => KIT_OBJECTS.animalCloth ?? {}, bags: () => KIT_OBJECTS.animalBags ?? {} };

/** The kind of tack a creature wears: 'dog' (it has a breed: world.dogs), 'horse' (its species the rules'), or null. */
export function tackKind(e) {
  if (!e || typeof e !== 'object') return null;
  if (typeof e.breed === 'string' && !e.species) return 'dog';
  for (const [k, K] of Object.entries(TACK.kinds)) if (k !== '_' && Array.isArray(K.species) && K.species.includes(e.species)) return k;
  return null;
}

/** An item's kinds: the tack table's, else its object's (the cloth's and bags'). */
const kindsOf = (table, key) => (table === 'tack' ? ANIMAL_TACK[key]?.kinds : OBJ[table]()[key]?.kinds) ?? [];

/** An item's object on a kind: its kind's own (the rules' kinds.<kind>.objects: a beast's collar; null none), else the kit's. */
const objectOn = (kind, table, key) => {
  const own = TACK.kinds[kind]?.objects;
  return own && key in own ? own[key] : OBJ[table]()[key]?.object ?? null;
};
/** What a kind of creature may wear: its tack, and its cloth and bags that are library objects for it. */
export function tackOffer(kind) {
  if (!kind) return [];
  const out = [];
  for (const table of ['tack', 'cloth', 'bags'])
    for (const [key, T] of Object.entries(TABLES[table]()))
      if (key !== 'none' && kindsOf(table, key).includes(kind)) out.push({ key, table, label: T.label ?? key, object: objectOn(kind, table, key) });
  return out;
}

/** A horse of an old scene's tack (no gear of its own): 'saddle' (tack true or 'saddle'), 'barding' (a knight's), or null. */
const oldTack = (e) => (e?.tack === true || e?.tack === 'saddle' ? 'saddle' : e?.tack === 'barding' ? 'barding' : null);
/** Its gear (normalized), an old scene's horse's default (the rules' old) where it has none of its own. */
export function tackGear(e) {
  const g = normalizeGear(e?.gear) ?? {};
  const old = oldTack(e);
  if (!old || tackKind(e) !== 'horse') return g;
  const O = TACK.old[old];
  if (!g.tack && O?.tack) g.tack = O.tack.slice();
  if (!g.cloth && O?.cloth) g.cloth = O.cloth;
  return g;
}

/** What it wears of its kind's, its needs met, drawn or not: [{ key, table, object (null: not drawn, a beast's lead) }]. */
function tackOnList(e) {
  const kind = tackKind(e);
  if (!kind) return [];
  const g = tackGear(e);
  const on = new Set(g.tack ?? []);
  if (g.cloth) on.add(g.cloth);
  if (g.bags) on.add(g.bags);
  const out = [];
  for (const o of tackOffer(kind)) {
    if (!on.has(o.key)) continue;
    const needs = o.table === 'tack' ? ANIMAL_TACK[o.key]?.needs : null;
    if (needs?.length && !needs.some((n) => on.has(n))) continue;
    out.push(o);
  }
  return out;
}
/** It wears that item (its needs met; drawn or not: a beast's lead is a line only, WP-TACK3). */
export const tackOn = (e, key) => tackOnList(e).some((o) => o.key === key);

/** What it wears that is drawn: [{ key, table, object, far }]; a lead with nothing to clip to, reins with no bridle, left off. */
export function tackWorn(e) {
  return tackOnList(e)
    .filter((o) => o.object)
    .map((o) => ({ key: o.key, table: o.table, object: o.object, far: TACK.lod.far[o.key] ?? null, heraldic: !!OBJ[o.table]()[o.key]?.heraldic }));
}

const HEX = /^#[0-9a-f]{6}$/i;
const hexOf = (c) => (typeof c === 'string' && HEX.test(c) ? c.toLowerCase() : Array.isArray(c) && c.length === 3 && c.every(Number.isFinite) ? '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('') : null);
const deviceOf = (d) => (TACK.heraldry.devices.includes(d) ? d : null);
/**
 * A heraldic cloth's colours and device (FEAT-465; the rules' heraldry): each field from the first that has it, its own
 * gear's (clothColour the field, clothColour2 the charge, clothDevice), its rider's (his kit's overColour the field, his
 * sculpt's tabard or surcoat: its col, col2, print), its side's (a knight's unit, e.cav.side, else its rider's), the
 * default. → { field, charge, device, key } (key: the three, for a cache).
 */
export function tackHeraldry(e) {
  const H = TACK.heraldry;
  const g = tackGear(e);
  const r = e?.rider ?? e?.riders?.find((m) => m && !m.dead) ?? null;
  const over = r ? (SCULPTS[sculptKeyOf(r)]?.outfit ?? []).find((q) => q?.t === 'tabard' || q?.t === 'surcoat') ?? null : null;
  const side = H.sides[e?.cav?.side ?? r?.side] ?? null;
  const pick = (...v) => v.find((x) => x != null) ?? null;
  const field = pick(hexOf(g.clothColour), hexOf(r?.kit?.gear?.overColour ?? r?.gear?.overColour), hexOf(over?.col), side?.field, H.default.field);
  const charge = pick(hexOf(g.clothColour2), hexOf(over?.col2), side?.charge, H.default.charge);
  const device = pick(deviceOf(g.clothDevice), deviceOf(over?.print), side?.device, H.default.device);
  return { field, charge, device, key: `${field}|${charge}|${device}` };
}

/** A saddle on: it can be ridden. */
export const rides = (e) => tackWorn(e).some((t) => t.table === 'tack' && ANIMAL_TACK[t.key]?.rides);

/**
 * A placed dog's or animal's `kit` text ('collar, leash', 'saddle bridle reins saddlebags') and its `lead` as gear
 * (normalized: unknown words dropped; a cloth's or bags' key to its own field), or null.
 */
export function tackParam(kit, lead = 'auto') {
  const words = String(kit ?? '').toLowerCase().split(/[\s,;+]+/).filter(Boolean);
  const g = { tack: words.filter((w) => ANIMAL_TACK[w]) };
  const cloth = words.find((w) => w !== 'none' && ANIMAL_CLOTH[w]);
  const bags = words.find((w) => w !== 'none' && ANIMAL_BAGS[w]);
  if (cloth) g.cloth = cloth;
  if (bags) g.bags = bags;
  if (lead && ANIMAL_LEADS[lead]) g.lead = lead;
  return normalizeGear(g);
}
/** Gear's tack, cloth and bags as a placed creature's `kit` text. */
export const tackKitParam = (g) => [...(g?.tack ?? []), ...(g?.cloth ? [g.cloth] : []), ...(g?.bags ? [g.bags] : [])].join(', ');

/* ─────────────── a kind fitted like another by its own body measures (WP-TACK3) ─────────────── */
const FIT_OF = new Map();
/** A species' measures, its links ready: [{ a, d (along, unit), len, up, side, R (stations × angles) }], or null. */
function fitOf(sp) {
  if (FIT_OF.has(sp)) return FIT_OF.get(sp);
  const M = TACK_FIT.species?.[sp];
  let out = null;
  if (M?.chain?.length > 1) {
    out = [];
    for (let l = 0; l + 1 < M.chain.length; l++) {
      const a = M.chain[l], b = M.chain[l + 1];
      const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...v) || 1e-6;
      const d = v.map((x) => x / len);
      // (its up: the world's up across it, else its forward; its side toward +x: as scripts/measureTackFit.mjs)
      let up = [-d[0] * d[1], 1 - d[1] * d[1], -d[2] * d[1]];
      if (Math.hypot(...up) < 1e-3) up = [-d[0] * d[2], -d[1] * d[2], 1 - d[2] * d[2]];
      const ul = Math.hypot(...up);
      up = up.map((x) => x / ul);
      let side = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]];
      if (side[0] < 0) side = side.map((x) => -x);
      out.push({ a, d, len, up, side, R: M.R[l] });
    }
  }
  FIT_OF.set(sp, out);
  return out;
}
/** A link's hide distance at t (0..1 along it) and angle th (rad, from its up toward its left): its stations and angles blended. */
function hideAt(L, t, th) {
  const R = L.R, ns = R.length, na = R[0].length;
  const s = Math.min(ns - 1, Math.max(0, t * (ns - 1))), s0 = Math.min(ns - 2, Math.floor(s)), fs = s - s0;
  const u = (((th / (2 * Math.PI)) * na) % na + na) % na, a0 = Math.floor(u) % na, a1 = (a0 + 1) % na, fa = u - Math.floor(u);
  const row = (k) => R[k][a0] * (1 - fa) + R[k][a1] * fa;
  return row(s0) * (1 - fs) + row(s0 + 1) * fs;
}
/** The species a fitted kind is measured as (its first), and the one it is fitted from, or null (not fitted). */
function fitPair(kind) {
  const K = TACK.kinds[kind];
  if (!K?.like) return null;
  const H = fitOf(K.like === TACK.fit.from ? TACK.fit.from : K.like), S = fitOf(K.species?.[0]);
  return H && S && H.length === S.length ? { H, S } : null;
}
/**
 * A point of its like's bind pose (the horse's) on a fitted kind by its own measures (see the top) → [x, y, z], and the
 * hides' ratio there in out.k (its like's own kind, or a kind not fitted: the point as it is, k 1).
 */
export function fitPoint(kind, p, out = null) {
  const F = fitPair(kind);
  if (out) out.k = 1;
  if (!F) return [p[0], p[1], p[2]];
  const { H, S } = F;
  // (the nearest link of its like's chain; its first and last run on past their ends)
  let best = 0, bd = Infinity, bt = 0;
  for (let l = 0; l < H.length; l++) {
    const L = H[l];
    const q = [p[0] - L.a[0], p[1] - L.a[1], p[2] - L.a[2]];
    const t = (q[0] * L.d[0] + q[1] * L.d[1] + q[2] * L.d[2]) / L.len;
    const tc = Math.min(1, Math.max(0, t));
    const dd = Math.hypot(q[0] - L.d[0] * tc * L.len, q[1] - L.d[1] * tc * L.len, q[2] - L.d[2] * tc * L.len);
    if (dd < bd - 1e-9) (bd = dd), (best = l), (bt = t);
  }
  const L = H[best], L2 = S[best];
  const tc = Math.min(1, Math.max(0, bt));
  // (past the link's end: along it, in m, × the links' lengths' ratio)
  const along = (bt - tc) * L.len;
  const c = [L.a[0] + L.d[0] * tc * L.len, L.a[1] + L.d[1] * tc * L.len, L.a[2] + L.d[2] * tc * L.len];
  const rv = [p[0] - c[0] - L.d[0] * along, p[1] - c[1] - L.d[1] * along, p[2] - c[2] - L.d[2] * along];
  const r = Math.hypot(rv[0], rv[1], rv[2]);
  const cu = rv[0] * L.up[0] + rv[1] * L.up[1] + rv[2] * L.up[2], cs = rv[0] * L.side[0] + rv[1] * L.side[1] + rv[2] * L.side[2];
  const th = r > 1e-9 ? Math.atan2(cs, cu) : 0;
  const Rh = Math.max(1e-4, hideAt(L, tc, th)), Rs = Math.max(1e-4, hideAt(L2, tc, th));
  const k = Rs / Rh, o = r - Rh, keep = TACK.fit.keep;
  // (over the hide: its first keep m kept (a strap's gap and thickness), the rest × the ratio; under it: × the ratio)
  const r2 = o >= 0 ? Rs + Math.min(o, keep) + Math.max(0, o - keep) * k : r * k;
  const a2 = along * (L2.len / L.len);
  const ct = Math.cos(th), st = Math.sin(th);
  if (out) out.k = k;
  return [0, 1, 2].map((i) => L2.a[i] + L2.d[i] * (tc * L2.len + a2) + r2 * (ct * L2.up[i] + st * L2.side[i]));
}

const ANCHORS = new Map();
/** A kind's anchors ({ name: { bone, at, rest } }): the rules', else its like's fitted to it (a bind-frame kind: rest at its at). */
export function kindAnchors(kind) {
  if (ANCHORS.has(kind)) return ANCHORS.get(kind);
  const like = TACK.kinds[kind]?.like;
  let A = TACK.anchors[kind] ?? null;
  if (!A && like && TACK.anchors[like]) {
    A = {};
    for (const [name, a] of Object.entries(TACK.anchors[like])) {
      if (name === '_' || !a?.at) continue;
      const at = fitPoint(kind, a.at);
      A[name] = { bone: a.bone, at, rest: at };
    }
  }
  ANCHORS.set(kind, A);
  return A;
}

const DRAPES = new Map();
/** A kind's body proxy (the rules' drape: [{ a: { bone, at, rest }, b, r }]), a fitted kind's its like's fitted to it, or []. */
export function kindDrape(kind) {
  if (DRAPES.has(kind)) return DRAPES.get(kind);
  const like = TACK.kinds[kind]?.like;
  let D = TACK.drape[kind] ?? null;
  if (!D && like && TACK.drape[like]) {
    const end = (q, o) => {
      const at = fitPoint(kind, q.at, o);
      return { bone: q.bone, at, rest: at };
    };
    D = TACK.drape[like].map((c) => {
      const oa = {}, ob = {};
      const a = end(c.a, oa), b = end(c.b, ob);
      return { a, b, r: c.r * Math.min(oa.k, ob.k) };
    });
  }
  D = (D ?? []).map((c) => ({ a: { ...c.a, rest: c.a.rest ?? c.a.at }, b: { ...c.b, rest: c.b.rest ?? c.b.at }, r: c.r }));
  DRAPES.set(kind, D);
  return D;
}

/**
 * A dog's neck and chest × the shepherd's ({ neck, chest }): the rules' breeds, else by its build (its kg over its withers
 * cubed, over the shepherd's, to the power build.k, within build.min..max: WP-TACK3, every breed fitted).
 */
export function breedFit(breed) {
  const K = TACK.kinds.dog;
  if (K.breeds[breed]) return K.breeds[breed];
  const B = K.build, b = BREEDS[breed], o = BREEDS[B.from];
  if (!b?.kg || !b?.withers || !o?.kg || !o?.withers) return { neck: 1, chest: 1 };
  const k = Math.min(B.max, Math.max(B.min, ((b.kg / b.withers ** 3) / (o.kg / o.withers ** 3)) ** B.k));
  return { neck: k, chest: k };
}

/** Its scale on its kind's frame: a dog's breed's withers over the figure's × its size (e.tackS), a horse's size. */
export const tackScale = (e) => e?.tackS ?? e?.size ?? 1;

/** A point of its root's frame (× its scale, turned by its yaw) in the world. */
function rootPoint(e, q, s = tackScale(e)) {
  const y = e.yaw ?? 0, c = Math.cos(y), sn = Math.sin(y);
  const x = q[0] * s, z = q[2] * s;
  return [e.p[0] + x * c + z * sn, e.p[1] + q[1] * s, e.p[2] - x * sn + z * c];
}

/** An anchor's place in the world: the renderer's posed one where it is near its rest place, else its rest place. */
export function anchorOf(e, name) {
  const kind = tackKind(e);
  const A = kindAnchors(kind)?.[name];
  if (!A || !e?.p) return null;
  const rest = rootPoint(e, A.rest);
  const P = e.tackPose?.[name];
  // (the renderer's, unless it is stale: a creature moved since it last drew it)
  if (P && Math.hypot(P[0] - rest[0], P[1] - rest[1], P[2] - rest[2]) < 1.5 * tackScale(e) + 0.5) return P;
  return rest;
}

/**
 * His posed hand on that side (m.handPose: put on him by his renderer at the close rung, render/animalTack.js
 * publishHands) while it is fresh (no older than the rules' hand.posed.stale s at now), else null.
 */
export function posedHand(m, side = 'left', now = null) {
  const P = m?.handPose;
  if (!P) return null;
  if (now != null && P.t != null && Math.abs(now - P.t) > TACK.hand.posed.stale) return null;
  return (side === 'right' ? P.R : P.L) ?? null;
}

/** Where a man holds a lead (his posed hand while fresh, WP-TACKREINS; the renderer's m.leadHand; else the rules' estimate by his side). */
export function handOf(m, side = 'left', now = null) {
  const P = posedHand(m, side, now);
  if (P) return P;
  if (m?.leadHand) return m.leadHand;
  const H = TACK.hand, y = m.yaw ?? 0, c = Math.cos(y), s = Math.sin(y);
  const lat = side === 'right' ? -H.side : H.side;
  // (his left +x of his frame, forward +z: as the creatures' frames)
  return [m.p[0] + lat * c + H.fwd * s, m.p[1] + H.up, m.p[2] - lat * s + H.fwd * c];
}

/**
 * The post's ring a lead or the reins are tied to, or null: e.tie (world), else e.tieAt (placed with it, library/models/dog.json,
 * library/models/animal.json: [x, y, z] in its own frame where it was placed, its post's prim beside it) put in the world the
 * first time it is asked (where it stands then, by its yaw: the post's prim placed the same way).
 */
export function postOf(e) {
  if (Array.isArray(e?.tie) && e.tie.length === 3) return e.tie;
  if (!Array.isArray(e?.tieAt) || e.tieAt.length !== 3 || !e.p) return null;
  const y = e.yaw ?? 0, c = Math.cos(y), sn = Math.sin(y), [x, h, z] = e.tieAt;
  return (e.tie = [e.p[0] + x * c + z * sn, e.p[1] + h, e.p[2] - x * sn + z * c]);
}

/** Its living handler with a place (a dog's, a horse's that follows him: sim/companions.js), or null. */
const handlerOf = (e) => (e?.handler && !e.handler.dead && e.handler.p ? e.handler : null);
/** Its rider (alive), or null. */
const riderOf = (e) => {
  const r = e?.rider ?? e?.riders?.find((m) => m && !m.dead) ?? null;
  return r && !r.dead ? r : null;
};

/** Where its lead or reins go now (see the top), or null. */
export function leadMode(e) {
  const kind = tackKind(e);
  if (!kind || e.dead) return null;
  const g = tackGear(e);
  const lead = g.lead ?? 'auto';
  const reins = tackOn(e, 'reins');
  // (a dog's leash; a beast's lead on its collar, WP-TACK3: the reins' when it is ridden)
  if (tackOn(e, 'leash') && (kind === 'dog' || !(reins && riderOf(e) && lead !== 'loose'))) {
    if (lead === 'post' && postOf(e)) return 'post';
    if (lead === 'loose') return 'loose';
    if (handlerOf(e)) return 'hand';
    // (auto, no handler: tied where seekHandler tied it, else trailing)
    return e.tieAuto && postOf(e) ? 'post' : 'loose';
  }
  if (kind === 'dog' || !reins) return null;
  if (riderOf(e) && lead !== 'loose') return 'rider';
  if (lead === 'post' && postOf(e)) return 'post';
  // (led on foot: its reins off its neck to its handler's hand, WP-TACKREINS)
  if ((lead === 'auto' || lead === 'hand') && handlerOf(e)) return 'hand';
  return 'rest';
}

/**
 * Where a ridden horse's rein on that side ('left' its bitL's, 'right') is held, at now: its rider's posed hand on that
 * side at the close rung (WP-TACKREINS: m.handPose, render/animalTack.js publishHands), else the fixed point above its
 * withers (anchors.horse.hands) half the rules' lines.reins.handGap out to that side (its left +x of its frame).
 */
export function reinHand(e, side = 'left', now = null) {
  const P = posedHand(riderOf(e), side, now);
  if (P) return P;
  const H = anchorOf(e, 'hands');
  if (!H) return null;
  const y = e.yaw ?? 0, k = ((side === 'right' ? -1 : 1) * TACK.lines.reins.handGap * tackScale(e)) / 2;
  return [H[0] + k * Math.cos(y), H[1], H[2] - k * Math.sin(y)];
}

/**
 * A horse led on foot by its reins (leadMode 'hand'): its place by its handler, at his shoulder ({ lat, back, side }: the
 * rules' lines.reins.led × its size, on its kind's ledSide of him, a horse at his right: he walks at its left, as a horse
 * is led; sim/animals.js followStep, instead of a big beast's heel), or null.
 */
export function ledOffset(a) {
  if (!a?.gear && !a?.tack) return null;
  const kind = tackKind(a);
  if (!kind || kind === 'dog' || leadMode(a) !== 'hand') return null;
  // (a beast led by its collar's lead, WP-TACK3: its kind's own place by him)
  const K = TACK.kinds[kind], L = K.led ?? TACK.lines.reins.led, s = a.size ?? 1;
  return { lat: L.lat * s, back: L.back * s, side: K.ledSide ?? a.heelSide ?? 'left' };
}

/** The tie posts of the world: every creature's post (placed with it) and world.tiePosts ([x, y, z] each, the ring). */
function tiePosts(w, not) {
  const out = [];
  for (const list of [w.dogs, w.animals]) for (const c of list ?? []) if (c !== not && !c?.tieAuto && (c?.tie || c?.tieAt)) {
    const P = postOf(c);
    if (P) out.push(P);
  }
  for (const P of w.tiePosts ?? []) if (Array.isArray(P) && P.length === 3) out.push(P);
  return out;
}

/**
 * A dog with its leash on and its lead auto or hand, at heel with no handler and no squad (a Dog placed with its
 * default params, WP-TACKREINS; the rules' seek): every seek.every s the nearest living man of its side within seek.near m
 * (on foot, not another leashed dog's handler) takes it, its lead in his hand (its first look: it starts at his heel,
 * his left); none at its first look, its lead tied to the nearest post within seek.postNear m (tieAuto); else trailing.
 * → true when it took a handler now.
 */
export function seekHandler(w, d) {
  if (tackKind(d) !== 'dog' || d.dead || d.companion || d.unit || handlerOf(d)) return false;
  if ((d.mode ?? 'heel') !== 'heel') return false;
  const g = tackGear(d), lead = g.lead ?? 'auto';
  if (lead !== 'auto' && lead !== 'hand') return false;
  if (!tackWorn(d).some((t) => t.key === 'leash')) return false;
  const now = w.time ?? 0, Q = TACK.seek;
  const first = d.tackSeek == null;
  if (!first && now < d.tackSeek) return false;
  d.tackSeek = now + Q.every;
  const side = d.side ?? 'red';
  const taken = new Set((w.dogs ?? []).filter((o) => o !== d && o.handler && !o.dead).map((o) => o.handler));
  let best = null, bd = Q.near;
  for (const m of w.enemies ?? []) {
    if (!m?.p || m.dead || m.aboard != null || m.mount || m.inCar || taken.has(m) || sideOf(m) !== side) continue;
    const dd = Math.hypot(m.p[0] - d.p[0], m.p[2] - d.p[2]);
    if (dd < bd) (bd = dd), (best = m);
  }
  if (best) {
    d.handler = best;
    d.heelSide ??= 'left';
    if (d.tieAuto) (d.tie = null), (d.tieAuto = false);
    // (placed: it starts at his heel, facing his way)
    if (first) (d.p = heelSpot(best, d.heelSide)), (d.yaw = best.yaw ?? 0);
    return true;
  }
  // (no one near at its first look: tied to the nearest post, if there is one near)
  if (first && !d.tie && !d.tieAt) {
    let P = null, pd = Q.postNear;
    for (const q of tiePosts(w, d)) {
      const dd = Math.hypot(q[0] - d.p[0], q[2] - d.p[2]);
      if (dd < pd) (pd = dd), (P = q);
    }
    if (P) (d.tie = P.slice()), (d.tieAuto = true);
  }
  return false;
}

/** A line's kind (the rules' lines[key].kind, named). */
const lineKind = (key) => ({ ...TACK.lines[key].kind, name: key });
/** Its lead's line key: a dog's leash, a beast's its kind's (kinds.<kind>.line: a lead rope). */
const leadLineKey = (kind) => (kind === 'dog' ? 'leash' : TACK.kinds[kind]?.line ?? 'leash');
/** Its line in this mode is its lead (on its collar or harness), not its reins. */
const isLead = (e, kind, mode) => kind === 'dog' || (mode !== 'rider' && tackOn(e, 'leash'));
/** Its lead's line's rules (lines[key]). */
const leadRules = (kind) => TACK.lines[leadLineKey(kind)] ?? TACK.lines.leash;

/**
 * Its body's proxy in the world for its lines to drape over (the rules' drape; see the top): each capsule's ends its
 * renderer's posed ones (e.tackDrape[i]: [ax, ay, az, bx, by, bz]) where they are near their rest places (not stale: it
 * has not moved since), else its rest ones; r × its scale. out: the list to fill (its line's own, kept). → out.
 */
export function drapeOf(e, out = []) {
  const D = kindDrape(tackKind(e));
  const s = tackScale(e), P = e.tackDrape;
  out.length = D.length;
  for (let i = 0; i < D.length; i++) {
    const c = D[i];
    const C = (out[i] ??= { a: [0, 0, 0], b: [0, 0, 0], r: 0 });
    const ra = rootPoint(e, c.a.rest, s), rb = rootPoint(e, c.b.rest, s);
    const q = P?.[i];
    const fresh = q && Math.hypot(q[0] - ra[0], q[1] - ra[1], q[2] - ra[2]) < 1.5 * s + 0.5 && Math.hypot(q[3] - rb[0], q[4] - rb[1], q[5] - rb[2]) < 1.5 * s + 0.5;
    for (let k = 0; k < 3; k++) (C.a[k] = fresh ? q[k] : ra[k]), (C.b[k] = fresh ? q[3 + k] : rb[k]);
    C.r = c.r * s;
  }
  return out;
}
/** The lines made, by creature (not on it: a scene's saved creature carries none). */
const LINES = new WeakMap();

/** The side of its handler a creature walks on, and so the hand that holds its line ('left' | 'right'). */
const heelHand = (e) => ((tackKind(e) === 'dog' ? e.heelSide : TACK.kinds[tackKind(e)]?.ledSide ?? e.heelSide) === 'right' ? 'right' : 'left');

/**
 * Its lead or reins as a line, laid where they go now (w: its world, for the time its hands' poses are read at). Its far
 * end pinned at its length (sim/lines.js pointOf takes metres: 'end' was no point, the lead's hand end and the right
 * rein's bit left unpinned before WP-TACKREINS).
 */
function makeTackLine(e, mode, w = null) {
  const kind = tackKind(e);
  const now = () => w?.time ?? null;
  // (draped over its own body, not through it: its proxy's capsules, WP-TACK3)
  const drape = (S) => ((S.N.capsules = drapeOf(e, [])), S);
  if (isLead(e, kind, mode)) {
    const key = leadLineKey(kind), L = leadRules(kind);
    const ringName = kind !== 'dog' ? 'collarRing' : tackOn(e, 'collar') ? 'ring' : 'harnessRing';
    const ring = () => anchorOf(e, ringName);
    const a = ring();
    const end = mode === 'hand' ? () => handOf(e.handler, heelHand(e), now()) : mode === 'post' ? () => postOf(e) : null;
    const b = end ? end() : [a[0], 0, a[2]];
    // (a lead of its own length: a dog on a lead to a person, its link's, FEAT-481 sim/animalLink.js)
    const len = Number.isFinite(e.linkLength) ? e.linkLength : L.length;
    const N = makeLine({ kind: lineKind(key), points: [a, b], length: len, maxPoints: L.points, name: kind === 'dog' ? 'Leash' : 'Lead', owner: e, tail: [0, -1, 0] });
    setPin(N, 0, ring, { kind: 'snag' });
    if (end) setPin(N, N.length, end, { kind: mode === 'hand' ? 'hand' : 'pin' });
    return drape({ N, mode, ringName, lead: true });
  }
  const L = TACK.lines.reins;
  const bitL = () => anchorOf(e, 'bitL'), bitR = () => anchorOf(e, 'bitR');
  if (mode === 'rider') {
    // (each rein in the rider's hand on its side, hold m from its bit, the bight between his hands: WP-TACKREINS)
    const hL = () => reinHand(e, 'left', now()), hR = () => reinHand(e, 'right', now());
    const N = makeLine({ kind: lineKind('reins'), points: [bitL(), hL(), hR(), bitR()], length: L.length, maxPoints: L.points, name: 'Reins', owner: e });
    setPin(N, 0, bitL, { kind: 'snag' });
    setPin(N, L.hold, hL, { kind: 'hand' });
    setPin(N, L.length - L.hold, hR, { kind: 'hand' });
    setPin(N, N.length, bitR, { kind: 'snag' });
    return drape({ N, mode });
  }
  // (led on foot: their middle in his hand on its side, WP-TACKREINS; tied: at the post)
  const mid = mode === 'hand' ? () => handOf(e.handler, heelHand(e), now()) : () => postOf(e) ?? anchorOf(e, 'withers');
  const a = bitL(), m = mid(), b = bitR();
  const N = makeLine({ kind: lineKind('reins'), points: [a, m, b], length: L.length, maxPoints: L.points, name: 'Reins', owner: e });
  setPin(N, 0, bitL, { kind: 'snag' });
  setPin(N, L.length / 2, mid, { kind: mode === 'hand' ? 'hand' : 'pin' });
  setPin(N, N.length, bitR, { kind: 'snag' });
  return drape({ N, mode });
}

/** Its line taken out of the world. */
function dropLine(w, e) {
  const S = LINES.get(e);
  if (S) removeNet(w, S.N);
  LINES.delete(e);
  e.tackLine = null;
}

/** Its line taken out of the world (it leaves the world: a city's dog walker's dog, world/life/dogWalkers.js; FEAT-481). */
export const releaseTack = (w, e) => dropLine(w, e);

/** The line it has now (tests, the renderer): { N, mode } or null. */
export const tackLineOf = (e) => LINES.get(e) ?? null;

/** Kept within reach of the post it is tied to (on the ground plane, its yaw as it was). */
function tether(e, post, reach) {
  const dx = e.p[0] - post[0], dz = e.p[2] - post[2], d = Math.hypot(dx, dz);
  if (d <= reach || d < 1e-6) return false;
  e.p[0] = post[0] + (dx / d) * reach;
  e.p[2] = post[2] + (dz / d) * reach;
  if (e.speed) e.speed = Math.min(e.speed, 0.3);
  return true;
}

/** The leads and reins each step (see the top). */
export function stepAnimalTack(sim, dt) {
  const w = sim.world;
  const eye = w.eye ?? null;
  const S = TACK.lines.sim;
  for (const list of [w.dogs, w.animals]) {
    for (const e of list ?? []) {
      if (!e?.p) continue;
      const kind = tackKind(e);
      if (!kind) continue;
      // (cheap for the many with nothing on: no gear, no old saddle)
      if (!e.gear && !e.tack && !LINES.has(e)) continue;
      // (a placed dog with its lead and no one: the nearest man of its side takes it, else a post, WP-TACKREINS)
      if (kind === 'dog' && !handlerOf(e)) seekHandler(w, e);
      const mode = leadMode(e);
      const s = tackScale(e);
      // (tied to a post: kept within reach of it whether or not its line is drawn)
      const post = postOf(e);
      const lead = isLead(e, kind, mode), LR = lead ? leadRules(kind) : TACK.lines.reins;
      if (mode === 'post' && post) tether(e, post, (lead ? LR.length : LR.length / 2) + LR.reach * s);
      const d = eye ? Math.hypot(e.p[0] - eye[0], e.p[1] - eye[1], e.p[2] - eye[2]) : 0;
      const have = LINES.get(e);
      if (!mode || mode === 'rest' || d > (have ? S.drop : S.within)) {
        if (have) dropLine(w, e);
        continue;
      }
      let cur = have;
      if (cur && cur.mode !== mode && !(cur.mode === 'loose' && cur.slipped && mode === 'hand')) {
        dropLine(w, e);
        cur = null;
      }
      if (!cur) {
        cur = makeTackLine(e, mode, w);
        addNet(w, cur.N);
        LINES.set(e, cur);
      }
      // (its body's proxy where it is now: the line draped over it, WP-TACK3)
      if (cur.N.capsules) drapeOf(e, cur.N.capsules);
      // (a dog's lead, a beast's: let go past letGo from its handler's hand, trailing; clipped on again at heel within clipAt)
      if (cur.lead && e.handler && !e.handler.dead && (mode === 'hand' || cur.slipped)) {
        const L = leadRules(kind);
        const ring = anchorOf(e, cur.ringName ?? 'ring'), hand = handOf(e.handler, heelHand(e), w.time ?? null);
        const gap = Math.hypot(ring[0] - hand[0], ring[1] - hand[1], ring[2] - hand[2]);
        // (a longer lead of its own, FEAT-481: let go a metre past it)
        if (!cur.slipped && gap > Math.max(L.letGo, Number.isFinite(e.linkLength) ? e.linkLength + 1 : 0) * Math.max(1, s)) {
          unpin(cur.N, cur.N.length);
          cur.slipped = true;
          cur.mode = 'loose';
          (w.events ??= []).push({ type: 'leadSlipped', pos: ring.slice(), time: w.time ?? 0, name: `${e.name ?? (kind === 'dog' ? 'The dog' : 'The animal')} pulls its lead out of ${e.handler.name ?? 'its handler'}'s hand` });
        } else if (cur.slipped && gap < L.clipAt * Math.max(1, s) && (kind !== 'dog' || (e.mode ?? 'heel') === 'heel')) {
          setPin(cur.N, cur.N.length, () => handOf(e.handler, heelHand(e), w.time ?? null), { kind: 'hand' });
          cur.slipped = false;
          cur.mode = 'hand';
        }
      }
      e.tackLine = cur.mode;
      // (who holds it: his renderer puts his posed hands on him at the close rung, render/animalTack.js publishHands)
      const holder = cur.mode === 'hand' ? e.handler : cur.mode === 'rider' ? riderOf(e) : null;
      if (holder) holder.tackHold = (w.time ?? 0) + 1;
    }
  }
  void dt;
}
