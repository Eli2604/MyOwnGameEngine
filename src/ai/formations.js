import { resolveImpact } from '../sim/ballistics.js';
import { proficiency, skillSet } from './skills.js';
import { SHIELD_RIGS, SHIELD_MAT_RIGS, GEAR_MUNITIONS } from './gearRigs.js';

/**
 * Historic battle formations and their logic (PLAN3 EM): the Roman cohort's shield wall
 * and testudo, the phalanx and the pike square, the steppe's horse archers in their cantabrian
 * circle, and a line of archers loosing volleys. Pure logic, no three.js, no world: a formation's
 * drill (its slots, its orders, its pace, its gaps filled, its front rank relieved), its morale,
 * what its shields stop by their angle (through the one impact model, sim/ballistics.js
 * resolveImpact, and the shield's own stuff), the hedge of pikes a horse meets, the loop the
 * horse archers ride. sim/formations.js runs it on the world (the men, the horses, the arrows,
 * the impaled and the thrown); ai/groups.js lists the shapes beside the others (the editor's
 * Groups), ai/groupBehaviour.js plays the drill in its preview.
 *
 *  A formation F (newFormation): { kind, side, c: [x, z] its centre, heading (rad, yaw: forward
 *  (sin, cos)), spacing, open (1 closed, ~1.8 ranks opened to throw), order, members (in slot
 *  order: slot k is members[k]), slots (drillSlots), drill (0 raw … 1 veteran: the men's skill),
 *  morale (0..1), broken, cohesion (0..1: broken ground and losses), ... }
 *
 *   drillSlots(kind, n, spacing)         [{ at: [x, z] (its frame: front −z), rank, file, face, stance }]
 *   newFormation(kind, members, o)       F, the best men where they count (placeBySkill)
 *   order(F, what, arg)                  form, advance, halt, wheel, close, open, charge, retreat
 *   stepDrill(F, dt, ctx)                its centre and heading on by its order and pace; gaps filled;
 *                                        the front rank relieved; → each member's goal { p, yaw, stance }
 *   slotWorld(F, k)                      slot k's point in the world, and its facing
 *   stepMorale(F, dt, pressure)          morale down under fire, losses, flank threat; broken below its floor
 *   shieldCover(F, k, d)                 the shield (and its neighbours') that faces a missile coming along d
 *   shieldStrike(F, k, d, v, E, rand)    what the shield does with it: 'glance' | 'stuck' | 'through' | null (none there)
 *   pikeFront(F, p)                      where a point is against the hedge of pikes: { dist, n } or null (no points that side)
 *   horseAtPikes(v, dist, will)          what a horse does there: null (not yet), 'refuse', 'carried', 'impaled'
 *   circleGoal(F, k, t, target)          a horse archer's point on the loop round the target, and whether he shoots now
 *   drillSkill(m, kind)                  a man's drill for a kind (his skill tree's 'drill' nodes)
 */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (d) => {
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
};

/**
 * The kinds: foot (in ranks and files) or mounted; spacing (m, closed order: shoulder to shoulder
 * ~0.9 m a man with a big shield); files (men abreast); pace (m/s: advancing in step; a testudo
 * shuffles); turn (rad/s: wheeling); shield (SHIELDS); pike (m: the sarissa's reach beyond the
 * front man's body) and levelled (the ranks whose points reach past the front); bow.
 */
export const DRILLS = {
  testudo: { label: 'Testudo (the tortoise: shields locked front, sides and overhead)', foot: true, spacing: 0.72, files: 6, pace: 0.75, run: 1.6, turn: 0.1, shield: 'scutum', skill: 'testudo' },
  shieldWall: { label: 'Shield wall (a line, shields locked edge to edge)', foot: true, spacing: 0.8, files: 10, pace: 1.1, run: 3.2, turn: 0.15, shield: 'scutum', skill: 'shieldWall' },
  phalanx: { label: 'Phalanx (pikes levelled by the first five ranks)', foot: true, spacing: 0.95, files: 8, pace: 1.0, run: 2.2, turn: 0.06, shield: 'aspis', pike: 5.5, levelled: 5, skill: 'pikeDrill' },
  pikeSquare: { label: 'Pike square (closed to face every side)', foot: true, spacing: 1.0, files: 8, pace: 0.45, run: 0.8, turn: 0.04, shield: null, pike: 5.0, levelled: 2, square: true, skill: 'pikeSquare' },
  cantabrian: { label: 'Cantabrian circle (horse archers riding a loop)', foot: false, spacing: 7, files: 1, pace: 7, run: 12, turn: 1, bow: true, radius: 16, standoff: 32, skill: 'horseArchery' },
  volleyLine: { label: 'Archers in line (volleys)', foot: true, spacing: 1.6, files: 12, pace: 1.2, run: 3.5, turn: 0.2, bow: true, skill: 'volley' },
};
export const DRILL_KEYS = Object.keys(DRILLS);

