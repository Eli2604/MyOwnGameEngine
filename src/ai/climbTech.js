/**
 * Climbing technique (PLAN3 DP; the rules written down in docs/engine/people-and-ai.md "Climbing
 * technique", from climbing coaching sources): what a climber's hand does on each kind of hold,
 * how his feet stand on theirs, where a free leg flags, and what kind of move each one is. Pure,
 * in the rock's own frame (models/climbRock.js: x across, y up, the face looking along +z; his
 * left is −x, ai/climb.js sideX). Used by ai/climb.js (the grips' strength, the flags in his
 * statics), ai/climbPlan.js (the cost of a move by its technique and his skill) and ai/climbAI.js
 * (the pose: the hand's grip and the foot's edge drawn, render/enemies.js climbIK).
 *
 * Grips (`gripFor`): a jug wrapped by the whole hand; an edge crimped (open hand by a beginner,
 * half crimp, full crimp only by a strong climber on a small edge at the crux or pumped: it is the
 * strongest and the hardest on the fingers); a sloper open-handed, his body low under it; a pinch,
 * the thumb against the fingers; a pocket with two or three fingers; an undercling palm up; a
 * vertical edge a side-pull (it faces away from him: he leans away from it) or a gaston (it faces
 * him: thumb down, elbow out, pushing it away); a crack a hand jam; the top a palm press (mantle).
 */
export const GRIPS = {
  jug: { label: 'jug (the whole hand)', k: 1.0, pump: 1.0 },
  openHand: { label: 'open hand', k: 0.85, pump: 0.95 },
  halfCrimp: { label: 'half crimp', k: 1.0, pump: 1.0 },
  fullCrimp: { label: 'full crimp (thumb over)', k: 1.12, pump: 1.15 },
  sloper: { label: 'sloper (open palm)', k: 1.0, pump: 1.0 },
  pinch: { label: 'pinch (thumb opposed)', k: 1.0, pump: 1.0 },
  pocket2: { label: 'two-finger pocket', k: 0.9, pump: 1.1 },
  pocket3: { label: 'three-finger pocket', k: 1.0, pump: 1.0 },
  undercling: { label: 'undercling (palm up)', k: 1.0, pump: 1.0 },
  sidepull: { label: 'side-pull', k: 1.0, pump: 1.0 },
  gaston: { label: 'gaston (thumb down, elbow out)', k: 0.9, pump: 1.1 },
  jam: { label: 'hand jam', k: 1.0, pump: 0.8 },
  mantle: { label: 'palm press (mantle)', k: 1.0, pump: 0.8 },
};
const LEVEL = { novice: 0, regular: 1, veteran: 2, elite: 3 };
const lv = (level) => LEVEL[level] ?? 1;
/** A limb's own side across the face (his left is −x: ai/climb.js sideX). */
const sideOf = (limb) => (limb.endsWith('L') ? -1 : 1);

/**
 * The grip of a hand on a hold, by its kind, which way it faces from his body (com, local) and his
 * skill: { level, pump (0–1), crux }.
 */
export function gripFor(hold, limb, com, o = {}) {
  if (!hold) return null;
  const L = lv(o.level);
  switch (hold.kind) {
    case 'jug':
    case 'ledge':
      return 'jug';
    case 'crimp': {
      // (a beginner opens his hand; a strong climber closes it on a small edge when it counts, and
      // a pumped one over-grips)
      if (L === 0) return 'openHand';
      if (L >= 2 && ((hold.depth ?? 0.02) < 0.016 || o.crux || (o.pump ?? 0) > 0.55)) return 'fullCrimp';
      return 'halfCrimp';
    }
    case 'sloper':
      return 'sloper';
    case 'pinch':
      return 'pinch';
    case 'pocket':
      return (hold.size ?? 0.06) < 0.055 ? 'pocket2' : 'pocket3';
    case 'undercling':
      return 'undercling';
    case 'crack':
      return 'jam';
    case 'sidepull': {
      // (n: the way the hold pushes on the hand. Towards his body: he pushes it away, a gaston)
      const toBody = com ? (com[0] - hold.p[0]) * hold.n[0] : -1;
      return toBody > 0 ? 'gaston' : 'sidepull';
    }
    default:
      return 'jug';
  }
}

/** How much harder a grip is for his skill (a move's cost: ai/climbPlan.js). */
export function gripCost(grip, level) {
  const L = lv(level);
  const base = { jug: 0, openHand: 0.35, halfCrimp: 0.4, fullCrimp: 0.55, sloper: 0.45, pinch: 0.3, pocket2: 0.55, pocket3: 0.35, undercling: 0.25, sidepull: 0.2, gaston: 0.35, jam: 0.2, mantle: 0.1 }[grip] ?? 0.3;
  return base * (1.25 - 0.18 * L);
}

