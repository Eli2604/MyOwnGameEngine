import TACK_RULES from '../files/rules/animalTack.json' with { type: 'json' };
import { ANIMAL_TACK, ANIMAL_CLOTH, ANIMAL_BAGS, ANIMAL_LEADS, KIT_OBJECTS, normalizeGear } from '../ai/agentKit.js';
import { makeLine, setPin, unpin, addNet, removeNet } from './lines.js';
import { SCULPTS, sculptKeyOf } from '../ai/archetypes.js';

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
 *   leadMode(e)                where its lead or reins go now: 'hand' (a dog's handler), 'rider' (a horse ridden),
 *                              'post', 'loose' (a dog's lead trailing), 'rest' (a horse's reins on its neck: no line),
 *                              or null (none worn)
 *   stepAnimalTack(sim, dt)    each step (sim/simulation.js, after the animals): the leads and reins as lines of the one
 *                              line simulation (sim/lines.js makeLine, in world.lines: drawn by render/ropes.js), pinned
 *                              to the ring or the bit's rings, to a hand, the rider's hands or the post; made within the
 *                              rules' lines.sim.within m of the eye, dropped past lines.sim.drop; a dog run off past its
 *                              lead's letGo slips its handler's hand (trailing, clipped on again at heel); one tied to a
 *                              post kept within reach of it. e.tackLine: the mode its line is drawn in (null: none, the
 *                              renderer draws the lead hanging or the reins resting on the neck).
 *
 * The anchors' rest places hold where the renderer has not posed the creature (a test, a dog out of view); a dog's scale is
 * its breed's withers over the figure's (e.tackS, set where it is made: models/dog.js, sim/companions.js) × its size.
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

/** What a kind of creature may wear: its tack, and its cloth and bags that are library objects for it. */
export function tackOffer(kind) {
  if (!kind) return [];
  const out = [];
  for (const table of ['tack', 'cloth', 'bags'])
    for (const [key, T] of Object.entries(TABLES[table]()))
      if (key !== 'none' && kindsOf(table, key).includes(kind)) out.push({ key, table, label: T.label ?? key, object: OBJ[table]()[key]?.object ?? null });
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

/** What it wears that is drawn: [{ key, table, object, far }]; a lead with nothing to clip to, reins with no bridle, left off. */
export function tackWorn(e) {
  const kind = tackKind(e);
  if (!kind) return [];
  const g = tackGear(e);
  const on = new Set(g.tack ?? []);
  if (g.cloth) on.add(g.cloth);
  if (g.bags) on.add(g.bags);
  const out = [];
  for (const o of tackOffer(kind)) {
    if (!on.has(o.key) || !o.object) continue;
    const needs = o.table === 'tack' ? ANIMAL_TACK[o.key]?.needs : null;
    if (needs?.length && !needs.some((n) => on.has(n))) continue;
    out.push({ key: o.key, table: o.table, object: o.object, far: TACK.lod.far[o.key] ?? null, heraldic: !!OBJ[o.table]()[o.key]?.heraldic });
  }
  return out;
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
  const A = TACK.anchors[kind]?.[name];
  if (!A || !e?.p) return null;
  const rest = rootPoint(e, A.rest);
  const P = e.tackPose?.[name];
  // (the renderer's, unless it is stale: a creature moved since it last drew it)
  if (P && Math.hypot(P[0] - rest[0], P[1] - rest[1], P[2] - rest[2]) < 1.5 * tackScale(e) + 0.5) return P;
  return rest;
}

/** Where a man holds a lead (his hand by his side: the renderer's where it set one, m.leadHand; else the rules'). */
export function handOf(m, side = 'left') {
  if (m?.leadHand) return m.leadHand;
  const H = TACK.hand, y = m.yaw ?? 0, c = Math.cos(y), s = Math.sin(y);
  const lat = side === 'right' ? -H.side : H.side;
  // (his left +x of his frame, forward +z: as the creatures' frames)
  return [m.p[0] + lat * c + H.fwd * s, m.p[1] + H.up, m.p[2] - lat * s + H.fwd * c];
}

/**
 * The post's ring a lead or the reins are tied to, or null: e.tie (world), else e.tieAt (placed with it, models/dog.js,
 * models/animal.js: [x, y, z] in its own frame where it was placed, its post's prim beside it) put in the world the
 * first time it is asked (where it stands then, by its yaw: the post's prim placed the same way).
 */
export function postOf(e) {
  if (Array.isArray(e?.tie) && e.tie.length === 3) return e.tie;
  if (!Array.isArray(e?.tieAt) || e.tieAt.length !== 3 || !e.p) return null;
  const y = e.yaw ?? 0, c = Math.cos(y), sn = Math.sin(y), [x, h, z] = e.tieAt;
  return (e.tie = [e.p[0] + x * c + z * sn, e.p[1] + h, e.p[2] - x * sn + z * c]);
}

/** Where its lead or reins go now (see the top), or null. */
export function leadMode(e) {
  const kind = tackKind(e);
  if (!kind || e.dead) return null;
  const worn = tackWorn(e);
  const g = tackGear(e);
  const lead = g.lead ?? 'auto';
  if (kind === 'dog') {
    if (!worn.some((t) => t.key === 'leash')) return null;
    if (lead === 'post' && postOf(e)) return 'post';
    if (lead === 'loose') return 'loose';
    const h = e.handler;
    return h && !h.dead && h.p ? 'hand' : 'loose';
  }
  if (!worn.some((t) => t.key === 'reins')) return null;
  const rider = e.rider ?? e.riders?.find((m) => m && !m.dead) ?? null;
  if (rider && !rider.dead && lead !== 'loose') return 'rider';
  if (lead === 'post' && postOf(e)) return 'post';
  return 'rest';
}

/** A line's kind (the rules' lines[key].kind, named). */
const lineKind = (key) => ({ ...TACK.lines[key].kind, name: key });
/** The lines made, by creature (not on it: a scene's saved creature carries none). */
const LINES = new WeakMap();

/** Its lead or reins as a line, laid where they go now. */
function makeTackLine(e, mode) {
  const kind = tackKind(e);
  if (kind === 'dog') {
    const L = TACK.lines.leash;
    const ringName = tackWorn(e).some((t) => t.key === 'collar') ? 'ring' : 'harnessRing';
    const ring = () => anchorOf(e, ringName);
    const a = ring();
    const end = mode === 'hand' ? () => handOf(e.handler, e.heelSide === 'right' ? 'right' : 'left') : mode === 'post' ? () => postOf(e) : null;
    const b = end ? end() : [a[0], 0, a[2]];
    const N = makeLine({ kind: lineKind('leash'), points: [a, b], length: L.length, maxPoints: L.points, name: 'Leash', owner: e, tail: [0, -1, 0] });
    setPin(N, 0, ring, { kind: 'snag' });
    if (end) setPin(N, 'end', end, { kind: mode === 'hand' ? 'hand' : 'pin' });
    return { N, mode, ringName };
  }
  const L = TACK.lines.reins;
  const bitL = () => anchorOf(e, 'bitL'), bitR = () => anchorOf(e, 'bitR');
  const mid = mode === 'rider' ? () => anchorOf(e, 'hands') : () => postOf(e) ?? anchorOf(e, 'withers');
  const a = bitL(), m = mid(), b = bitR();
  const N = makeLine({ kind: lineKind('reins'), points: [a, m, b], length: L.length, maxPoints: L.points, name: 'Reins', owner: e });
  setPin(N, 0, bitL, { kind: 'snag' });
  setPin(N, L.length / 2, mid, { kind: mode === 'rider' ? 'hand' : 'pin' });
  setPin(N, 'end', bitR, { kind: 'snag' });
  return { N, mode };
}

/** Its line taken out of the world. */
function dropLine(w, e) {
  const S = LINES.get(e);
  if (S) removeNet(w, S.N);
  LINES.delete(e);
  e.tackLine = null;
}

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
      const mode = leadMode(e);
      const s = tackScale(e);
      // (tied to a post: kept within reach of it whether or not its line is drawn)
      const post = postOf(e);
      if (mode === 'post' && post) tether(e, post, (kind === 'dog' ? TACK.lines.leash.length : TACK.lines.reins.length / 2) + (kind === 'dog' ? TACK.lines.leash.reach : TACK.lines.reins.reach) * s);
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
        cur = makeTackLine(e, mode);
        addNet(w, cur.N);
        LINES.set(e, cur);
      }
      // (a dog's lead: let go past letGo from its handler's hand, trailing; clipped on again at heel within clipAt)
      if (kind === 'dog' && e.handler && !e.handler.dead && (mode === 'hand' || cur.slipped)) {
        const L = TACK.lines.leash;
        const ring = anchorOf(e, cur.ringName ?? 'ring'), hand = handOf(e.handler, e.heelSide === 'right' ? 'right' : 'left');
        const gap = Math.hypot(ring[0] - hand[0], ring[1] - hand[1], ring[2] - hand[2]);
        if (!cur.slipped && gap > L.letGo * Math.max(1, s)) {
          unpin(cur.N, 'end');
          cur.slipped = true;
          cur.mode = 'loose';
          (w.events ??= []).push({ type: 'leadSlipped', pos: ring.slice(), time: w.time ?? 0, name: `${e.name ?? 'The dog'} pulls its lead out of ${e.handler.name ?? 'its handler'}'s hand` });
        } else if (cur.slipped && gap < L.clipAt * Math.max(1, s) && (e.mode ?? 'heel') === 'heel') {
          setPin(cur.N, 'end', () => handOf(e.handler, e.heelSide === 'right' ? 'right' : 'left'), { kind: 'hand' });
          cur.slipped = false;
          cur.mode = 'hand';
        }
      }
      e.tackLine = cur.mode;
    }
  }
  void dt;
}