/** The orders, as the editor and the film script give them. */
export const ORDERS = {
  form: 'Form (into the formation, where it stands)',
  advance: 'Advance (in step)',
  halt: 'Halt',
  wheel: 'Wheel (turn the whole front)',
  close: 'Close ranks (testudo: shields up)',
  open: 'Open ranks (to throw the pila)',
  charge: 'Charge',
  retreat: 'Retreat (back, facing the enemy)',
};
export const ORDER_KEYS = Object.keys(ORDERS);

/**
 * Shields: a Roman scutum (curved, ~1.05 × 0.66 m: three plies of wood, faced with hide, an iron boss), a Greek aspis
 * (round, ~0.9 m, oak faced with bronze). The Agent tab's shields of the same names (WP-W: their rigs in
 * public/examples/rigs/shields.rig.json, ai/gearRigs.js), read through: label, w, h, boss (the share of it that is
 * metal), kg; layers (what a missile goes through square on: [class, m], sim/ballistics.js BALLISTIC) and face (the
 * surface it meets: its glance) its material's.
 */
function drillShield(kind) {
  const o = {};
  for (const k of ['label', 'w', 'h', 'boss', 'kg']) Object.defineProperty(o, k, { get: () => SHIELD_RIGS[kind][k], enumerable: true });
  for (const k of ['face', 'layers']) Object.defineProperty(o, k, { get: () => SHIELD_MAT_RIGS[SHIELD_RIGS[kind].mat ?? 'wood'][k], enumerable: true });
  return o;
}
export const SHIELDS = { scutum: drillShield('scutum'), aspis: drillShield('aspis') };
/**
 * Missiles: a war arrow, a pilum, a sling stone, a crossbow's bolt; a dagger, a shuriken, a hand axe, a spear thrown
 * (m kg, v m/s at release; E = ½ m v²): the munitions of the rigs that loose or throw them (WP-W: the bow's, the
 * crossbow's, the sling's, the gladius's pilum, the dagger's …; ai/gearRigs.js).
 */
export const MISSILES = Object.fromEntries(
  Object.entries(GEAR_MUNITIONS)
    .filter(([, M]) => M.kind === 'arrow' || M.kind === 'thrown')
    .map(([k, M]) => [k, { m: M.mass, v: M.v0 }]),
);
export const missileE = (k, v = MISSILES[k].v) => 0.5 * MISSILES[k].m * v * v;
/** Below this (J) what comes out through a shield does no harm. */
export const HARMLESS = 20;
/** How a missile's way through the shield is ruled: the face seen at less than this (cos) and it slips past its edge. */
const COVER_MIN = 0.18;
/** A horse's hardest stop (m/s²): v²/2a is how far it slides. */
export const HORSE_BRAKE = 6.5;

/* ---------------------------------------------------------------- slots */

/**
 * Where each of n men stands, in the formation's frame (the front −z, x across, the first slot at
 * the front's middle-left): { at: [x, z], rank, file, face (rad, off the front: 0 front, ±π/2 a
 * side, π the rear), stance } in rank order (the front rank first). Ranks and files of the kind's
 * width; the pike square in rings from its edge inwards, each facing out from its side; the
 * cantabrian circle on a ring (the circle is ridden: circleGoal).
 */
