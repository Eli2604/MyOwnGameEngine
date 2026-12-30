import TRACKS from '../files/rules/beastTracks.json' with { type: 'json' };
import { tuned } from '../rig/rigTuning.js';
import { simRandom } from './rng.js';

/**
 * A hoofed beast's gait kept by the simulation (FEAT-323: "the tracks they leave are not in line with their way of
 * walking (a few cm's off and sometimes appear before the foot presses the ground)"): the stride's phase is the
 * animal's own (a.gaitPh, 0..1), moved on here by its speed and drawn by render/beasts.js poseBeast from it, so a
 * print is stamped where the drawn hoof is and when it lands.
 *
 *  - The gait's numbers: the rig file's (public/examples/rigs/animals.rig.json hoofed, live): each leg's phase in the
 *    stride (phases[gait]), how long its foot is down (<gait>Duty), how far it swings (<gait>Swing), the stride
 *    (<gait>Stride × the figure's scale s × its size); a species' own where the file has them (its group, FEAT-215:
 *    elephant.walkStride, boar.trotDuty, …: an elephant's slow amble on straight legs, a boar's short quick trot; a
 *    goat's short quick steps and its bound, a fox's level trot and rotary gallop: their own phases, <species>.phases).
 *  - Its feet: read off its drawn figure (src/files/rules/beastTracks.json beasts, scripts/beastFeet.mjs): each leg's
 *    hip, its hoof's bone and the sole's middle from the hip.
 *  - A leg swung as render/beasts.js legCycle swings it (legSwing): on the ground from its phase 0 to its duty, the leg
 *    from ahead (the swing) to behind; then lifted, folded and brought forward. Its hoof has landed (contactOn) when
 *    its bone is within landAt × its leg of its height standing (the leg upright): from then to the duty it is held
 *    where it is (rig/beastClips.js footLock, told by poseBeast's F.down) and its print is made there (hoofSteps).
 */
export const HT = tuned('animals#hoofed');
export const HOOF_LEGS = ['LF', 'RF', 'LH', 'RH'];
export const HOOF_GAITS = ['walk', 'trot', 'canter', 'gallop', 'amble', 'bound'];
const H = TRACKS.hoof;
/** A gait's name as drawn (one not of the hoofed: its walk). */
export const hoofGait = (g) => (HOOF_GAITS.includes(g) ? g : 'walk');
const KINDS = new Map();
/** A species' own gait numbers (the rig file's keys of its group: 'boar.trotStride' → trotStride), live; {} when none. */
export function kindGait(sp) {
  if (!sp) return {};
  let T = KINDS.get(sp);
  if (!T) KINDS.set(sp, (T = tuned('animals#hoofed', {}, { group: sp })));
  return T;
}
/** A gait's number for a species: its own, else every species' (key: walkStride, trotDuty, …). */
export const gaitValue = (sp, key) => kindGait(sp)[key] ?? HT[key];
/**
 * A gait's legs' phases for a species: its own (the rig file's <species>.phases[gait], FEAT-215: a fox's rotary gallop,
 * a goat's bound), else the hoofed's (phases[gait]).
 */
export const gaitPhases = (g, sp = null) => kindGait(sp).phases?.[g] ?? HT.phases[g];
/** A gait's numbers (a species' own where it has them): each leg's phase (off), its foot's time down (duty), its swing (A, rad), its fold. */
export const gaitNums = (g, sp = null) => ({ off: gaitPhases(g, sp), duty: gaitValue(sp, `${g}Duty`), A: gaitValue(sp, `${g}Swing`), fold: gaitValue(sp, `${g}Fold`) });
/** A species' feet read off its figure (null: not a hoofed one's). */
export const hoofFeetOf = (sp) => TRACKS.beasts?.[sp] ?? null;
/** One stride (m) of a species in a gait at its size. */
export const strideOf = (sp, gait, size = 1) => gaitValue(sp, `${hoofGait(gait)}Stride`) * (hoofFeetOf(sp)?.s ?? 1) * size;

/**
 * A leg at phase p of its stride (0..1) in a gait's numbers G: its swing th (rad: + ahead) and its fold f (0..1: 0
 * on the ground). On the ground (p < duty) it goes from ahead to behind; lifted, back to ahead, eased, folded on the
 * way (render/beasts.js legCycle draws it so).
 */
export function legSwing(p, G) {
  if (p < G.duty) return { th: G.A * (1 - (2 * p) / G.duty), f: 0 };
  const u = (p - G.duty) / (1 - G.duty);
  const e = u * u * (3 - 2 * u);
  return { th: G.A * (-1 + 2 * e), f: Math.sin(Math.PI * u) };
}
/** How far a leg's top turns for a swing th (the hind's a little less: its hock does the rest). */
export const legTurn = (id, th) => -th * (id[1] === 'F' ? 1 : H.hindSwing);