/**
 * The hand's frame on a hold (local unit vectors): `palm` the way the palm faces (into what it
 * holds), `fingers` from the wrist to the fingertips, for drawing the grip (render/enemies.js
 * climbIK; operator/rig.js turns the hand bone to it).
 */
export function handFrame(grip, hold, F, limb) {
  const N = F.N, U = F.U;
  const n = hold?.n ?? U;
  const s = sideOf(limb);
  const X = [1, 0, 0];
  let palm, fingers;
  switch (grip) {
    case 'jug':
      palm = mix([N, -0.85], [n, -0.55]);
      fingers = mix([U, 1], [N, -0.25]);
      break;
    case 'openHand':
    case 'pocket3':
      palm = mix([N, -0.9], [n, -0.4]);
      fingers = mix([U, 0.85], [N, -0.5]);
      break;
    case 'halfCrimp':
      palm = mix([N, -1], [n, -0.25]);
      fingers = mix([U, 1], [N, 0.15]);
      break;
    case 'fullCrimp':
      // (the knuckles over the edge, the wrist low: the back of the hand up the wall)
      palm = mix([N, -1], [U, 0.1]);
      fingers = mix([U, 1], [N, 0.35]);
      break;
    case 'pocket2':
      palm = mix([N, -0.9], [n, -0.3]);
      fingers = mix([U, 0.6], [N, -0.8]);
      break;
    case 'sloper':
      // (open palm draped over its top, the fingers over and down its back)
      palm = mix([n, -1]);
      fingers = mix([U, 0.55], [N, -0.85]);
      break;
    case 'pinch':
      palm = mix([N, -1]);
      fingers = mix([U, 1], [X, -s * 0.25]);
      break;
    case 'undercling':
      // (palm up under it, the fingers into the rock)
      palm = mix([n, -1]);
      fingers = mix([N, -0.85], [U, 0.35]);
      break;
    case 'sidepull':
      palm = mix([n, -1]);
      fingers = mix([U, 1], [N, -0.3]);
      break;
    case 'gaston':
      // (palm out, the fingers up and in across his face: elbow out, thumb down)
      palm = mix([n, -1]);
      fingers = mix([U, 0.55], [X, -s * 0.6], [N, -0.3]);
      break;
    case 'jam':
      // (the hand edge-on in the crack, the thumb up, the fingers in)
      palm = mix([X, -s]);
      fingers = mix([N, -0.8], [U, 0.6]);
      break;
    case 'mantle':
      // (palm down on the top, the fingers turned in towards the other hand)
      palm = [0, -1, 0];
      fingers = mix([X, -s], [N, -0.3]);
      break;
    default:
      palm = mix([N, -1]);
      fingers = U.slice();
  }
  return ortho(palm, fingers);
}

/**
 * How a foot stands on its hold, for his hips at com (local) and his free leg, the face F:
 *  - 'toe' an edge, by its inside edge (big toe) by default; its outside edge (`edge: 'outside'`:
 *    a backstep, the hip turned in) where the foot is across under him towards the other side on
 *    a vertical or steep face, or on a drop knee;
 *  - 'smear' on the bare face (rubber on the rock, the heel low);
 *  - 'drop', 'heel', 'toeHook' (ai/climb.js footTech: by where the hold is beside him);
 *  - 'stem' a foot on a wall of a corner pressing across it, the other on the opposite wall.
 * { tech: { footL, footR }, edge: { footL, footR }, twist }
 */
export function footEdges(feet, com, F, base) {
  const tech = { ...(base?.tech ?? {}) };
  const edge = {};
  let twist = base?.twist ?? 0;
  const held = feet.filter((k) => k.hold);
  // stemming: two footholds facing across, against each other (a corner's two walls)
  const stem = held.length === 2 && held[0].hold.n[0] * held[1].hold.n[0] < -0.04 && Math.abs(held[0].hold.n[0]) > 0.18 && Math.abs(held[1].hold.n[0]) > 0.18;
  for (const k of feet) {
    const s = sideOf(k.limb);
    const t = tech[k.limb] ?? (k.hold ? 'toe' : 'smear');
    if (t === 'toe' && stem) tech[k.limb] = 'stem';
    if (t === 'drop') edge[k.limb] = 'outside';
    else if (t === 'toe') {
      // (across under him, towards the other side: a backstep, his hip turned in on that side)
      const dx = (k.p[0] - com[0]) * s;
      if (F.t > -0.05 && dx < -0.06) {
        edge[k.limb] = 'outside';
        twist += s * 0.3;
      } else edge[k.limb] = 'inside';
    } else if (t === 'stem') edge[k.limb] = 'inside';
  }
  return { tech, edge, twist: Math.max(-0.75, Math.min(0.75, twist)) };
}