export function drillSlots(kind, n, spacing = DRILLS[kind]?.spacing ?? 1, o = {}) {
  const D = DRILLS[kind] ?? DRILLS.shieldWall;
  const s = spacing;
  const out = [];
  if (kind === 'cantabrian') {
    const R = Math.max(D.radius, (n * s) / TAU);
    for (let k = 0; k < n; k++) {
      const a = (k / Math.max(1, n)) * TAU;
      out.push({ at: [Math.sin(a) * R, -Math.cos(a) * R + R], rank: 0, file: k, face: a + Math.PI / 2, stance: 'horseRide' });
    }
    return out;
  }
  if (D.square) {
    // rings of a square from its edge inwards; the outer rings' points levelled, the rest up
    const side = Math.max(2, Math.ceil(Math.sqrt(n)));
    const cells = [];
    const half = (side - 1) / 2;
    for (let i = 0; i < side; i++)
      for (let j = 0; j < side; j++) {
        const ring = Math.min(i, j, side - 1 - i, side - 1 - j);
        const x = (i - half) * s, z = (j - half) * s;
        // (its face: out from the nearest side; a corner man faces out diagonally)
        const dx = Math.min(i, side - 1 - i), dz = Math.min(j, side - 1 - j);
        let face;
        if (dx === dz) face = Math.atan2(i < half ? -1 : 1, j < half ? 1 : -1);
        else if (dx < dz) face = i < half ? -Math.PI / 2 : Math.PI / 2;
        else face = j < half ? 0 : Math.PI;
        cells.push({ at: [x, z + half * s], rank: ring, file: i, face, ring });
      }
    cells.sort((a, b) => a.ring - b.ring || a.file - b.file);
    for (let k = 0; k < n; k++) {
      const C = cells[k];
      out.push({ at: C.at, rank: C.ring, file: C.file, face: C.face, stance: C.ring < D.levelled ? 'pikeLevel' : 'pikeUp' });
    }
    return out;
  }
  const files = Math.max(1, Math.min(o.files ?? D.files, n));
  const ranks = Math.ceil(n / files);
  for (let k = 0; k < n; k++) {
    const rank = Math.floor(k / files), file = k % files;
    const x = (file - (files - 1) / 2) * s;
    const z = rank * s;
    out.push({ at: [x, z], rank, file, face: 0, stance: stanceOf(kind, rank, file, ranks, files) });
  }
  return out;
}

/** A man's stance in a ranked formation (his place in it). */
function stanceOf(kind, rank, file, ranks, files) {
  if (kind === 'testudo') {
    if (rank === 0) return 'shieldFront';
    if (rank === ranks - 1 && ranks > 2) return 'shieldBack';
    if (file === 0 || file === files - 1) return 'shieldSide';
    return 'shieldOver';
  }
  if (kind === 'shieldWall') return rank === 0 ? 'shieldFront' : rank === 1 ? 'shieldHigh' : 'shieldRest';
  if (kind === 'phalanx') return rank < DRILLS.phalanx.levelled ? 'pikeLevel' : 'pikeUp';
  if (kind === 'volleyLine') return 'bowDraw';
  return 'idle';
}

/* ---------------------------------------------------------------- skill */

/** A man's drill for a kind (0..1): the 'drill' discipline's share, its node for the kind a big part of it. Without a tree: a regular's (0.6). */
export function drillSkill(m, kind) {
  const set = skillSet(m);
  if (!set) return 0.6;
  const node = DRILLS[kind]?.skill;
  const base = proficiency(m, 'drill');
  const has = node && set.has(node) ? 1 : 0;
  // (horse archers: the riding and the bow count as much as the drill)
  if (kind === 'cantabrian') return clamp(0.4 * has + 0.3 * (set.has('horse') ? 1 : 0) + 0.3 * proficiency(m, 'archery'), 0, 1);
  if (kind === 'volleyLine') return clamp(0.5 * proficiency(m, 'archery') + 0.3 * (set.has('volley') ? 1 : 0) + 0.2 * base, 0, 1);
  return clamp(0.55 * has + 0.45 * base, 0, 1);
}

/**
 * The men in their slots by skill: the best in the front rank and on the outer files (where the
 * blows and the missiles come), the next best closing the rear (the file closers), the rawest in
 * the middle. Returns the members reordered to the slots' order.
 */
export function placeBySkill(kind, men, slots) {
  const skill = new Map(men.map((m) => [m, drillSkill(m, kind) + (m.seedK ?? 0) * 1e-6]));
  const ranks = slots.reduce((r, S) => Math.max(r, S.rank), 0);
  const files = slots.reduce((r, S) => Math.max(r, S.file), 0);
  const need = slots.map((S, k) => ({ k, w: S.rank === 0 ? 3 : S.rank === ranks && ranks > 0 ? 2 : S.file === 0 || S.file === files ? 1.5 : 0 }));
  need.sort((a, b) => b.w - a.w || a.k - b.k);
  const byBest = men.slice().sort((a, b) => skill.get(b) - skill.get(a));
  const out = new Array(slots.length).fill(null);
  need.forEach((N, i) => (out[N.k] = byBest[i] ?? null));
  return out;
}