/** A point v (from the hip) of leg L swung by th, in the figure's frame (size 1): turned about its hip's x. */
function swung(L, id, v, th) {
  const a = legTurn(id, th), c = Math.cos(a), s = Math.sin(a);
  return [L.hip[0] + v[0], L.hip[1] + v[1] * c - v[2] * s, L.hip[2] + v[1] * s + v[2] * c];
}

const ON = new Map();
/**
 * When a leg's hoof has landed in a gait (its phase, 0..duty): the first of its time down its hoof's bone is within
 * landAt × its leg of its height upright. → { on, off } (off: the duty, when it is lifted).
 */
export function contactOn(sp, gait, id) {
  const g = hoofGait(gait), G = gaitNums(g, sp), L = hoofFeetOf(sp)?.legs?.[id];
  if (!L || !G.off) return { on: 0, off: G.duty ?? 0.5 };
  const k = `${sp}|${g}|${id}|${G.duty}|${G.A}`;
  let r = ON.get(k);
  if (!r) {
    const rest = L.hip[1] + L.end[1], lim = H.landAt * L.len, N = 400;
    let on = 0;
    for (let i = 0; i < N; i++) {
      const p = (i / N) * G.duty;
      if (swung(L, id, L.end, legSwing(p, G).th)[1] - rest <= lim) {
        on = p;
        break;
      }
    }
    ON.set(k, (r = { on, off: G.duty }));
  }
  return r;
}

/** Whether a leg's hoof is on the ground at its phase p in a gait (landed, not yet lifted). */
export function hoofDown(sp, gait, id, p) {
  const { on, off } = contactOn(sp, gait, id);
  return p >= on && p < off;
}

/**
 * Where a leg's sole is (its middle) as it lands in a gait, in the figure's frame at size 1: [x, y, z] (+z ahead, +x its
 * left): its hoof's bone where the swung leg has it, the hoof flat under it (as it is held: rig/beastClips.js footLock).
 */
export function soleAtLanding(sp, gait, id) {
  const L = hoofFeetOf(sp)?.legs?.[id];
  if (!L) return null;
  const g = hoofGait(gait);
  const e = swung(L, id, L.end, legSwing(contactOn(sp, g, id).on, gaitNums(g, sp)).th);
  return [e[0] + L.sole[0] - L.end[0], e[1] + L.sole[1] - L.end[1], e[2] + L.sole[2] - L.end[2]];
}

/** Whether a beast is on the move in its gait (as poseBeast has it): not standing, not leaping. */
export const gaitMoving = (gait, anim) => gait !== 'stand' && anim !== 'jump' && anim !== 'pounce';

/**
 * A beast's stride moved on by its speed v over dt in its gait (a.gaitPh: its phase, the one drawn), and the hooves
 * that landed in that time: [{ id, f (0..1: when in dt), side (+1 left), at: [x, y, z] (its sole in the figure's frame at
 * size 1) }] in their order. Not moving: its phase kept, none. null: not a hoofed one's.
 */
export function hoofSteps(a, sp, gait, v, dt, moving = true) {
  if (!hoofFeetOf(sp)) return null;
  if (!Number.isFinite(a.gaitPh)) a.gaitPh = Number.isFinite(a.seed) ? ((a.seed % 1) + 1) % 1 : simRandom();
  if (!moving || !(v > 0) || !(dt > 0)) return [];
  const g = hoofGait(gait), G = gaitNums(g, sp);
  const d = (v * dt) / Math.max(1e-6, strideOf(sp, g, a.size ?? 1));
  const p0 = a.gaitPh;
  a.gaitPh = (p0 + d) % 1;
  const out = [];
  for (const id of HOOF_LEGS) {
    // (its own phase past its landing: each time (p0 + its offset − on) passes a whole stride)
    const x0 = p0 + (G.off?.[id] ?? 0) - contactOn(sp, g, id).on;
    for (let k = Math.floor(x0) + 1; k <= x0 + d; k++) out.push({ id, f: (k - x0) / d, side: id[0] === 'L' ? 1 : -1, at: soleAtLanding(sp, g, id) });
  }
  return out.sort((p, q) => p.f - q.f);
}

/** A point in the figure's frame (size 1) put in the world: at its place p, turned by its yaw, × its size. → [x, y, z] */
export function figureToWorld(q, p, yaw, size = 1) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [p[0] + (q[0] * c + q[2] * s) * size, p[1] + q[1] * size, p[2] + (-q[0] * s + q[2] * c) * size];
}
