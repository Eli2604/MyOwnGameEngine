/**
 * A crossbow's string (FEAT-198, WP-XBOW): spanned to the latch, a bolt laid, loosed, braced and empty, spanned again;
 * its numbers from the crossbow's rig file (public/examples/rigs/bows.rig.json, the crossbow's `draw.*` tuning; live:
 * the Rig's edit plays). The crossbow on the figure (operator/crossbowRig.js: the string from the prod's tips through
 * its nock, the prod bending, the bolt) and the soldier's shots (ai/soldier.js: one each XBOW.every s) read them here.
 *
 * Spanned by hand (FEAT-249, WP-SPAN): the crossbow's `span.*` tuning says how its kind is spanned (span.by: 'stirrup',
 * his right foot in the stirrup at its nose, bent over it, the string drawn up with both hands; 'lever', the stock
 * braced at his hip and the string drawn by a goat's-foot lever on its pegs), each step's time, and the reach points
 * (the stirrup on the crossbow and over his toes, where the hands take the string, the lever's pegs and arms, the
 * quiver at his hip). The figure plays it as a clip (operator/rig.js xbowSpanPose): the string's draw follows his hands
 * or the lever in them (operator/crossbowRig.js), the times below only say which step the clip is in.
 *
 * The cycle after a shot (s since it):
 *   loose      [0, loose)                 the string off the latch, snapping forward to the tips' line; the bolt gone
 *   braced     [loose, spanAfter)         at the tips' line, quivering out; empty
 *   span       brace, hook, draw          the crossbow braced (the stirrup or the hip), the hands (the lever) on the
 *                                         string, drawn back to the latch, the prod bending
 *   load       fetch, lay, lift           a bolt from the quiver, laid in the groove against the string, the crossbow
 *                                         lifted back into his hand
 *   cocked     after (and before any shot) at the latch, the bolt laid against it
 *
 *   XBOW              { latch, bend, loose, quiver, spanAfter, every } (live)
 *   SPAN              { by, brace, hook, draw, fetch, lay, lift, grab, stirrup, toe, hook…: the crossbow's span.* } (live)
 *   SPAN_STEPS        the clip's steps in order
 *   spanTimes()       { <step>: s, span (brace + hook + draw), load (fetch + lay + lift), clip (both) }
 *   spanBy()          'stirrup' or 'lever' (the file's span.by)
 *   xbowPhase(s)      { stage, step, u (0..1 into the step), t (s into the clip; -1 outside it), draw (the clip's: 0 at
 *                     the tips' line .. 1 at the latch), bolt (laid), carry (the bolt in his hand: 0 at the quiver ..
 *                     1 in the groove; -1 not in his hand), since (s since the snap; -1) }
 *   xbowCycle()       s from a shot to the crossbow back in his hand, a bolt laid: the fastest it can shoot again
 *
 * Pure: no three.js, no DOM.
 */
import { gearRigs } from './gearRigs.js';
import { tuned } from '../rig/rigTuning.js';

const DEF = { latch: 0.2, bend: 0.015, loose: 0.04, quiver: 0.012, spanAfter: 0.8, every: 6 };
const SPAN_DEF = {
  by: 'stirrup', brace: 0.55, hook: 0.4, draw: 1.1, fetch: 0.5, lay: 0.5, lift: 0.55, grab: 0.55,
  stirrup: [0, 0.56, 0], toe: [0, -0.07, 0.15], lean: 0.12, hook0: [0.07, 0.4, 0.03], hook1: [0.07, 0.24, 0.03], groove: [0, 0.3, 0.06], steady: [0.03, -0.15, -0.02],
  quiver: [-0.25, 0.92, 0], hip: [-0.08, 0.98, 0.2], pitch: 0.7, hold: [0, 0.24, -0.05],
  pegs: [0, 0.16, 0.05], crank: 0.106, link: 0.15, handle: 0.3, swing: [0.35, 2.6],
};
const REF = gearRigs('weapon').find((r) => r.id === 'crossbow');
/** The crossbow's string, from its rig file (defaults where it says nothing). */
export const XBOW = REF ? tuned(`${REF.file}#crossbow`, DEF, { group: 'draw' }) : { ...DEF };
/** How the crossbow is spanned, from its rig file (span.*). */
export const SPAN = REF ? tuned(`${REF.file}#crossbow`, SPAN_DEF, { group: 'span' }) : JSON.parse(JSON.stringify(SPAN_DEF));

export const SPAN_STEPS = ['brace', 'hook', 'draw', 'fetch', 'lay', 'lift'];

const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Each step's s, the span's (brace, hook, draw), the load's (fetch, lay, lift), the clip's. */
export function spanTimes() {
  const o = {};
  for (const k of SPAN_STEPS) o[k] = Math.max(0.05, +SPAN[k] || 0);
  o.span = o.brace + o.hook + o.draw;
  o.load = o.fetch + o.lay + o.lift;
  o.clip = o.span + o.load;
  return o;
}
/** How this crossbow is spanned: 'stirrup' or 'lever'. */
export const spanBy = () => (SPAN.by === 'lever' ? 'lever' : 'stirrup');

/** s from a shot until the crossbow is back in his hand with a bolt laid. */
export function xbowCycle() {
  const X = XBOW;
  return Math.max(X.loose, X.spanAfter) + spanTimes().clip;
}

const NONE = { step: null, u: 0, t: -1, carry: -1 };
/** The string s seconds after the shot (Infinity, NaN or < 0: no shot yet, cocked as it is carried). */
export function xbowPhase(s) {
  const X = XBOW;
  if (!(s >= 0) || !Number.isFinite(s)) return { stage: 'cocked', draw: 1, bolt: true, since: -1, ...NONE };
  const t1 = X.loose, t2 = Math.max(t1, X.spanAfter);
  // (the snap: off the latch, faster and faster to the tips' line)
  if (s < t1) {
    const u = s / Math.max(1e-3, t1);
    return { stage: 'loose', draw: 1 - u * u, bolt: false, since: -1, ...NONE };
  }
  if (s < t2) return { stage: 'braced', draw: 0, bolt: false, since: s - t1, ...NONE };
  const T = spanTimes();
  const t = s - t2;
  if (t >= T.clip) return { stage: 'cocked', draw: 1, bolt: true, since: -1, ...NONE };
  let at = 0, i = 0;
  while (i < SPAN_STEPS.length - 1 && t >= at + T[SPAN_STEPS[i]]) at += T[SPAN_STEPS[i++]];
  const step = SPAN_STEPS[i], u = Math.min(1, (t - at) / T[step]);
  const draw = i < 2 ? 0 : step === 'draw' ? sm(u) : 1;
  const carry = step === 'fetch' ? (u >= SPAN.grab ? 0 : -1) : step === 'lay' ? sm(u) : -1;
  return { stage: t < T.span ? 'span' : 'load', step, u, t, draw, bolt: step === 'lift', carry, since: -1 };
}