/* ---------------------------------------------------------------- the formation */

/**
 * A formation of men (or riders: their horses' places are the slots). o: { side, c: [x, z],
 * heading (rad), spacing, drill (0..1; else from the men), bySkill (true: placeBySkill) }.
 */
export function newFormation(kind, men, o = {}) {
  const D = DRILLS[kind] ?? DRILLS.shieldWall;
  const spacing = o.spacing ?? D.spacing;
  const slots = drillSlots(kind, men.length, spacing, o);
  const members = o.bySkill === false ? men.slice() : placeBySkill(kind, men, slots);
  const drill = o.drill ?? (men.length ? men.reduce((s, m) => s + drillSkill(m, kind), 0) / men.length : 0.5);
  return {
    kind, side: o.side ?? 'red', name: o.name ?? D.label,
    c: (o.c ?? [0, 0]).slice(), heading: o.heading ?? 0, spacing, open: 1,
    order: o.order ?? 'form', orderT: 0, goal: null, wheelTo: null, slowK: 1,
    slots, members, n0: men.length, drill,
    morale: 1, broken: false, brokeAt: null, cohesion: 1, lossesRecent: 0,
    reliefT: 0, reliefs: 0, fills: 0, volleyT: 0, events: [],
    // (horse archers: where the circle's loop runs and what it is doing: circle, feign, close)
    mode: kind === 'cantabrian' ? 'circle' : null, modeT: 0, loopT: 0, loopA0: 0, base: o.base ?? null,
  };
}

/** Give it an order (arg: advance → a point [x, z] or nothing (straight on); wheel → a heading (rad); charge → a target point). */
export function order(F, what, arg = null) {
  if (!ORDERS[what] || F.broken) return false;
  F.order = what;
  F.orderT = 0;
  if (what === 'advance' || what === 'charge' || what === 'retreat') F.goal = Array.isArray(arg) ? arg.slice() : null;
  if (what === 'wheel') F.wheelTo = typeof arg === 'number' ? arg : F.heading + Math.PI / 2;
  if (what === 'open') F.openT = 0;
  if (what === 'close' || what === 'form' || what === 'halt') F.goal = what === 'halt' ? null : F.goal;
  F.events.push({ type: 'order', order: what });
  return true;
}

/** The forward and right of a heading (yaw: forward (sin, cos); right is −left: (−cos, sin)). */
export const axes = (h) => ({ f: [Math.sin(h), Math.cos(h)], r: [-Math.cos(h), Math.sin(h)] });

/** Slot k in the world: { p: [x, z], yaw } (its frame's front −z is the heading's forward). */
export function slotWorld(F, k) {
  const S = F.slots[k];
  const { f, r } = axes(F.heading);
  const sx = S.at[0] * F.open, sz = S.at[1] * F.open;
  return { p: [F.c[0] + r[0] * sx - f[0] * sz, F.c[1] + r[1] * sx - f[1] * sz], yaw: F.heading + S.face };
}

/** The live members (not dead, not down, still in it). */
export const standing = (m) => !!m && !m.dead && !m.down && !m.thrown && !(m.health <= 0) && !m.fled;

/**
 * A man down: the next man of his file steps up into his place (the gap filled from behind, man by
 * man; the rear rank's gap stays open). Returns how many moved up.
 */