/**
 * The foot's frame (local unit vectors): `toe` from the ankle to the toes, `sole` the way its sole
 * faces; and `ankle`: where the ankle goes for the foot's contact point at p (the toe on an edge,
 * the heel on a heel hook).
 */
export function footFrame(tech, edge, p, F, limb, hold = null) {
  const N = F.N, U = F.U, X = [1, 0, 0];
  const s = sideOf(limb);
  let toe, sole, heel = false;
  switch (tech) {
    case 'smear':
      toe = mix([U, 0.75], [N, -0.65]);
      sole = mix([N, -1], [U, -0.35]);
      break;
    case 'heel':
      heel = true;
      toe = mix([U, 0.65], [X, s * 0.6], [N, 0.3]);
      sole = mix([N, -0.6], [U, -0.8]);
      break;
    case 'toeHook':
      // (the top of the foot under the hold: the sole down and out)
      toe = mix([N, -0.6], [X, -s * 0.7]);
      sole = mix([U, -0.85], [N, 0.5]);
      break;
    case 'drop':
      toe = mix([X, s * 0.65], [N, -0.6], [U, -0.35]);
      sole = mix([U, -0.6], [X, -s * 0.75]);
      break;
    case 'stem':
      toe = mix([N, -0.5], [X, s * 0.8]);
      sole = mix([hold?.n ?? U, -1]);
      break;
    case 'flag':
    case 'flagOut':
    case 'flagRear':
    case 'flagIn':
      toe = mix([N, -0.4], [U, -0.6]);
      sole = mix([N, -1]);
      break;
    default: {
      // an edge: the big toe's side (inside) or the little toe's (outside: a backstep) on it
      const out = edge === 'outside';
      toe = mix([N, -0.75], [X, (out ? s : -s) * 0.6]);
      sole = mix([U, -1], [X, (out ? -s : s) * 0.3]);
    }
  }
  const fr = ortho(sole, toe);
  // (the ankle: back from the toes along the foot and up off the sole; a heel hook's ankle beyond the heel)
  const k = heel ? -0.05 : 0.13;
  const ankle = [0, 1, 2].map((i) => p[i] - fr.fingers[i] * k - fr.palm[i] * 0.065);
  return { toe: fr.fingers, sole: fr.palm, ankle };
}

/**
 * Flagging (a leg with no hold put out as a counterweight, against the barn door): for one foot on
 * a hold and the other free, where the free one goes. The leg's weight (~16 % of him, its centre
 * half-way down it) moves his centre of mass that way:
 *  - 'flagOut' (outside flag): out to its own side, against the face (the hand on the same side
 *    weighted with the other foot: he would swing open that way);
 *  - 'flagRear' (back flag): behind the standing leg across to the far side (the hand and foot of
 *    one side weighted, the move to the other side);
 *  - 'flagIn' (inside flag): across in front of the standing leg, between it and the wall (saves
 *    a foot swap; rarely the best).
 * Returns [{ kind, foot: p (local), shift: [dx, dy, dz] of his centre of mass }].
 */
export const LEG_SHARE = 0.16;
export function flagOptions(free, stand, com, F) {
  const s = sideOf(free);
  const on = (x, y, out = 0.06) => {
    const o = F.off?.(x, y) ?? 0;
    return [x, y + F.N[1] * (o + out), y * F.t + F.N[2] * (o + out)];
  };
  // (where it would hang, free: below his hip; the shift is from there)
  const hang = [com[0] + s * 0.12, com[1] - 0.85, 0];
  const sy = stand.p[1];
  const opts = [
    { kind: 'flagOut', foot: on(com[0] + s * 0.62, com[1] - 0.6) },
    { kind: 'flagRear', foot: on(stand.p[0] - s * 0.32, Math.min(com[1] - 0.55, sy + 0.12), 0.1) },
    { kind: 'flagIn', foot: on(stand.p[0] - s * 0.18, Math.min(com[1] - 0.6, sy + 0.05), 0.03) },
  ];
  for (const o of opts) o.shift = [(o.foot[0] - hang[0]) * LEG_SHARE * 0.5, (o.foot[1] - hang[1]) * LEG_SHARE * 0.5, 0];
  return opts;
}

/**
 * The support (the contacts as points on the face: x across, y up) and how far his centre of mass's
 * line of gravity (x) is outside the span of his feet (0: over them, his weight on his feet) and of
 * all his contacts (0: inside: a stance at all). { feetX: [lo, hi], allX: [lo, hi], offFeet, offAll }.
 */