export function fillGaps(F) {
  if (F.kind === 'cantabrian' || F.slots.some((S) => S.ring !== undefined)) return fillRings(F);
  let moved = 0;
  const byFile = new Map();
  F.slots.forEach((S, k) => {
    if (!byFile.has(S.file)) byFile.set(S.file, []);
    byFile.get(S.file).push(k);
  });
  for (const ks of byFile.values()) {
    ks.sort((a, b) => F.slots[a].rank - F.slots[b].rank);
    for (let i = 0; i < ks.length; i++) {
      if (standing(F.members[ks[i]])) continue;
      // (the first standing man behind him in the file)
      const j = ks.findIndex((q, jj) => jj > i && standing(F.members[q]));
      if (j < 0) break;
      const down = F.members[ks[i]];
      F.members[ks[i]] = F.members[ks[j]];
      F.members[ks[j]] = down;
      moved++;
    }
  }
  F.fills += moved;
  return moved;
}
/** The square's rings (and the circle): a gap in an outer ring filled from the ring inside it. */
function fillRings(F) {
  let moved = 0;
  const order = F.slots.map((S, k) => k).sort((a, b) => F.slots[a].rank - F.slots[b].rank);
  for (let i = 0; i < order.length; i++) {
    if (standing(F.members[order[i]])) continue;
    const R = F.slots[order[i]].rank;
    const j = order.findIndex((q, jj) => jj > i && F.slots[q].rank > R && standing(F.members[q]));
    if (j < 0) continue;
    const down = F.members[order[i]];
    F.members[order[i]] = F.members[order[j]];
    F.members[order[j]] = down;
    moved++;
  }
  F.fills += moved;
  return moved;
}

/** The front rank relieved: in each file the first two change places (the fresh man comes up through the gap). */
export function relieveFront(F) {
  let n = 0;
  const front = [], second = [];
  F.slots.forEach((S, k) => (S.rank === 0 ? front.push(k) : S.rank === 1 ? second.push(k) : 0));
  for (const a of front) {
    const b = second.find((q) => F.slots[q].file === F.slots[a].file);
    if (b == null || !standing(F.members[a]) || !standing(F.members[b])) continue;
    [F.members[a], F.members[b]] = [F.members[b], F.members[a]];
    n++;
  }
  if (n) {
    F.reliefs++;
    F.events.push({ type: 'relieved', n });
  }
  return n;
}

/**
 * Its centre and heading on a step by its order; the open ranks closing again; gaps filled; the
 * front rank relieved (every `relief` s in contact or under fire: 45 s); its pace slowed on broken
 * ground. ctx: { rough (0..1 under its front), contact (its front in a fight), underFire }.
 * Returns the members' goals: [{ m, p: [x, z], yaw, stance, k }].
 */
export function stepDrill(F, dt, ctx = {}) {
  const D = DRILLS[F.kind];
  F.orderT += dt;
  if (F.broken) return [];
  // broken ground: a pike block loses its order (its points out of line) and its pace
  const rough = clamp(ctx.rough ?? 0, 0, 1);
  const fragile = D.pike ? 1.6 : 0.6;
  F.cohesion = clamp(F.cohesion + (rough > 0.25 ? -rough * fragile * 0.25 : 0.05 * F.drill) * dt, 0, 1);
  F.slowK = clamp(1 - rough * (D.pike ? 0.8 : 0.4), 0.15, 1);
  const pace = (F.order === 'charge' ? D.run : F.order === 'retreat' ? D.pace * 0.8 : D.pace) * F.slowK * (0.85 + 0.15 * F.drill);
  const { f } = axes(F.heading);
  if (F.order === 'advance' || F.order === 'charge' || F.order === 'retreat') {
    let dir = F.order === 'retreat' ? [-f[0], -f[1]] : f;
    if (F.goal) {
      const dx = F.goal[0] - F.c[0], dz = F.goal[1] - F.c[1], L = Math.hypot(dx, dz);
      if (L < 0.5) F.order = 'halt';
      else {
        dir = [dx / L, dz / L];
        // (it turns towards the goal as it wheels: slowly; a retreat keeps its face to the enemy)
        if (F.order !== 'retreat') F.heading += clamp(wrap(Math.atan2(dir[0], dir[1]) - F.heading), -D.turn * dt, D.turn * dt);
      }
    }
    if (F.order !== 'halt') {
      F.c[0] += dir[0] * pace * dt;
      F.c[1] += dir[1] * pace * dt;
    }
  } else if (F.order === 'wheel' && F.wheelTo != null) {
    const d = wrap(F.wheelTo - F.heading);
    F.heading += clamp(d, -D.turn * F.slowK * dt, D.turn * F.slowK * dt);
    if (Math.abs(d) < 0.01) F.order = 'halt';
  }
  // the ranks opened to throw, closed again
  const openTo = F.order === 'open' ? 1.8 : 1;
  F.open += clamp(openTo - F.open, -0.6 * dt, 0.6 * dt);
  if (F.order === 'open' && F.orderT > 6) order(F, 'close');
  if (F.order === 'close' && F.open <= 1.001) F.order = 'halt';
  // gaps filled; the front relieved
  fillGaps(F);
  if (D.foot && (ctx.contact || ctx.underFire)) {
    F.reliefT += dt;
    if (F.reliefT > (D.relief ?? 45)) {
      F.reliefT = 0;
      relieveFront(F);
    }
  }
  const out = [];
  for (let k = 0; k < F.members.length; k++) {
    const m = F.members[k];
    if (!standing(m)) continue;
    const W = slotWorld(F, k);
    let stance = F.slots[k].stance;
    // (opened: the front ranks throw their pila)
    if (F.order === 'open' && F.slots[k].rank <= 1 && D.shield === 'scutum') stance = 'pilumThrow';
    else if (F.kind === 'testudo' && F.order === 'open') stance = 'shieldRest';
    // (broken ground: the points out of line, some up)
    if (stance === 'pikeLevel' && F.cohesion < 0.5 && ((k * 7919) % 10) / 10 > F.cohesion * 2) stance = 'pikeUp';
    out.push({ m, k, p: W.p, yaw: W.yaw, stance });
  }
  return out;
}

/* ---------------------------------------------------------------- morale */

/**
 * Its morale a step on (0..1). pressure: { hits (wounds this step), blocked (missiles its shields
 * stopped), losses (men down this step), flank (a threat at its flank or rear, 0..1), charge (cavalry
 * at it, 0..1), contact (0..1), victory (the enemy broke) }. Drilled men lose it slowly and get it
 * back; raw men fast, and they break at a higher floor. Broken: { broken: true } once.
 */
export function stepMorale(F, dt, P = {}) {
  if (F.broken) return F;
  const raw = 1 - F.drill;
  const alive = F.members.filter(standing).length;
  F.lossesRecent = F.lossesRecent * Math.exp(-dt / 20) + (P.losses ?? 0);
  const lossShare = F.n0 ? F.lossesRecent / F.n0 : 0;
  const hurt =
    (P.hits ?? 0) * 0.014 +
    (P.blocked ?? 0) * 0.002 * raw + // (the din of arrows on the shields frightens the raw)
    (P.losses ?? 0) * (0.02 + 0.04 * raw) +
    ((P.flank ?? 0) * 0.04 + (P.charge ?? 0) * 0.05 * (F.kind === 'pikeSquare' || F.kind === 'phalanx' ? 0.4 : 1) + (P.contact ?? 0) * 0.01) * dt +
    lossShare * 0.02 * dt;
  const k = 0.35 + 1.3 * raw; // (how hard it takes it)
  const quiet = !(P.hits || P.losses || P.flank || P.charge || P.blocked);
  F.morale = clamp(F.morale - hurt * k + (quiet ? 0.012 * F.drill * dt : 0) + (P.victory ? 0.2 : 0), 0, 1);
  const floor = 0.12 + 0.28 * raw; // (raw men run sooner)
  if (F.morale < floor || alive < Math.max(2, F.n0 * (0.25 + 0.25 * raw))) {
    F.broken = true;
    F.brokeAt = F.orderT;
    F.events.push({ type: 'broken', alive });
  }
  return F;
}

/* ---------------------------------------------------------------- shields */

/**
 * The shield normals a man in slot k holds up (world, unit [x, y, z]): his own, and in a testudo
 * the roof of the ranks behind over him. In a stance without a shield: none.
 */
export function shieldNormals(F, k) {
  const D = DRILLS[F.kind];
  if (!D.shield || F.broken) return [];
  const S = F.slots[k];
  const { f, r } = axes(F.heading);
  const t10 = 0.17, c10 = 0.985; // (a wall's shields lean back ~10°)
  const front = [f[0] * c10, t10, f[1] * c10];
  const roof = [f[0] * 0.34, 0.94, f[1] * 0.34]; // (overhead, tilted to the front ~20°, overlapping like tiles)
  const st = S.stance;
  const opened = F.open > 1.15;
  if (opened) return st === 'shieldFront' || S.rank === 0 ? [front] : [];
  if (st === 'shieldFront') return F.kind === 'testudo' ? [front, roof] : [front];
  if (st === 'shieldHigh') return [[f[0] * 0.7, 0.71, f[1] * 0.7]];
  if (st === 'shieldBack') return [[-f[0] * c10, t10, -f[1] * c10], roof];
  if (st === 'shieldSide') {
    const side = S.at[0] < 0 ? -1 : 1; // (its frame's x is the right)
    return [[r[0] * side * c10, t10, r[1] * side * c10], roof];
  }
  if (st === 'shieldOver') return [roof];
  if (st === 'pikeLevel' || st === 'pikeUp') return S.rank === 0 ? [front] : []; // (the aspis on the front man's arm)
  return [];
}