export function supportOf(contacts, cog) {
  const xs = (ks) => (ks.length ? [Math.min(...ks.map((k) => k.p[0])), Math.max(...ks.map((k) => k.p[0]))] : null);
  const feet = contacts.filter((k) => k.limb?.startsWith('foot'));
  const fx = xs(feet), ax = xs(contacts);
  const off = (r) => (r ? Math.max(0, r[0] - cog[0], cog[0] - r[1]) : Infinity);
  return { feetX: fx, allX: ax, offFeet: off(fx), offAll: off(ax) };
}

/**
 * What kind of move this is, by where the limb goes from the stance before (local points) and his
 * reach: { kind: 'static' | 'deadpoint' | 'dyno' | 'lockoff' | 'highStep' | 'rockover' | 'match' |
 * 'footSwap' | 'step', ... }.
 *  - a hand within his static reach: 'static'; a long one from straight arms, the other arm bent
 *    holding him: a 'lockoff' (a strong climber's); beyond, caught at the top of the hips' arc
 *    (a 'deadpoint', a foot staying on); further still, a 'dyno' (an elite's; both hands off);
 *  - onto the hold the other hand is on: a 'match';
 *  - a foot above his knee: a 'highStep'; above his hip's height less a little: a 'rockover' (his
 *    weight moved over it, then he stands on it); onto the other foot's hold: a 'footSwap'.
 */
export const REACH = { static: 0.25, deadpoint: 0.42, dyno: 0.8, lockoff: 0.12 };
export function moveKind(limb, to, from, com, dims, o = {}) {
  const hand = limb.startsWith('hand');
  if (hand) {
    if (o.otherHand && dist(to, o.otherHand) < 0.09) return 'match';
    const s = sideOf(limb);
    const sh = [com[0] + s * dims.shoulderW, com[1] + dims.shoulderUp, com[2]];
    const over = dist(to, sh) - dims.arm;
    if (over > REACH.deadpoint) return 'dyno';
    if (over > REACH.static) return 'deadpoint';
    if (over > REACH.lockoff && lv(o.level) >= 2) return 'lockoff';
    return 'static';
  }
  if (o.otherFoot && dist(to, o.otherFoot) < 0.06) return 'footSwap';
  // (above the standing foot by more than his knee: a high step; up near his hips as well: a rock-over)
  const rise = o.otherFoot ? to[1] - o.otherFoot[1] : to[1] - (com[1] - dims.leg * 0.95);
  if (rise > dims.leg * 0.32 && to[1] > com[1] - 0.32) return 'rockover';
  if (rise > dims.leg * 0.45) return 'highStep';
  return 'step';
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Σ v·k, normalised. */
function mix(...vs) {
  const r = [0, 0, 0];
  for (const [v, k = 1] of vs) for (let i = 0; i < 3; i++) r[i] += v[i] * k;
  const l = Math.hypot(...r) || 1;
  return r.map((x) => x / l);
}
/** palm and fingers made square to each other (the fingers kept in the palm's plane). */
function ortho(palm, fingers) {
  const d = palm[0] * fingers[0] + palm[1] * fingers[1] + palm[2] * fingers[2];
  let f = fingers.map((x, i) => x - palm[i] * d);
  const l = Math.hypot(...f);
  if (l < 1e-4) {
    const a = Math.abs(palm[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const d2 = a[0] * palm[0] + a[1] * palm[1] + a[2] * palm[2];
    f = a.map((x, i) => x - palm[i] * d2);
  }
  const l2 = Math.hypot(...f) || 1;
  return { palm, fingers: f.map((x) => x / l2) };
}

/**
 * Fatigue over a climb (the "pump clock", beyond the forearms' pump of ai/climb.js stepPump): it
 * builds with the load on his arms as he climbs (bent arms and poor holds faster, a stronger
 * climber slower) and drains while he rests with his feet on, shaking each arm out in turn. As it
 * builds he moves slower, over-grips (a fuller crimp) and his feet go on less cleanly (a foot set
 * down off its spot and put right).
 */
export const TIRE = { rate: 0.09, rest: 0.09, level: { novice: 1.4, regular: 1, veteran: 0.8, elite: 0.65 } };
export function stepTired(cl, arm, dt, resting = false) {
  const k = TIRE.level[cl.level ?? 'regular'] ?? 1;
  cl.tired = Math.max(0, Math.min(1, (cl.tired ?? 0) + (resting ? -TIRE.rest * dt : TIRE.rate * k * arm * dt)));
  return cl.tired;
}