/**
 * Does a shield face a missile coming along d (unit, world)? The best of his normals: { n, cos }
 * (cos: how square on it meets the face, 0 edge-on … 1 square), or null (it gets past: no shield
 * that side, or seen edge-on).
 */
export function shieldCover(F, k, d) {
  let best = null;
  for (const n of shieldNormals(F, k)) {
    const c = -(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]);
    if (c > COVER_MIN && (!best || c > best.cos)) best = { n, cos: c };
  }
  return best;
}

/**
 * A missile (v m/s, E J along d) at the man of slot k: his shield's work, by its angle and its stuff
 * (sim/ballistics.js resolveImpact: the face it meets, a glance below its critical angle; else the
 * plies it has to go through, longer the slanter it comes). The shields of raw men are not locked
 * edge to edge (gaps: 0.04 + 0.4 × (1 − drill), more with the cohesion lost).
 * → { outcome: 'glance' | 'stuck' | 'through' | 'gap', dir, v, E } or null (no shield that side).
 */
export function shieldStrike(F, k, d, v, E, rand = Math.random) {
  const cov = shieldCover(F, k, d);
  if (!cov) return null;
  const gap = 0.04 + 0.4 * (1 - F.drill) + 0.3 * (1 - F.cohesion);
  if (rand() < gap) return { outcome: 'gap', dir: d, v, E };
  const S = SHIELDS[DRILLS[F.kind].shield];
  const boss = rand() < S.boss;
  const face = boss ? 'metal' : S.face;
  const layer = Object.assign(S.layers.map(([c, t]) => [c, t / Math.max(0.15, cov.cos)]), { open: true });
  const R = resolveImpact({ cls: face, d, n: cov.n, v, E, layer, rand });
  if (R.outcome === 'ricochet') return { outcome: 'glance', dir: R.dir, v: R.v, E: R.E, n: cov.n };
  if (R.outcome === 'penetrate' && R.E > HARMLESS) return { outcome: 'through', dir: R.dir, v: R.v, E: R.E, n: cov.n };
  return { outcome: 'stuck', dir: null, v: 0, E: 0, n: cov.n, depth: R.depth };
}

/* ---------------------------------------------------------------- pikes */

/**
 * A point p ([x, z]) against the formation's hedge of pikes: { dist (m from the points; ≤ 0 among
 * them), n ([x, z] out of that face), side ('front' | 'flank' | 'rear') } on a face whose points are
 * levelled, or null (no points there: a phalanx's flanks and rear; a broken one; far off it).
 */
export function pikeFront(F, p) {
  const D = DRILLS[F.kind];
  if (!D.pike || F.broken) return null;
  const { f, r } = axes(F.heading);
  const dx = p[0] - F.c[0], dz = p[1] - F.c[1];
  const lx = dx * r[0] + dz * r[1]; // (across: right +)
  const lf = dx * f[0] + dz * f[1]; // (ahead +)
  const xs = F.slots.map((S) => S.at[0] * F.open), zs = F.slots.map((S) => S.at[1] * F.open);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  // (its frame's z runs to the rear: the front is z = min, ahead is −z)
  const front = -Math.min(...zs), rear = -Math.max(...zs);
  const reach = D.pike * F.cohesion;
  if (D.square) {
    // every side: out from the nearest face
    const ex = Math.max(minX - lx, lx - maxX, 0), ez = Math.max(lf - front, rear - lf, 0);
    if (ex === 0 && ez === 0) return { dist: -reach, n: [f[0], f[1]], side: 'front' };
    const out = Math.hypot(ex, ez);
    const n = ex > ez ? (lx > maxX ? r : [-r[0], -r[1]]) : lf > front ? f : [-f[0], -f[1]];
    return { dist: out - reach, n, side: ex > ez ? 'flank' : lf > front ? 'front' : 'rear' };
  }
  // a phalanx: only its front, and only across its width (a little beyond: the points slant out)
  if (lf < front - 0.5 || lx < minX - 1 || lx > maxX + 1) return null;
  return { dist: lf - front - reach, n: f, side: 'front' };
}

/**
 * What a horse does at the hedge: notices it 6 m + 0.8 s of its way off the points; refuses (stops
 * short, rears, turns away) if it can stop before them (v²/2a), unless its rider drives it on and its
 * will goes (will 0..1: a war horse's spurred charge); carried onto them when too fast to stop;
 * impaled among them. → null | 'refuse' | 'carried' | 'impaled'.
 */
export function horseAtPikes(v, dist, will = 0) {
  if (dist > 6 + v * 0.8) return null;
  if (dist <= 0.2) return v > 2.5 ? 'impaled' : 'refuse';
  const stop = (v * v) / (2 * HORSE_BRAKE);
  if (stop > dist + 0.3 || will > 0.5) return 'carried';
  return 'refuse';
}

/* ---------------------------------------------------------------- the cantabrian circle */

/**
 * A horse archer's place on the loop: the ring of radius R whose near edge stands `standoff` m from
 * the target (out of reach of its spears and its charge), its riders spaced round it, riding it
 * the way that has the target (outside the loop) on their left, the bow hand's side, as they pass
 * its near side; each shoots as he passes (the target within 35..70 m and off his left within the
 * bow's arc) and the next takes his place. Feigned retreat (F.mode 'feign'): the loop slides away
 * and they shoot back over the horse's rump (the Parthian shot); 'close': at a broken enemy.
 * target: [x, z]; t: s. → { p: [x, z], shoot: false | 'left' | 'back', bearing (to the target) }.
 */
export function circleGoal(F, k, t, target) {
  const D = DRILLS.cantabrian;
  const n = Math.max(1, F.members.length);
  const R = Math.max(D.radius, (n * F.spacing) / TAU);
  const away = F.base ? norm2([F.base[0] - target[0], F.base[1] - target[1]]) : [-Math.sin(F.heading), -Math.cos(F.heading)];
  const back = F.mode === 'feign' ? Math.min(60, (F.modeT ?? 0) * 7) : 0;
  const O = [target[0] + away[0] * (F.standoff ?? D.standoff + R) + away[0] * back, target[1] + away[1] * (F.standoff ?? D.standoff + R) + away[1] * back];
  const omega = D.pace / R; // (rad/s round the loop at a canter)
  const a = F.loopA0 + (k / n) * TAU + omega * t;
  // (round the centre, the centre on the rider's right: the target outside it on his left at the near side)
  const p = [O[0] + Math.sin(-a) * R, O[1] + Math.cos(-a) * R];
  return { p, O, R, a };
}
/** Whether a rider at p heading yaw shoots at the target, and how: 'left' (passing), 'back' (the Parthian shot), or false. */
export function bowShot(p, yaw, target, o = {}) {
  const dx = target[0] - p[0], dz = target[1] - p[1];
  const d = Math.hypot(dx, dz);
  if (d < (o.min ?? 12) || d > (o.max ?? 70)) return false;
  const rel = wrap(Math.atan2(dx, dz) - yaw); // (+: to his left, the figure's +x)
  if (rel > 0.35 && rel < 2.3) return 'left';
  if (Math.abs(rel) > 2.3) return 'back';
  return false;
}
const norm2 = (v) => {
  const L = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / L, v[1] / L];
};
/**
 * The horse archers' mode a step on: circle → feign (the enemy comes out at them within `reach`
 * of the loop's near edge) → circle again once they have drawn him out (8 s) → close when the
 * enemy is broken. enemy: { c: [x, z], broken, chasing (m/s towards them) }.
 */
export function stepHorseArchers(F, dt, enemy) {
  F.modeT = (F.modeT ?? 0) + dt;
  F.loopT = (F.loopT ?? 0) + dt;
  F.loopA0 ??= 0;
  if (enemy?.broken) {
    if (F.mode !== 'close') (F.mode = 'close'), (F.modeT = 0), F.events.push({ type: 'close' });
    return F.mode;
  }
  if (F.mode === 'circle' && (enemy?.chasing ?? 0) > 1.5 && F.modeT > 4) {
    F.mode = 'feign';
    F.modeT = 0;
    F.events.push({ type: 'feign' });
  } else if (F.mode === 'feign' && F.modeT > 9) {
    F.mode = 'circle';
    F.modeT = 0;
    F.events.push({ type: 'turn' });
  }
  return F.mode;
}
